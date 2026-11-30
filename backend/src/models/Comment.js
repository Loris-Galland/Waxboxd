import mongoose from "mongoose";

export const COMMENT_MAX_LENGTH = 500;

const schema = new mongoose.Schema(
  {
    trackId: { type: mongoose.Schema.Types.ObjectId, ref: "Track", required: true, index: true },
    authorId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    text: { type: String, required: true, trim: true, maxlength: COMMENT_MAX_LENGTH },
  },
  { timestamps: true },
);

export const Comment = mongoose.model("Comment", schema);
