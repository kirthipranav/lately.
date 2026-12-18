const Post = require("../models/post");
const { accessiblePostIds, isObjectId } = require("../lib/postInteractionAccess");

async function requirePostInteractionAccess(req, res, next) {
  try {
    const { postId } = req.params;
    if (!isObjectId(postId)) {
      return res.status(400).json({ message: "Invalid post ID" });
    }
    const post = await Post.findById(postId).select("_id author").lean();
    const allowed = post && await accessiblePostIds([post], req.user_id);
    if (!allowed || !allowed.has(String(post._id))) {
      return res.status(404).json({ message: "Post not found" });
    }
    req.interactionPost = post;
    next();
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not check post access." });
  }
}

module.exports = requirePostInteractionAccess;
