import { createHash } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import { copyFile, mkdir, stat, unlink } from "node:fs/promises";
import { createReadStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import { Track } from "../src/models/Track.js";
import { User } from "../src/models/User.js";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const BACKEND_DIR = path.resolve(SCRIPT_DIR, "..");
const UPLOADS_DIR = path.join(BACKEND_DIR, "data", "uploads");
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const AUDIO_TYPES = new Map([
  [".mp3", "audio/mpeg"],
  [".wav", "audio/wav"],
  [".ogg", "audio/ogg"],
  [".m4a", "audio/mp4"],
]);
let connected = false;

const HELP = `
Ajoute des métadonnées de pistes de test qui partagent un seul fichier audio.

Depuis backend/ :
  node --env-file=.env scripts/seed-tracks.js --file ./audio-test.mp3 \\
    --stored-name seed-audio.mp3 --owner-id <ObjectId> [options]

Options :
  --file <path>             Fichier audio source à réutiliser/copier une seule fois.
  --stored-name <filename>  Nom technique dans backend/data/uploads/.
  --owner-id <ObjectId>     Identifiant MongoDB d'un compte existant.
  --count <n>               Nombre de pistes à créer (défaut : 1000, maximum : 10000).
  --start <n>               Premier numéro de titre (défaut : 1).
  --title-prefix <text>     Préfixe des titres (défaut : Track).
  --visibility <value>      public ou private (défaut : public).
  --help                    Affiche cette aide.

Les titres suivent le format « <préfixe> <numéro> ». Les titres déjà présents
pour ce propriétaire sont ignorés, ce qui permet de relancer le script.
`;

function parseArgs(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    if (key === "--help") return { help: true };
    if (!key.startsWith("--")) throw new Error(`Option inconnue : ${key}`);
    if (options[key]) throw new Error(`Option répétée : ${key}`);
    const value = args[index + 1];
    if (!value || value.startsWith("--")) throw new Error(`Valeur manquante pour ${key}`);
    options[key] = value;
    index += 1;
  }

  const allowed = new Set([
    "--file", "--stored-name", "--owner-id", "--count", "--start",
    "--title-prefix", "--visibility",
  ]);
  for (const key of Object.keys(options)) {
    if (!allowed.has(key)) throw new Error(`Option inconnue : ${key}`);
  }

  const count = Number(options["--count"] ?? 1000);
  const start = Number(options["--start"] ?? 1);
  const titlePrefix = (options["--title-prefix"] ?? "Track").trim();
  const visibility = options["--visibility"] ?? "public";
  if (!Number.isInteger(count) || count < 1 || count > 10000) {
    throw new Error("--count doit être un entier entre 1 et 10000");
  }
  if (!Number.isInteger(start) || start < 1) {
    throw new Error("--start doit être un entier positif");
  }
  if (!titlePrefix || titlePrefix.length + String(start + count - 1).length > 120) {
    throw new Error("Le préfixe est vide ou produit un titre de plus de 120 caractères");
  }
  if (visibility !== "public" && visibility !== "private") {
    throw new Error("--visibility doit valoir public ou private");
  }
  if (!options["--file"] || !options["--stored-name"] || !options["--owner-id"]) {
    throw new Error("--file, --stored-name et --owner-id sont obligatoires");
  }
  if (!mongoose.isValidObjectId(options["--owner-id"])) {
    throw new Error("--owner-id doit être un ObjectId MongoDB valide");
  }

  return {
    sourcePath: path.resolve(options["--file"]),
    storedName: options["--stored-name"],
    ownerId: new mongoose.Types.ObjectId(options["--owner-id"]),
    count,
    start,
    titlePrefix,
    visibility,
  };
}

function validateStoredName(storedName) {
  if (
    storedName !== path.basename(storedName)
    || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,179}$/.test(storedName)
    || storedName === "."
    || storedName === ".."
  ) {
    throw new Error("--stored-name doit être un nom de fichier simple, sans chemin");
  }
  const mimeType = AUDIO_TYPES.get(path.extname(storedName).toLowerCase());
  if (!mimeType) throw new Error("--stored-name doit se terminer par .mp3, .wav, .ogg ou .m4a");
  return mimeType;
}

