import mongoose from "mongoose";

/* Ce qu'un utilisateur a fait sur un morceau, pour le fil d'activité de ses amis. */
const schema = new mongoose.Schema(
  {
    actorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    trackId: { type: mongoose.Schema.Types.ObjectId, ref: "Track", required: true, index: true },
    type: { type: String, enum: ["publish", "rate", "comment"], required: true },
    value: { type: Number },
  },
  { timestamps: true },
);

schema.index({ actorId: 1, updatedAt: -1 });

export const Activity = mongoose.model("Activity", schema);
