import express from "express";
import cors from "cors";
import multer from "multer";
import jwt from "jsonwebtoken";
import fs from "node:fs";
import fsPromises from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { User } from "./models/User.js";
import { Track } from "./models/Track.js";
import { Friendship } from "./models/Friendship.js";
import { Share } from "./models/Share.js";
import { createSearchRouter } from "./routes/search.routes.js";
import { syncTrackSearchAuthor } from "./search/search-author.js";
import { Playlist } from "./models/Playlist.js";
import { createPlaylistRouter } from "./playlists/playlists.routes.js";

// Les fichiers audio restent sur le disque du serveur dans ce TP.
// MongoDB ne conserve que leurs métadonnées : titre, nom, taille, etc.
const UPLOADS = path.resolve("data/uploads");
const COVERS = path.join(UPLOADS, "covers");

try {
  // mkdirSync est utilisé au démarrage : l'application doit disposer de ce
  // dossier avant de pouvoir accepter le premier upload.
  fs.mkdirSync(UPLOADS, { recursive: true });
  console.log(`[startup] Dossier des uploads prêt : ${UPLOADS}`);
} catch (error) {
  console.error("[startup] Impossible de créer le dossier des uploads", error);
  throw error;
}

try {
  fs.mkdirSync(COVERS, { recursive: true });
} catch (error) {
  console.error("[startup] Impossible de créer le dossier des pochettes", error);
  throw error;
}

// Les avatars sont stockés à part des pistes audio.
const AVATARS = path.resolve("data/avatars");
fs.mkdirSync(AVATARS, { recursive: true });

// Avatars : 2 Mo maximum, images uniquement. Le nom du fichier est généré par le serveur.
const AVATAR_MAX_SIZE = 2 * 1024 * 1024;
// Une Map évite les faux positifs avec des clés comme "constructor".
const AVATAR_EXTENSIONS = new Map([
  ["image/png", ".png"],
  ["image/jpeg", ".jpg"],
  ["image/webp", ".webp"],
]);

// Ce secret reste côté serveur. Il ne doit jamais être copié dans Angular.
const SECRET = process.env.JWT_SECRET || "tp1-development-secret";

// La taille maximale d'un fichier audio est de 25 Mo. Les fichiers plus gros
// sont refusés par Multer avant d'être écrits sur le disque.
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_COVER_SIZE = 2 * 1024 * 1024;

// Les types MIME autorisés correspondent aux formats demandés dans le sujet.
const allowed = new Set([
  "audio/mpeg",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mp4",
  "audio/x-m4a",
]);
const COVER_EXTENSIONS = new Map([
  ["image/png", ".png"],
  ["image/jpeg", ".jpg"],
  ["image/webp", ".webp"],
]);
const COVER_MIME_TYPES = new Map([
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".webp", "image/webp"],
]);

// Nombre d'utilisateurs renvoyés par page de recherche (U9).
const USER_SEARCH_LIMIT = 10;
const SHARED_TRACKS_LIMIT = 10;

function friendshipPairKey(firstId, secondId) {
  return [String(firstId).toLowerCase(), String(secondId).toLowerCase()].sort().join(":");
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: String(user._id),
    name: user.name,
    hasAvatar: user.hasAvatar ?? false,
  };
}

/** Un destinataire conserve l'accès seulement tant que le partage et l'amitié sont actifs. */
async function canReadTrack(track, userId) {
  if (String(track.ownerId) === String(userId) || track.visibility === "public") return true;

  const pairKey = friendshipPairKey(track.ownerId, userId);
  const [share, friendship] = await Promise.all([
    Share.exists({ trackId: track._id, ownerId: track.ownerId, recipientId: userId }),
    Friendship.exists({ pairKey, status: "accepted" }),
  ]);
  return Boolean(share && friendship);
}

/**
 * Décision de suppression (§2.3) : seul le propriétaire supprime.
 * Une piste visible mais d'un autre propriétaire → 403 ; invisible ou absente → 404.
 */
export function trackDeleteDecision(track, userId, canRead) {
  if (!track || !canRead) return "not-found";
  if (String(track.ownerId) !== String(userId)) return "forbidden";
  return "owner";
}

/** Nombre de pistes publiques récentes (F10) : 10 par défaut, entre 1 et 20. */
export function readRecentLimit(value) {
  const limit = Number(value);
  if (!Number.isInteger(limit) || limit < 1) return 10;
  return Math.min(20, limit);
}

/**
 * Élément de la liste F10 : la piste (ownerId reste un identifiant texte) et
 * son auteur réduit à id, nom et avatar, sans e-mail.
 */
export function recentTrackItem(track, owner) {
  return { track: track.toPublic(), owner: publicUser(owner) };
}

/**
 * Échappe les caractères spéciaux des expressions régulières.
 * Le texte saisi par l'utilisateur est ainsi cherché tel quel dans MongoDB.
 */
export function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Crée un jeton JWT contenant uniquement l'identité nécessaire à l'API.
 * Le mot de passe n'est jamais placé dans le token. `sub` signifie subject
 * et contient l'identifiant MongoDB de l'utilisateur.
 */
function token(user) {
  console.log(`[auth] Création d'un token pour l'utilisateur ${user.id}`);
  return jwt.sign({ sub: user.id, email: user.email }, SECRET, {
    expiresIn: "2h",
  });
}

/** Middleware Express qui protège les routes privées. */
function auth(req, res, next) {
  const raw = req.headers.authorization;

  // Le token est transmis dans l'en-tête Authorization sous la forme
  // "Authorization: Bearer <token>". Le préfixe "Bearer " est obligatoire pour que
  // le middleware sache qu'il s'agit d'un JWT et non d'un autre type de jeton.
  if (!raw?.startsWith("Bearer ")) {
    console.warn(`[auth] Authorization absente pour ${req.method} ${req.path}`);
    return res.status(401).json({ message: "Authentification requise" });
  }

  try {
    // jwt.verify vérifie la signature et la date d'expiration du token.
    // On ne logue jamais sa valeur, car un JWT permettrait une usurpation.
    req.auth = jwt.verify(raw.slice(7), SECRET);
    console.log(`[auth] Token accepté pour ${req.auth.sub}`);
    next();
  } catch (error) {
    console.error("[auth] Token invalide ou expiré", error);
    return res.status(401).json({ message: "Jeton invalide ou expiré" });
  }
}

