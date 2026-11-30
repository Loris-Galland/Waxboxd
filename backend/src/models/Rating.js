import mongoose from "mongoose";

/* Une note par utilisateur et par piste (index unique) : voter à nouveau remplace la note. */
const schema = new mongoose.Schema(
  {
    trackId: { type: mongoose.Schema.Types.ObjectId, ref: "Track", required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    value: { type: Number, required: true, min: 1, max: 5 },
  },
  { timestamps: true },
);

schema.index({ trackId: 1, userId: 1 }, { unique: true });

export const Rating = mongoose.model("Rating", schema);
