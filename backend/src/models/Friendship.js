import mongoose from "mongoose";

const schema = new mongoose.Schema(
  {
    requesterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    recipientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined"],
      required: true,
      default: "pending",
    },
    // Canonical key prevents the same pair being stored in both directions.
    pairKey: { type: String, required: true, unique: true, select: false },
  },
  { timestamps: true },
);

schema.index({ requesterId: 1, status: 1 });
schema.index({ recipientId: 1, status: 1 });

export const Friendship = mongoose.model("Friendship", schema);