/*
 * Multer transforme une requête HTTP multipart/form-data en données exploitables
 * par Express et traite les fichiers envoyés par un formulaire HTML.
 * Documentation officielle : https://github.com/expressjs/multer
 *
 * diskStorage indique que Multer écrit directement le fichier sur disque.
 * Chaque callback doit appeler cb(error, value) : null signifie qu'il n'y a
 * pas d'erreur. Le nom aléatoire évite les collisions entre utilisateurs.
 */
const storage = multer.diskStorage({
  destination: (_request, _file, callback) => {
    const destination = _file.fieldname === "cover" ? COVERS : UPLOADS;
    console.debug(`[multer] Destination sélectionnée : ${destination}`);
    callback(null, destination);
  },
  filename: (_request, file, callback) => {
    const extension = file.fieldname === "cover"
      ? COVER_EXTENSIONS.get(file.mimetype)
      : path.extname(file.originalname).toLowerCase();
    const filename = crypto.randomUUID() + extension;
    console.log(`[multer] Nom de stockage généré pour le champ ${file.fieldname}`);
    callback(null, filename);
  },
});

/*
 * limits.fileSize protège le serveur contre les fichiers trop volumineux.
 * fileFilter est appelé avant l'enregistrement : accepter le fichier appelle
 * callback(null, true), le refuser transmet une vraie Error à Express.
 */
const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_request, file, callback) => {
    if (file.fieldname === "audio" && allowed.has(file.mimetype)) {
      console.log(`[multer] Type audio accepté : ${file.mimetype}`);
      return callback(null, true);
    }
    if (file.fieldname === "cover" && COVER_EXTENSIONS.has(file.mimetype)) {
      console.log(`[multer] Type de pochette accepté : ${file.mimetype}`);
      return callback(null, true);
    }

    const error = new Error(
      file.fieldname === "cover"
        ? "Format de pochette non accepté"
        : "Format audio non accepté",
    );
    console.error(`[multer] Type refusé pour ${file.fieldname}: ${file.mimetype}`, error);
    return callback(error);
  },
});

async function cleanupTrackFiles(files) {
  const uploaded = [
    ...(files?.audio ?? []),
    ...(files?.cover ?? []),
  ];

  await Promise.all(uploaded.map(async (file) => {
    try {
      await fsPromises.unlink(file.path);
      console.log(`[tracks] Fichier temporaire supprimé : ${file.path}`);
    } catch (error) {
      console.error(`[tracks] Fichier temporaire non supprimé : ${file.path}`, error);
    }
  }));
}

export function parseTrackUploadMetadata(body, originalName) {
  const fields = body ?? {};
  const safeOriginalName = path.basename(String(originalName).replaceAll("\\", "/"));
  if (fields.title !== undefined && typeof fields.title !== "string") {
    throw new Error("Le titre doit être du texte");
  }
  const title = fields.title !== undefined && fields.title.trim()
    ? fields.title.trim()
    : safeOriginalName;
  if (title.length < 1 || title.length > 120) {
    throw new Error("Le titre doit contenir de 1 à 120 caractères");
  }

  const description = fields.description === undefined ? "" : fields.description;
  if (typeof description !== "string" || description.length > 1000) {
    throw new Error("La description ne peut pas dépasser 1 000 caractères");
  }

  let tags = [];
  if (fields.tags !== undefined && fields.tags !== "") {
    if (typeof fields.tags !== "string") {
      throw new Error("Les tags doivent être une liste JSON valide");
    }
    try {
      tags = JSON.parse(fields.tags);
    } catch {
      throw new Error("Les tags doivent être une liste JSON valide");
    }
  }
  if (!Array.isArray(tags) || tags.length > 10) {
    throw new Error("La piste doit contenir au maximum 10 tags");
  }
  if (tags.some((tag) => typeof tag !== "string" || !tag.trim() || tag.trim().length > 30)) {
    throw new Error("Chaque tag doit contenir de 1 à 30 caractères");
  }
  tags = tags.map((tag) => tag.trim());

  if (fields.visibility !== undefined && typeof fields.visibility !== "string") {
    throw new Error("La visibilité doit être private ou public");
  }
  const visibility = fields.visibility || "private";
  if (!["private", "public"].includes(visibility)) {
    throw new Error("La visibilité doit être private ou public");
  }

  let duration;
  if (fields.duration !== undefined && String(fields.duration).trim() !== "") {
    const rawDuration = String(fields.duration).trim();
    if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(rawDuration)) {
      throw new Error("La durée doit être un nombre positif ou nul");
    }
    duration = Number(rawDuration);
    if (!Number.isFinite(duration)) {
      throw new Error("La durée doit être un nombre positif ou nul");
    }
  }

  return { title, description: description.trim(), tags, visibility, duration };
}

// Multer dédié aux avatars : seules les images autorisées sont acceptées.
const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, callback) => callback(null, AVATARS),
    filename: (_request, file, callback) =>
      callback(null, crypto.randomUUID() + AVATAR_EXTENSIONS.get(file.mimetype)),
  }),
  limits: { fileSize: AVATAR_MAX_SIZE },
  fileFilter: (_request, file, callback) => {
    if (AVATAR_EXTENSIONS.has(file.mimetype)) return callback(null, true);
    return callback(new Error("Format d'image non accepté"));
  },
});

/** Supprime un fichier d'avatar. L'erreur est journalisée sans bloquer la requête. */
async function deleteAvatarFile(storedName) {
  try {
    await fsPromises.unlink(path.join(AVATARS, storedName));
    console.log(`[avatar] Fichier supprimé : ${storedName}`);
  } catch (error) {
    console.error(`[avatar] Fichier non supprimé : ${storedName}`, error);
  }
}

/**
 * Construit l'application Express sans ouvrir de port.
 * Cette séparation permet au serveur réel et aux tests de créer la même
 * application. Le port est ouvert uniquement dans server.js.
 */