async function sha256(filePath) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk);
  return hash.digest("hex");
}

async function prepareStoredFile(sourcePath, destinationPath) {
  const sourceStat = await stat(sourcePath);
  if (!sourceStat.isFile() || sourceStat.size === 0) {
    throw new Error("--file doit désigner un fichier audio non vide");
  }
  if (sourceStat.size > MAX_FILE_SIZE) {
    throw new Error("Le fichier audio source dépasse la limite de 25 Mo");
  }

  if (sourcePath === destinationPath) return { size: sourceStat.size, copied: false };

  try {
    await stat(destinationPath);
    const [sourceHash, destinationHash] = await Promise.all([
      sha256(sourcePath),
      sha256(destinationPath),
    ]);
    if (sourceHash !== destinationHash) {
      throw new Error("Le storedName existe déjà avec un contenu différent");
    }
    return { size: sourceStat.size, copied: false };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  try {
    await copyFile(sourcePath, destinationPath, fsConstants.COPYFILE_EXCL);
    return { size: sourceStat.size, copied: true };
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const [sourceHash, destinationHash] = await Promise.all([
      sha256(sourcePath),
      sha256(destinationPath),
    ]);
    if (sourceHash !== destinationHash) {
      throw new Error("Le storedName vient d'être créé avec un contenu différent");
    }
    return { size: sourceStat.size, copied: false };
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(HELP.trim());
    return;
  }

  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) throw new Error("MONGODB_URI manque ; charge backend/.env avec node --env-file=.env");
  await mongoose.connect(mongoUri);
  connected = true;

  const mimeType = validateStoredName(options.storedName);
  const sourceMimeType = AUDIO_TYPES.get(path.extname(options.sourcePath).toLowerCase());
  if (sourceMimeType !== mimeType) {
    throw new Error("L'extension de --file doit correspondre à celle de --stored-name");
  }
  const owner = await User.findById(options.ownerId).select("_id name").lean();
  if (!owner) throw new Error("Aucun compte ne correspond à --owner-id");

  const titles = Array.from(
    { length: options.count },
    (_, index) => `${options.titlePrefix} ${options.start + index}`,
  );
  const existing = await Track.find({ ownerId: options.ownerId, title: { $in: titles } })
    .select("title +storedName")
    .lean();
  const conflicting = existing.find((track) => track.storedName !== options.storedName);
  if (conflicting) {
    throw new Error(
      `Le titre « ${conflicting.title} » existe déjà avec un autre storedName ; choisissez un autre préfixe ou une autre plage.`,
    );
  }
  const existingTitles = new Set(existing.map((track) => track.title));
  const titlesToInsert = titles.filter((title) => !existingTitles.has(title));

  await mkdir(UPLOADS_DIR, { recursive: true });
  const destinationPath = path.join(UPLOADS_DIR, options.storedName);
  const storedFile = await prepareStoredFile(options.sourcePath, destinationPath);
  if (titlesToInsert.length === 0) {
    console.log("Toutes les pistes demandées existent déjà ; le fichier audio a été vérifié.");
    return;
  }
  const tracks = titlesToInsert.map((title) => ({
    ownerId: options.ownerId,
    title,
    description: "",
    searchAuthorName: owner.name,
    tags: [],
    visibility: options.visibility,
    originalName: path.basename(options.sourcePath),
    storedName: options.storedName,
    mimeType,
    size: storedFile.size,
  }));

  try {
    await Track.insertMany(tracks);
  } catch (error) {
    if (storedFile.copied) {
      try {
        const isReferenced = await Track.exists({ storedName: options.storedName });
        if (!isReferenced) await unlink(destinationPath);
      } catch (cleanupError) {
        console.warn("[seed-tracks] Nettoyage du fichier copié impossible :", cleanupError.message);
      }
    }
    throw error;
  }

  console.log(
    `[seed-tracks] ${tracks.length} piste(s) insérée(s) pour ${owner.name} ; `
    + `un seul fichier audio référencé par storedName=${options.storedName}.`,
  );
}

try {
  await main();
} catch (error) {
  console.error(`[seed-tracks] Échec : ${error.message}`);
  process.exitCode = 1;
} finally {
  if (connected) await mongoose.disconnect();
}
