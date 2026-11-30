import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    trackId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Track",
      required: true,
    },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

schema.index({ trackId: 1, recipientId: 1 }, { unique: true });
schema.index({ recipientId: 1, createdAt: -1 });

export const Share = mongoose.model("Share", schema);
