const mongoose = require("mongoose");

const CommentSchema = new mongoose.Schema(
  {
    content: { type: String, required: true, trim: true, maxLength: 300 },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    post: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Post",
      required: true,
    },
  },
  { timestamps: true }
);

CommentSchema.index({ post: 1, createdAt: 1, _id: 1 });

const Comment = mongoose.model("Comment", CommentSchema);

module.exports = Comment;