export function createApp() {
  const app = express();

  // Journaliser la fin de chaque requête permet de suivre méthode, URL,
  // statut et durée sans exposer les corps contenant des mots de passe.
  app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on("finish", () => {
      console.log(
        `[http] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${Date.now() - startedAt} ms)`,
      );
    });
    next();
  });

  // CORS est nécessaire pour que le frontend Angular puisse appeler l'API.
  // C'est-à-dire que le navigateur autorise les requêtes cross-origin depuis localhost:4200.
  // Dans un vrai projet, il est recommandé de limiter les origines autorisées.
  app.use(cors());

  // Express ne gère pas nativement le JSON : ce middleware transforme le corps JSON en objet JavaScript
  // accessible via req.body.
  // Il est placé avant les routes pour que toutes les requêtes JSON soient traitées.
  app.use(express.json());

  /** Endpoint public utilisé pour vérifier que l'API répond. */
  app.get("/api/health", (_req, res) => {
    console.log("[health] Vérification de l'API");
    res.json({ status: "ok" });
  });

  /** Requête POST pour "insertion" de donnée.
   * Inscrit un utilisateur et renvoie un token avec ses données publiques.
   * @param {Object} req - La requête HTTP.
   * @param {Object} res - La réponse HTTP.
   * @param {Function} next - La fonction de middleware suivante.
   */
  app.post("/api/auth/register", async (req, res, next) => {
    try {
      const { name, email, password } = req.body || {};
      console.log(`[auth] Tentative d'inscription pour ${email || "email absent"}`);

      if (!name || !email || !password || password.length < 8) {
        console.warn("[auth] Inscription refusée : données invalides ou incomplètes");
        return res.status(400).json({
          message: "Nom, email et mot de passe de 8 caractères requis",
        });
      }

      // Vérifie si l'email est déjà utilisé avant de créer un nouvel utilisateur.
      if (await User.exists({ email: String(email).toLowerCase() })) {
        console.warn(`[auth] Email déjà utilisé : ${email}`);
        return res.status(409).json({ message: "Email déjà utilisé" });
      }

      // Crée l'utilisateur et le stocke dans MongoDB. Le mot de passe est haché
      // par le hook pre('validate') défini dans le schéma Mongoose.
      const user = await User.create({ name, email, password });
      console.log(`[auth] Utilisateur créé : ${user.id}`);
      res.status(201).json({ token: token(user), user: user.toPublic() });
    } catch (error) {
      console.error("[auth] Erreur pendant l'inscription", error);
      next(error);
    }
  });

  /** Vérifie les identifiants et ouvre une session JWT. Les identifiants sont envoyés dans le corps de la
   * requête par un HTTP POST. */
  app.post("/api/auth/login", async (req, res, next) => {
    try {
      // req.body est déjà un objet JavaScript grâce au middleware express.json() placé plus haut.
      // il contient les champs email et password envoyés par le frontend Angular.
      const email = String(req.body?.email || "").toLowerCase();
      console.log(`[auth] Tentative de connexion pour ${email || "email absent"}`);

      // Sélectionne le mot de passe haché pour vérifier les identifiants.
      // Le mot de passe haché est stocké dans passwordHash, mais il n'est pas
      // renvoyé par défaut dans les requêtes pour des raisons de sécurité.
      const user = await User.findOne({ email }).select("+passwordHash");

      if (!user || !(await user.verifyPassword(req.body?.password || ""))) {
        console.warn(`[auth] Identifiants incorrects pour ${email}`);
        return res.status(401).json({ message: "Identifiants incorrects" });
      }

      console.log(`[auth] Connexion réussie : ${user.id}`);
      res.json({ token: token(user), user: user.toPublic() });
    } catch (error) {
      console.error("[auth] Erreur pendant la connexion", error);
      next(error);
    }
  });

  /** Retourne le profil de l'utilisateur identifié par le JWT.
   * req.auth.sub contient l'identifiant MongoDB extrait du JWT par le middleware auth.
   */
  app.get("/api/users/me", auth, async (req, res, next) => {
    try {
      const user = await User.findById(req.auth.sub);
      if (!user) {
        console.warn(`[user] Profil introuvable : ${req.auth.sub}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      console.log(`[user] Profil envoyé : ${user.id}`);
      res.json(user.toPublic());
    } catch (error) {
      console.error("[user] Erreur de lecture du profil", error);
      next(error);
    }
  });

  /** Modifie le nom et/ou la biographie de l'utilisateur connecté. */
  app.put("/api/users/me", auth, async (req, res, next) => {
    try {
      // Seuls les champs présents dans le corps sont modifiés.
      const changes = {};
      if (req.body?.name !== undefined) changes.name = req.body.name;
      if (req.body?.bio !== undefined) changes.bio = req.body.bio;

      const user = await User.findByIdAndUpdate(
        req.auth.sub,
        { $set: changes },
        { new: true, runValidators: true },
      );

      if (!user) {
        console.warn(`[user] Mise à jour impossible : ${req.auth.sub}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      if (changes.name !== undefined) {
        await syncTrackSearchAuthor(user.id, user.name);
      }

      console.log(`[user] Profil mis à jour : ${user.id}`);
      res.json(user.toPublic());
    } catch (error) {
      console.error("[user] Erreur de mise à jour du profil", error);
      next(error);
    }
  });

  /** Vérifie l'ancien mot de passe puis enregistre le nouveau haché. */
  app.put("/api/users/me/password", auth, async (req, res, next) => {
    try {
      const { currentPassword, newPassword } = req.body || {};
      if (
        typeof currentPassword !== "string" ||
        !currentPassword ||
        typeof newPassword !== "string" ||
        newPassword.length < 8
      ) {
        return res.status(400).json({
          message: "L'ancien mot de passe est requis et le nouveau doit contenir au moins 8 caractères",
        });
      }

      const user = await User.findById(req.auth.sub).select("+passwordHash");
      if (!user) {
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }
      if (!(await user.verifyPassword(currentPassword))) {
        return res.status(401).json({ message: "L'ancien mot de passe est incorrect" });
      }

      user.password = newPassword;
      await user.save();
      console.log(`[user] Mot de passe mis à jour : ${user.id}`);
      return res.status(204).end();
    } catch (error) {
      console.error("[user] Erreur de changement du mot de passe", error);
      next(error);
    }
  });

  /**
   * U10 : supprime le compte après confirmation du mot de passe, avec ses pistes
   * (et leurs fichiers), son avatar, ses playlists, ses partages et ses amitiés.
   * L'utilisateur est supprimé en dernier dans la base : si une étape échoue,
   * le compte existe encore et la suppression peut être relancée.
   */
  app.delete("/api/users/me", auth, async (req, res, next) => {
    const password = req.body?.password;
    if (typeof password !== "string" || !password) {
      return res.status(400).json({ message: "Le mot de passe est requis pour supprimer le compte" });
    }

    try {
      const user = await User.findById(req.auth.sub).select("+passwordHash +avatarStoredName");
      if (!user) {
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }
      if (!(await user.verifyPassword(password))) {
        console.warn(`[user] Suppression du compte refusée (mot de passe incorrect) : ${user.id}`);
        return res.status(401).json({ message: "Mot de passe incorrect" });
      }

      // Noms des fichiers à effacer du disque, lus avant la suppression en base.
      const tracks = await Track.find({ ownerId: user.id }).select("+storedName +coverStoredName");
      const filePaths = [];
      for (const track of tracks) {
        filePaths.push(path.join(UPLOADS, track.storedName));
        if (track.coverStoredName) filePaths.push(path.join(COVERS, track.coverStoredName));
      }

      const [shares, friendships, playlists] = await Promise.all([
        Share.deleteMany({ $or: [{ ownerId: user.id }, { recipientId: user.id }] }),
        Friendship.deleteMany({ $or: [{ requesterId: user.id }, { recipientId: user.id }] }),
        Playlist.deleteMany({ ownerId: user.id }),
      ]);
      const deletedTracks = await Track.deleteMany({ ownerId: user.id });
      await user.deleteOne();
      console.log(
        `[user] Compte supprimé : ${user.id} (${deletedTracks.deletedCount} piste(s), ` +
          `${playlists.deletedCount} playlist(s), ${shares.deletedCount} partage(s), ` +
          `${friendships.deletedCount} amitié(s))`,
      );

      // Les fichiers sont effacés en dernier ; un échec est journalisé sans annuler la suppression.
      for (const filePath of filePaths) {
        try {
          await fsPromises.unlink(filePath);
          console.log(`[user] Fichier supprimé : ${filePath}`);
        } catch (error) {
          console.error(`[user] Fichier orphelin non supprimé : ${filePath}`, error);
        }
      }
      if (user.avatarStoredName) await deleteAvatarFile(user.avatarStoredName);

      res.status(204).end();
    } catch (error) {
      console.error("[user] Erreur de suppression du compte", error);
      next(error);
    }
  });

  /** Envoie ou remplace l'avatar de l'utilisateur connecté (champ multipart "avatar"). */
  app.put(
    "/api/users/me/avatar",
    auth,
    (req, res, next) => {
      // Les erreurs Multer (taille, format) sont transmises au gestionnaire central.
      avatarUpload.single("avatar")(req, res, next);
    },
    async (req, res, next) => {
      try {
        if (!req.file) {
          return res.status(400).json({ message: "Image requise dans le champ avatar" });
        }

        const user = await User.findById(req.auth.sub).select("+avatarStoredName");
        if (!user) {
          await deleteAvatarFile(req.file.filename);
          return res.status(404).json({ message: "Utilisateur inconnu" });
        }

        const previous = user.avatarStoredName;
        user.avatarStoredName = req.file.filename;
        user.hasAvatar = true;
        await user.save();

        // L'ancien avatar n'est supprimé qu'après l'enregistrement du nouveau.
        if (previous) await deleteAvatarFile(previous);

        console.log(`[avatar] Avatar enregistré : ${user.id}`);
        res.json(user.toPublic());
      } catch (error) {
        console.error("[avatar] Erreur d'enregistrement", error);
        if (req.file) await deleteAvatarFile(req.file.filename);
        next(error);
      }
    },
  );

  /** Renvoie l'image d'avatar d'un utilisateur. 404 s'il n'en a pas. */
  app.get("/api/users/:id/avatar", auth, async (req, res, next) => {
    try {
      const user = await User.findById(req.params.id).select("+avatarStoredName");
      if (!user || !user.avatarStoredName) {
        return res.status(404).json({ message: "Avatar introuvable" });
      }

      // Express déduit le Content-Type de l'extension du fichier.
      res.sendFile(path.join(AVATARS, user.avatarStoredName), (error) => {
        if (error) {
          console.error(`[avatar] Erreur d'envoi ${user.id}`, error);
          if (!res.headersSent) next(error);
          return;
        }
        console.log(`[avatar] Avatar envoyé : ${user.id}`);
      });
    } catch (error) {
      console.error("[avatar] Erreur de lecture de l'avatar", error);
      next(error);
    }
  });

  /**
   * Recherche d'utilisateurs par nom (U9), 10 résultats par page.
   * Seuls l'id, le nom et l'avatar sont renvoyés : jamais l'e-mail.
   */
  app.get("/api/users", auth, async (req, res, next) => {
    try {
      // Express peut fournir un tableau si "q" est répété : on n'accepte que du texte.
      const q = typeof req.query.q === "string" ? req.query.q.trim() : "";
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = USER_SEARCH_LIMIT;

      // Une recherche vide renvoie une page vide plutôt que tous les utilisateurs.
      if (!q) {
        console.log("[user] Recherche vide : aucune requête MongoDB");
        return res.json({ items: [], page, limit, total: 0, pages: 1 });
      }

      // Le texte saisi est échappé : ".*" est cherché tel quel, pas comme une regex.
      const filter = { name: { $regex: escapeRegex(q), $options: "i" } };
      console.log(`[user] Recherche d'utilisateurs page=${page}`);

      const [users, total] = await Promise.all([
        User.find(filter)
          .sort({ name: 1 })
          .skip((page - 1) * limit)
          .limit(limit),
        User.countDocuments(filter),
      ]);

      console.log(`[user] ${users.length} utilisateur(s) trouvé(s) sur ${total}`);
      res.json({
        items: users.map((user) => user.toPublicProfile()),
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[user] Erreur pendant la recherche d'utilisateurs", error);
      next(error);
    }
  });

  /**
   * Profil public d'un utilisateur (U8) : id, nom, avatar et ses pistes publiques.
   * Déclarée après /api/users/me pour que "me" ne soit pas lu comme un identifiant.
   */
  app.get("/api/users/:id", auth, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        console.warn(`[user] Identifiant de profil invalide : ${req.params.id}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      const user = await User.findById(req.params.id);
      if (!user) {
        console.warn(`[user] Profil public introuvable : ${req.params.id}`);
        return res.status(404).json({ message: "Utilisateur inconnu" });
      }

      // Les pistes privées ne sont jamais incluses dans un profil public.
      const tracks = await Track.find({ ownerId: user.id, visibility: "public" })
        .sort({ createdAt: -1 });

      console.log(`[user] Profil public envoyé : ${user.id} (${tracks.length} piste(s) publique(s))`);
      res.json({
        ...user.toPublicProfile(),
        tracks: tracks.map((track) => track.toPublic()),
      });
    } catch (error) {
      console.error("[user] Erreur de lecture du profil public", error);
      next(error);
    }
  });

  /** Liste des amis acceptés, sans données privées de leur profil. */
  app.get("/api/friends", auth, async (req, res, next) => {
    try {
      const userId = req.auth.sub;
      const relations = await Friendship.find({
        status: "accepted",
        $or: [{ requesterId: userId }, { recipientId: userId }],
      }).select("requesterId recipientId").lean();
      const friendIds = relations.map((relation) =>
        String(relation.requesterId) === String(userId) ? relation.recipientId : relation.requesterId,
      );
      const users = friendIds.length
        ? await User.find({ _id: { $in: friendIds } }).select("name hasAvatar").lean()
        : [];

      res.json({ items: users.map(publicUser).sort((a, b) => a.name.localeCompare(b.name, "fr")) });
    } catch (error) {
      console.error("[friends] Erreur de lecture des amis", error);
      next(error);
    }
  });

  /** Liste les demandes entrantes et sortantes encore en attente. */
  app.get("/api/friends/requests", auth, async (req, res, next) => {
    try {
      const userId = req.auth.sub;
      const requests = await Friendship.find({
        status: "pending",
        $or: [{ requesterId: userId }, { recipientId: userId }],
      }).select("requesterId recipientId createdAt").sort({ createdAt: -1 }).lean();
      const relatedUserIds = requests.map((request) =>
        String(request.requesterId) === String(userId) ? request.recipientId : request.requesterId,
      );
      const users = relatedUserIds.length
        ? await User.find({ _id: { $in: relatedUserIds } }).select("name hasAvatar").lean()
        : [];
      const usersById = new Map(users.map((user) => [String(user._id), publicUser(user)]));
      const toRequest = (request) => {
        const incoming = String(request.recipientId) === String(userId);
        const relatedUserId = incoming ? request.requesterId : request.recipientId;
        return {
          id: String(request._id),
          createdAt: request.createdAt,
          user: usersById.get(String(relatedUserId)) ?? null,
        };
      };

      res.json({
        incoming: requests.filter((request) => String(request.recipientId) === String(userId)).map(toRequest),
        outgoing: requests.filter((request) => String(request.requesterId) === String(userId)).map(toRequest),
      });
    } catch (error) {
      console.error("[friends] Erreur de lecture des demandes", error);
      next(error);
    }
  });

  /** Envoie une invitation ; une paire ne peut avoir qu'une seule demande active. */
  app.post("/api/friends/requests", auth, async (req, res, next) => {
    const recipientId = typeof req.body?.recipientId === "string" ? req.body.recipientId : "";
    if (!mongoose.isValidObjectId(recipientId)) {
      return res.status(400).json({ message: "Identifiant de destinataire invalide" });
    }
    if (String(recipientId).toLowerCase() === String(req.auth.sub).toLowerCase()) {
      return res.status(400).json({ message: "Vous ne pouvez pas vous inviter vous-même" });
    }

    try {
      const recipient = await User.findById(recipientId).select("_id");
      if (!recipient) return res.status(404).json({ message: "Utilisateur introuvable" });

      const pairKey = friendshipPairKey(req.auth.sub, recipient.id);
      let relation = await Friendship.findOne({ pairKey }).select("+pairKey");
      if (relation?.status === "accepted") {
        return res.status(409).json({ message: "Vous êtes déjà amis" });
      }
      if (relation?.status === "pending") {
        const message = String(relation.requesterId) === String(req.auth.sub)
          ? "Une demande est déjà en attente"
          : "Vous avez déjà reçu une demande de cet utilisateur";
        return res.status(409).json({ message });
      }

      if (relation) {
        relation.requesterId = req.auth.sub;
        relation.recipientId = recipient.id;
        relation.status = "pending";
        await relation.save();
      } else {
        relation = await Friendship.create({
          requesterId: req.auth.sub,
          recipientId: recipient.id,
          pairKey,
          status: "pending",
        });
      }

      console.log(`[friends] Demande envoyée : ${req.auth.sub} -> ${recipient.id}`);
      return res.status(201).json({ id: relation.id, status: relation.status });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ message: "Une demande existe déjà pour cette relation" });
      }
      console.error("[friends] Erreur d'envoi de la demande", error);
      return next(error);
    }
  });

  /** Accepte ou refuse une demande reçue. Seul son destinataire peut répondre. */
  app.patch("/api/friends/requests/:id", auth, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Demande introuvable" });
    }
    const { status } = req.body || {};
    if (status !== "accepted" && status !== "declined") {
      return res.status(400).json({ message: "Réponse attendue : accepted ou declined" });
    }

    try {
      const relation = await Friendship.findOneAndUpdate(
        { _id: req.params.id, recipientId: req.auth.sub, status: "pending" },
        { $set: { status } },
        { new: true, runValidators: true },
      );
      if (!relation) return res.status(404).json({ message: "Demande introuvable" });

      console.log(`[friends] Demande ${status} : ${relation.id}`);
      return res.json({ id: relation.id, status: relation.status });
    } catch (error) {
      console.error("[friends] Erreur de réponse à la demande", error);
      return next(error);
    }
  });

  /** Supprime l'amitié et révoque immédiatement les partages dans les deux sens. */
  app.delete("/api/friends/:userId", auth, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.userId)) {
      return res.status(404).json({ message: "Amitié introuvable" });
    }

    try {
      const userId = req.auth.sub;
      const friendId = req.params.userId;
      const relation = await Friendship.findOneAndDelete({
        pairKey: friendshipPairKey(userId, friendId),
        status: "accepted",
      });
      if (!relation) return res.status(404).json({ message: "Amitié introuvable" });

      await Share.deleteMany({
        $or: [
          { ownerId: userId, recipientId: friendId },
          { ownerId: friendId, recipientId: userId },
        ],
      });
      console.log(`[friends] Amitié supprimée et partages révoqués : ${userId} / ${friendId}`);
      return res.status(204).end();
    } catch (error) {
      console.error("[friends] Erreur de suppression de l'amitié", error);
      return next(error);
    }
  });

  /** Fichiers partagés avec l'utilisateur courant (P4), paginés par date de partage. */
  app.get("/api/shares/received", auth, async (req, res, next) => {
    try {
      const requestedPage = Number(req.query.page);
      const page = Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
      const limit = SHARED_TRACKS_LIMIT;
      const [shares, total] = await Promise.all([
        Share.find({ recipientId: req.auth.sub })
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        Share.countDocuments({ recipientId: req.auth.sub }),
      ]);
      const trackIds = shares.map((share) => share.trackId);
      const tracks = trackIds.length ? await Track.find({ _id: { $in: trackIds } }) : [];
      const tracksById = new Map(tracks.map((track) => [String(track.id), track]));
      const owners = tracks.length
        ? await User.find({ _id: { $in: tracks.map((track) => track.ownerId) } })
          .select("name hasAvatar").lean()
        : [];
      const ownersById = new Map(owners.map((owner) => [String(owner._id), publicUser(owner)]));
      const items = (await Promise.all(shares.map(async (share) => {
        const track = tracksById.get(String(share.trackId));
        if (!track || !(await canReadTrack(track, req.auth.sub))) return null;
        return {
          ...track.toPublic(),
          owner: ownersById.get(String(track.ownerId)) ?? null,
          sharedAt: share.createdAt,
        };
      }))).filter(Boolean);

      return res.json({
        items,
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[shares] Erreur de lecture des pistes reçues", error);
      return next(error);
    }
  });

  /** Retourne une page des pistes appartenant exclusivement à l'utilisateur. */
  app.get("/api/tracks", auth, async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 5));
      const filter = { ownerId: req.auth.sub };

      console.log(`[tracks] Lecture page=${page}, limit=${limit}, user=${req.auth.sub}`);

      // La lecture des pistes et le comptage total sont lancés en parallèle
      // avec Promise.all pour réduire la latence.
      const [items, total] = await Promise.all([
        Track.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .select("-storedName -coverStoredName")
          .lean(),
        Track.countDocuments(filter),
      ]);

      // L'identifiant MongoDB (_id) devient la propriété id, plus simple côté frontend.
      const publicItems = items.map((track) => ({
        ...track,
        id: String(track._id),
        _id: undefined,
        description: track.description ?? "",
        tags: track.tags ?? [],
        visibility: track.visibility ?? "private",
        duration: track.duration ?? null,
        hasCover: track.hasCover ?? false,
      }));

      console.log(`[tracks] ${publicItems.length} piste(s) envoyée(s) sur ${total}`);

      res.json({
        items: publicItems,
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      });
    } catch (error) {
      console.error("[tracks] Erreur de pagination", error);
      next(error);
    }
  });

  /**
   * Derniers fichiers publics (F10), du plus récent au plus ancien.
   * Déclarée avant les routes /api/tracks/:id/... pour que "recent" ne soit
   * jamais lu comme un identifiant.
   */
  app.get("/api/tracks/recent", auth, async (req, res, next) => {
    try {
      const limit = readRecentLimit(req.query.limit);
      console.log(`[tracks] Lecture des pistes publiques récentes, limit=${limit}`);

      const tracks = await Track.find({ visibility: "public" })
        .sort({ createdAt: -1 })
        .limit(limit);

      // Les auteurs sont lus en une seule requête, avec seulement les champs publics.
      const ownerIds = [...new Set(tracks.map((track) => String(track.ownerId)))];
      const owners = await User.find({ _id: { $in: ownerIds } }).select("name hasAvatar");
      const ownersById = new Map(owners.map((owner) => [owner.id, owner]));

      // Une piste dont l'auteur n'existe plus n'est pas affichée.
      const items = tracks
        .filter((track) => ownersById.has(String(track.ownerId)))
        .map((track) => recentTrackItem(track, ownersById.get(String(track.ownerId))));

      console.log(`[tracks] ${items.length} piste(s) publique(s) récente(s) envoyée(s)`);
      res.json({ items });
    } catch (error) {
      console.error("[tracks] Erreur de lecture des pistes publiques récentes", error);
      next(error);
    }
  });

  /** Liste les destinataires d'un partage ; seul le propriétaire de la piste peut consulter. */
  app.get("/api/tracks/:id/shares", auth, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Piste introuvable" });
    }

    try {
      const track = await Track.findOne({ _id: req.params.id, ownerId: req.auth.sub }).select("_id visibility");
      if (!track) return res.status(404).json({ message: "Piste introuvable" });

      const shares = await Share.find({ trackId: track.id, ownerId: req.auth.sub })
        .sort({ createdAt: -1 })
        .populate({ path: "recipientId", select: "name hasAvatar" })
        .lean();
      const items = shares.filter((share) => share.recipientId).map((share) => ({
        user: publicUser(share.recipientId),
        createdAt: share.createdAt,
      }));
      return res.json({ items, visibility: track.visibility });
    } catch (error) {
      console.error("[shares] Erreur de lecture des destinataires", error);
      return next(error);
    }
  });

  /** Partage une piste avec un ou plusieurs amis acceptés ; l'opération est idempotente. */
  app.post("/api/tracks/:id/shares", auth, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Piste introuvable" });
    }
    const recipientIds = req.body?.recipientIds;
    if (!Array.isArray(recipientIds) || recipientIds.length === 0 ||
        recipientIds.some((id) => typeof id !== "string" || !mongoose.isValidObjectId(id))) {
      return res.status(400).json({ message: "recipientIds doit être une liste non vide d'identifiants valides" });
    }
    const uniqueRecipientIds = [...new Set(recipientIds.map((id) => id.toLowerCase()))];
    if (uniqueRecipientIds.some((id) => id === String(req.auth.sub).toLowerCase())) {
      return res.status(400).json({ message: "Vous ne pouvez pas partager une piste avec vous-même" });
    }

    try {
      const track = await Track.findOne({ _id: req.params.id, ownerId: req.auth.sub }).select("_id ownerId");
      if (!track) return res.status(404).json({ message: "Piste introuvable" });

      const recipients = await User.find({ _id: { $in: uniqueRecipientIds } }).select("_id").lean();
      if (recipients.length !== uniqueRecipientIds.length) {
        return res.status(404).json({ message: "Un ou plusieurs destinataires sont introuvables" });
      }
      const keys = uniqueRecipientIds.map((id) => friendshipPairKey(req.auth.sub, id));
      const acceptedKeys = new Set((await Friendship.find({
        pairKey: { $in: keys },
        status: "accepted",
      }).select("+pairKey").lean()).map((friendship) => friendship.pairKey));
      if (keys.some((key) => !acceptedKeys.has(key))) {
        return res.status(403).json({ message: "Une piste privée ne peut être partagée qu'avec un ami accepté" });
      }

      let createdCount = 0;
      for (const recipientId of uniqueRecipientIds) {
        try {
          const result = await Share.updateOne(
            { trackId: track.id, recipientId },
            { $setOnInsert: { trackId: track.id, ownerId: req.auth.sub, recipientId } },
            { upsert: true },
          );
          createdCount += result.upsertedCount;
        } catch (error) {
          if (error.code !== 11000) throw error;
          // A concurrent identical request is equivalent to the existing share.
        }
      }

      console.log(`[shares] Piste ${track.id} partagée avec ${uniqueRecipientIds.length} ami(s)`);
      return res.status(200).json({ createdCount, recipientCount: uniqueRecipientIds.length });
    } catch (error) {
      console.error("[shares] Erreur de création des partages", error);
      return next(error);
    }
  });

  /** Arrête un partage individuel ; seul le propriétaire peut le révoquer. */
  app.delete("/api/tracks/:id/shares/:userId", auth, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.userId)) {
      return res.status(404).json({ message: "Piste ou destinataire introuvable" });
    }

    try {
      const track = await Track.findOne({ _id: req.params.id, ownerId: req.auth.sub }).select("_id");
      if (!track) return res.status(404).json({ message: "Piste introuvable" });
      await Share.deleteOne({ trackId: track.id, ownerId: req.auth.sub, recipientId: req.params.userId });
      console.log(`[shares] Partage retiré : piste ${track.id}, destinataire ${req.params.userId}`);
      return res.status(204).end();
    } catch (error) {
      console.error("[shares] Erreur de révocation individuelle", error);
      return next(error);
    }
  });

  /** Arrête tous les partages d'une piste ; seul le propriétaire peut le faire. */
  app.delete("/api/tracks/:id/shares", auth, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Piste introuvable" });
    }

    try {
      const track = await Track.findOne({ _id: req.params.id, ownerId: req.auth.sub }).select("_id");
      if (!track) return res.status(404).json({ message: "Piste introuvable" });
      const result = await Share.deleteMany({ trackId: track.id, ownerId: req.auth.sub });
      console.log(`[shares] ${result.deletedCount} partage(s) révoqué(s) pour ${track.id}`);
      return res.status(204).end();
    } catch (error) {
      console.error("[shares] Erreur de révocation totale", error);
      return next(error);
    }
  });

  /**
   * Reçoit le champ audio, les métadonnées et la pochette facultative.
   * Les deux fichiers sont écrits sous des noms générés par le serveur.
   */
  app.post(
    "/api/tracks",
    auth,
    upload.fields([
      { name: "audio", maxCount: 1 },
      { name: "cover", maxCount: 1 },
    ]),
    async (req, res, next) => {
      try {
        const audioFile = req.files?.audio?.[0];
        const coverFile = req.files?.cover?.[0];
        if (!audioFile) {
          await cleanupTrackFiles(req.files);
          console.warn(`[tracks] Upload sans fichier par ${req.auth.sub}`);
          return res.status(400).json({ message: "Fichier audio requis" });
        }

        if (coverFile && coverFile.size > MAX_COVER_SIZE) {
          await cleanupTrackFiles(req.files);
          return res.status(413).json({ message: "La pochette ne peut pas dépasser 2 Mo" });
        }

        let metadata;
        try {
          metadata = parseTrackUploadMetadata(req.body, audioFile.originalname);
        } catch (error) {
          await cleanupTrackFiles(req.files);
          return res.status(400).json({ message: error.message });
        }

        const owner = await User.findById(req.auth.sub).select("name").lean();
        if (!owner) {
          await cleanupTrackFiles(req.files);
          return res.status(404).json({ message: "Utilisateur inconnu" });
        }

        const track = await Track.create({
          ownerId: req.auth.sub,
          searchAuthorName: owner.name,
          ...metadata,
          originalName: audioFile.originalname,
          storedName: audioFile.filename,
          mimeType: audioFile.mimetype,
          size: audioFile.size,
          hasCover: Boolean(coverFile),
          ...(coverFile ? { coverStoredName: coverFile.filename } : {}),
        });

        console.log(`[tracks] Upload enregistré : ${track.id}`);
        res.status(201).json(track.toPublic());
      } catch (error) {
        console.error("[tracks] Erreur après l'enregistrement du fichier", error);

        // Si MongoDB échoue après l'écriture sur disque, on tente de nettoyer
        // le fichier orphelin. L'erreur de nettoyage est elle aussi loguée.
        await cleanupTrackFiles(req.files);
        next(error);
      }
    },
  );

  /** Sert la pochette d'une piste appartenant à l'utilisateur authentifié. */
  app.get("/api/tracks/:id/cover", auth, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Pochette introuvable" });
    }

    try {
      const track = await Track.findById(req.params.id).select("+coverStoredName");

      if (!track || !(await canReadTrack(track, req.auth.sub)) || !track.hasCover || !track.coverStoredName) {
        console.warn(`[tracks] Pochette absente ou interdite : ${req.params.id}`);
        return res.status(404).json({ message: "Pochette introuvable" });
      }

      const extension = path.extname(track.coverStoredName).toLowerCase();
      const mimeType = COVER_MIME_TYPES.get(extension);
      if (!mimeType) {
        console.error(`[tracks] Extension de pochette inattendue pour ${track.id}`);
        return res.status(404).json({ message: "Pochette introuvable" });
      }

      const coverPath = path.join(COVERS, track.coverStoredName);
      res.type(mimeType);
      res.sendFile(coverPath, (error) => {
        if (!error) {
          console.log(`[tracks] Pochette envoyée : ${track.id}`);
          return;
        }

        console.error(`[tracks] Erreur d'envoi de la pochette ${track.id}`, error);
        if (res.headersSent) return;
        if (error.statusCode === 404) {
          return res.status(404).json({ message: "Pochette introuvable" });
        }
        next(error);
      });
    } catch (error) {
      console.error("[tracks] Erreur de préparation de la pochette", error);
      next(error);
    }
  });

  /** Télécharge l'original pour son propriétaire ou tout utilisateur si la piste est publique. */
  app.get("/api/tracks/:id/download", auth, async (req, res, next) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(404).json({ message: "Fichier introuvable" });
    }

    try {
      const track = await Track.findById(req.params.id).select("+storedName");

      if (!track || !(await canReadTrack(track, req.auth.sub))) {
        console.warn(`[tracks] Téléchargement introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Fichier introuvable" });
      }

      const downloadName = track.originalName
        .replace(/\\/g, "/")
        .split("/")
        .pop()
        ?.replace(/[\u0000-\u001f\u007f]/g, "_")
        .trim() || "piste-audio";
      const audioPath = path.join(UPLOADS, track.storedName);

      res.download(audioPath, downloadName, (error) => {
        if (!error) {
          console.log(`[tracks] Téléchargement envoyé : ${track.id}`);
          return;
        }

        console.error(`[tracks] Erreur d'envoi du téléchargement ${track.id}`, error);
        if (res.headersSent) return;
        if (error.statusCode === 404) {
          return res.status(404).json({ message: "Fichier introuvable" });
        }
        next(error);
      });
    } catch (error) {
      console.error("[tracks] Erreur de préparation du téléchargement", error);
      next(error);
    }
  });

  /** Envoie le contenu binaire d'une piste après vérification de sa propriété. */
  app.get("/api/tracks/:id/audio", auth, async (req, res, next) => {
    try {
      const track = await Track.findById(req.params.id).select("+storedName");

      if (!track || !(await canReadTrack(track, req.auth.sub))) {
        console.warn(`[tracks] Audio introuvable ou interdit : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      const audioPath = path.join(UPLOADS, track.storedName);
      res.type(track.mimeType);
      // Ce callback permet de loguer le succès ou l'erreur du transfert.
      res.sendFile(audioPath, (error) => {
        if (error) {
          console.error(`[tracks] Erreur d'envoi audio ${track.id}`, error);
          if (!res.headersSent) next(error);
          return;
        }
        console.log(`[tracks] Audio envoyé : ${track.id}`);
      });
    } catch (error) {
      console.error("[tracks] Erreur de préparation du flux audio", error);
      next(error);
    }
  });

  /**
   * Supprime la métadonnée et le fichier physique correspondant.
   * 403 si l'utilisateur voit la piste sans en être propriétaire, 404 si elle lui est invisible.
   */
  app.delete("/api/tracks/:id", auth, async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        return res.status(404).json({ message: "Piste inconnue" });
      }

      // Même règle de visibilité que /audio et /download (canReadTrack, inchangée).
      const found = await Track.findById(req.params.id);
      const canRead = found ? await canReadTrack(found, req.auth.sub) : false;
      const decision = trackDeleteDecision(found, req.auth.sub, canRead);
      if (decision === "not-found") {
        console.warn(`[tracks] Suppression : piste absente ou invisible ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }
      if (decision === "forbidden") {
        console.warn(`[tracks] Suppression refusée (pas propriétaire) : ${req.params.id}`);
        return res.status(403).json({ message: "Seul le propriétaire peut supprimer cette piste" });
      }

      const track = await Track.findOneAndDelete({
        _id: req.params.id,
        ownerId: req.auth.sub,
      }).select("+storedName +coverStoredName");

      if (!track) {
        console.warn(`[tracks] Suppression impossible : ${req.params.id}`);
        return res.status(404).json({ message: "Piste inconnue" });
      }

      await Share.deleteMany({ trackId: track.id });

      const audioPath = path.join(UPLOADS, track.storedName);
      const storedPaths = [audioPath];
      if (track.coverStoredName) {
        storedPaths.push(path.join(COVERS, track.coverStoredName));
      }
      try {
        await Promise.all(storedPaths.map((storedPath) => fsPromises.unlink(storedPath)));
        for (const storedPath of storedPaths) {
          console.log(`[tracks] Fichier supprimé : ${storedPath}`);
        }
      } catch (error) {
        // L'exception n'est volontairement pas ignorée : l'administrateur doit
        // voir ce fichier orphelin si sa suppression échoue.
        console.error(`[tracks] Fichier de piste non supprimé : ${audioPath}`, error);
        return res.status(500).json({
          message: "Métadonnée supprimée, mais un fichier de la piste n'a pas été supprimé",
        });
      }

      res.status(204).end();
    } catch (error) {
      console.error("[tracks] Erreur de suppression", error);
      next(error);
    }
  });

  // Le routeur dédié garde les règles de recherche hors du point d'entrée global.
  app.use("/api", createSearchRouter({ auth }));

  // Playlists (§5.2) : même règle d'accès aux pistes que /audio et /download.
  app.use("/api", createPlaylistRouter({ auth, canReadTrack }));

  /** Gestionnaire central des erreurs connues de l'application. */
  app.use((error, _req, res, next) => {
    console.error("[error] Erreur reçue par le gestionnaire central", error);

    // 413 pour un fichier trop gros, comme le demande la convention du spec.
    if (error?.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ message: "Fichier trop volumineux" });
    }
    if (
      error instanceof multer.MulterError ||
      error?.message === "Format audio non accepté" ||
      error?.message === "Format de pochette non accepté" ||
      error?.message === "Format d'image non accepté"
    ) {
      return res.status(400).json({ message: error.message });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    if (error?.name === "CastError") {
      return res.status(404).json({ message: "Ressource inconnue" });
    }

    next(error);
  });

  return app;
}
