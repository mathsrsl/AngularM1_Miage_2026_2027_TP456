import { Track } from "../models/Track.js";

/** Keep the internal search copy of a user's name current on all their tracks. */
export async function syncTrackSearchAuthor(ownerId, name) {
  const result = await Track.updateMany({ ownerId }, { $set: { searchAuthorName: name } });
  console.log(`[search] Auteur actualisé sur ${result.modifiedCount} piste(s) de ${ownerId}`);
}
