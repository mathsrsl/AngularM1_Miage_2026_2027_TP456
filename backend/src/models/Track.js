import mongoose from "mongoose";

/*
 * Ce schéma conserve les métadonnées d'une piste. Le fichier audio lui-même
 * reste sur le disque ; storedName contient le nom technique utilisé côté
 * serveur et n'est jamais exposé par toPublic().
 */
const schema = new mongoose.Schema(
  {
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 120,
    },
    description: { type: String, trim: true, maxlength: 1000, default: "" },
    // Dénormalisé pour rechercher par auteur sans jointure pendant Atlas Search.
    // Le champ reste interne et n'est jamais renvoyé par toPublic().
    searchAuthorName: { type: String, trim: true, default: "" },
    tags: {
      type: [{ type: String, trim: true, minlength: 1, maxlength: 30 }],
      default: [],
      validate: {
        validator: (tags) => tags.length <= 10,
        message: "Une piste ne peut pas avoir plus de 10 tags",
      },
    },
    visibility: {
      type: String,
      enum: ["private", "public"],
      default: "private",
    },
    duration: { type: Number, min: 0 },
    originalName: { type: String, required: true },
    storedName: { type: String, required: true, select: false },
    hasCover: { type: Boolean, default: false },
    coverStoredName: { type: String, select: false },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

// Cet index accélère la liste des pistes d'un utilisateur triées par date.
schema.index({ ownerId: 1, createdAt: -1 });
schema.index(
  { title: "text", description: "text", tags: "text", searchAuthorName: "text" },
  { name: "track_personal_search_text", default_language: "french" },
);

/**
 * Convertit un document Mongoose en objet sûr pour le frontend.
 * L'identifiant MongoDB devient la propriété simple `id` attendue par Angular.
 */
schema.methods.toPublic = function () {
  console.debug(`[track-model] Préparation de la piste publique ${this.id}`);
  return {
    id: this.id,
    ownerId: String(this.ownerId),
    title: this.title,
    description: this.description ?? "",
    tags: this.tags ?? [],
    visibility: this.visibility ?? "private",
    duration: this.duration ?? null,
    hasCover: this.hasCover ?? false,
    originalName: this.originalName,
    mimeType: this.mimeType,
    size: this.size,
    createdAt: this.createdAt,
  };
};

export const Track = mongoose.model("Track", schema);
