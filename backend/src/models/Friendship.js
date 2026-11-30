import mongoose from "mongoose";

/*
 * Une amitié est un seul document pour la paire : `from` a invité `to`.
 * `pair` contient les deux ids triés, son index unique empêche les doublons
 * quel que soit le sens de l'invitation.
 */
const schema = new mongoose.Schema(
  {
    from: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    pair: { type: String, required: true, unique: true },
    status: { type: String, enum: ["pending", "accepted"], default: "pending" },
  },
  { timestamps: true },
);

/** Clé identique pour (a, b) et (b, a). */
export const pairKey = (a, b) => [String(a), String(b)].sort().join(":");

export const Friendship = mongoose.model("Friendship", schema);
