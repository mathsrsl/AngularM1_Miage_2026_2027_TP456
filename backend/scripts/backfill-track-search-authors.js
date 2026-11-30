import mongoose from "mongoose";
import { Track } from "../src/models/Track.js";
import { User } from "../src/models/User.js";

const uri = process.env.MONGODB_URI;
if (!uri) throw new Error("MONGODB_URI manque dans l'environnement");

try {
  await mongoose.connect(uri);
  const users = await User.find().select("_id name").lean();
  const namesById = new Map(users.map((user) => [String(user._id), user.name]));
  const cursor = Track.find().select("_id ownerId").lean().cursor();
  let operations = [];
  let updated = 0;
  let missingOwners = 0;

  for await (const track of cursor) {
    const name = namesById.get(String(track.ownerId));
    if (!name) {
      missingOwners += 1;
      continue;
    }
    operations.push({ updateOne: { filter: { _id: track._id }, update: { $set: { searchAuthorName: name } } } });
    if (operations.length === 500) {
      const result = await Track.bulkWrite(operations, { ordered: false });
      updated += result.modifiedCount;
      operations = [];
    }
  }
  if (operations.length) {
    const result = await Track.bulkWrite(operations, { ordered: false });
    updated += result.modifiedCount;
  }

  console.log(`[search] Rétro-remplissage terminé : ${updated} piste(s), ${missingOwners} propriétaire(s) absent(s).`);
} catch (error) {
  console.error("[search] Échec du rétro-remplissage des auteurs", error);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
