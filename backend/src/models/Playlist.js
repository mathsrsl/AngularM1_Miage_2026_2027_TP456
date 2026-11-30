import mongoose from "mongoose";

/** Nombre maximal de morceaux dans une playlist (choix validé par le binôme). */
export const PLAYLIST_MAX_TRACKS = 200;

/*
 * Playlist (§5.2) : { ownerId, name, description, visibility, trackIds, createdAt }.
 * Un même morceau peut figurer plusieurs fois dans trackIds.
 */
const schema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    visibility: {
      type: String,
      enum: ["private", "public"],
      default: "private",
    },
    trackIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "Track" }],
      default: [],
      validate: {
        validator: (trackIds) => trackIds.length <= PLAYLIST_MAX_TRACKS,
        message: `Une playlist ne peut pas contenir plus de ${PLAYLIST_MAX_TRACKS} morceaux`,
      },
    },
  },
  { timestamps: true },
);

// Liste « mes playlists » triée par date.
schema.index({ ownerId: 1, createdAt: -1 });

/** Résumé renvoyé dans les listes : sans le détail des morceaux. */
schema.methods.toSummary = function () {
  return {
    id: this.id,
    ownerId: String(this.ownerId),
    name: this.name,
    description: this.description ?? "",
    visibility: this.visibility ?? "private",
    trackCount: this.trackIds.length,
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

export const Playlist = mongoose.model("Playlist", schema);
