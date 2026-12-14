const Like = require("../models/likeButton");
const Dislike = require("../models/dislikeButton");

// Adds likedByMe and dislikedByMe to each post, for the given viewer.
// Expects plain objects (from .lean()) and returns new ones.
async function withReactions(posts, viewerId) {
  const postIds = posts.map((post) => post._id);

  const [likes, dislikes] = await Promise.all([
    Like.find({ userId: viewerId, postId: { $in: postIds } }).select("postId"),
    Dislike.find({ userId: viewerId, postId: { $in: postIds } }).select("postId"),
  ]);

  const likedIds = new Set(likes.map((like) => like.postId.toString()));
  const dislikedIds = new Set(dislikes.map((dislike) => dislike.postId.toString()));

  return posts.map((post) => ({
    ...post,
    likeCount: post.likeCount || 0,
    dislikeCount: post.dislikeCount || 0,
    likedByMe: likedIds.has(post._id.toString()),
    dislikedByMe: dislikedIds.has(post._id.toString()),
  }));
}

module.exports = { withReactions };