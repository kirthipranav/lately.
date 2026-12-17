const { withDefaultAvatar } = require("../lib/defaultAvatar");
const Comment = require("../models/comment");
const Post = require("../models/post");
const { generateToken } = require("../lib/token");

async function createComment(req, res) {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }

    const comment = new Comment({
      content: req.body.content,
      author: req.user_id,
      post: post._id,
    });
    await comment.save();
    await comment.populate("author", "username displayName avatarUrl");

    const newToken = generateToken(req.user_id, req.token_version);
    res.status(201).json({
      message: "Comment created",
      comment: { ...comment.toJSON(), author: withDefaultAvatar(comment.author) },
      token: newToken,
    });
  } catch (err) {
    console.error(err);
    const firstError = err.errors && Object.values(err.errors)[0];
    const message = firstError ? firstError.message : "Could not create comment.";
    res.status(400).json({ message });
  }
}

const CommentsController = {
  createComment,
};

module.exports = CommentsController;
