const mongoose = require("mongoose");

const DislikeSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  postId: { type: mongoose.Schema.Types.ObjectId, ref: "Post", required: true },
  createdAt: { type: Date, default: Date.now },
});

// Prevent duplicate dislikes from the same user on the same post
DislikeSchema.index({ userId: 1, postId: 1 }, { unique: true });

const Dislike = mongoose.model("Dislike", DislikeSchema);
module.exports = Dislike;
