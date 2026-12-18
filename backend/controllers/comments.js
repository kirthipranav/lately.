const Comment = require("../models/comment");
const { generateToken } = require("../lib/token");
const { isObjectId } = require("../lib/postInteractionAccess");
const { commentsForPosts, serializeComment } = require("../lib/postInteractions");

async function getComments(req, res) {
  try {
    const comments = await commentsForPosts([req.interactionPost._id]);
    return res.status(200).json({
      comments: comments.map(serializeComment),
      commentCount: comments.length,
      token: generateToken(req.user_id, req.token_version),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Could not load comments." });
  }
}

async function createComment(req, res) {
  try {
    const content = req.body?.content;
    if (typeof content !== "string" || !content.trim() || content.trim().length > 300) {
      return res.status(400).json({ message: "Comment must contain 1–300 characters." });
    }
    const postId = req.interactionPost._id;
    const comment = new Comment({
      content: content.trim(),
      author: req.user_id,
      post: postId,
    });
    await comment.save();
    await comment.populate("author", "username displayName avatarUrl");
    const commentCount = await Comment.countDocuments({ post: postId });

    return res.status(201).json({
      message: "Comment created",
      comment: serializeComment(comment),
      commentCount,
      token: generateToken(req.user_id, req.token_version),
    });
  } catch (err) {
    console.error(err);
    if (err.name === "ValidationError") {
      return res.status(400).json({ message: "Invalid comment." });
    }
    return res.status(500).json({ message: "Could not create comment." });
  }
}

async function deleteComment(req, res) {
  try {
    const { commentId } = req.params;
    if (!isObjectId(commentId)) {
      return res.status(400).json({ message: "Invalid comment ID" });
    }
    const postId = req.interactionPost._id;
    // Ownership and post membership must both match, even for the post owner.
    const deleted = await Comment.findOneAndDelete({
      _id: commentId,
      author: req.user_id,
      post: postId,
    });
    if (!deleted) return res.status(404).json({ message: "Comment not found" });

    return res.status(200).json({
      message: "Comment deleted",
      commentId: deleted._id,
      commentCount: await Comment.countDocuments({ post: postId }),
      token: generateToken(req.user_id, req.token_version),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Could not delete comment." });
  }
}

module.exports = { getComments, createComment, deleteComment };
