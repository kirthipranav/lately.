const Comment = require("../models/comment");
const Reaction = require("../models/reaction");
const { accessiblePostIds } = require("./postInteractionAccess");
const { withDefaultAvatar, withPostAvatars } = require("./defaultAvatar");

function emptyReactionCounts() {
  return Object.fromEntries(Reaction.REACTION_EMOJIS.map(emoji => [emoji, 0]));
}

function summarizeReactions(reactions, viewerId) {
  const reactionCounts = emptyReactionCounts();
  let viewerReaction = null;
  for (const reaction of reactions) {
    if (!Object.hasOwn(reactionCounts, reaction.emoji)) continue;
    reactionCounts[reaction.emoji]++;
    if (String(reaction.user) === String(viewerId)) {
      viewerReaction = reaction.emoji;
    }
  }
  return { reactionCounts, viewerReaction };
}

function commentsForPosts(postIds) {
  return Comment.find({ post: { $in: postIds } })
    .sort({ createdAt: 1, _id: 1 })
    .populate("author", "username displayName avatarUrl")
    .lean();
}

function serializeComment(comment) {
  const result = typeof comment.toJSON === "function" ? comment.toJSON() : comment;
  return { ...result, author: withDefaultAvatar(result.author) };
}

async function getReactionSummary(postId, viewerId) {
  const reactions = await Reaction.find({ post: postId }).select("user emoji").lean();
  return summarizeReactions(reactions, viewerId);
}

function groupByPost(documents) {
  const grouped = new Map();
  for (const document of documents) {
    const key = String(document.post);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(document);
  }
  return grouped;
}

// Check access before fetching interactions. This keeps both post lists
// consistent with direct comment/reaction endpoints and avoids N+1 queries.
async function withPostInteractions(posts, viewerId) {
  const allowed = await accessiblePostIds(posts, viewerId);
  const ids = [...allowed];
  let commentsByPost = new Map();
  let reactionsByPost = new Map();
  if (ids.length) {
    const [comments, reactions] = await Promise.all([
      commentsForPosts(ids),
      Reaction.find({ post: { $in: ids } }).select("post user emoji").lean(),
    ]);
    commentsByPost = groupByPost(comments);
    reactionsByPost = groupByPost(reactions);
  }

  return posts.map(post => {
    const id = String(post._id);
    if (!allowed.has(id)) {
      return withPostAvatars({
        ...post,
        canInteract: false,
        comments: [],
        commentCount: 0,
        reactionCounts: emptyReactionCounts(),
        viewerReaction: null,
      });
    }
    const comments = commentsByPost.get(id) || [];
    return withPostAvatars({
      ...post,
      canInteract: true,
      comments,
      commentCount: comments.length,
      ...summarizeReactions(reactionsByPost.get(id) || [], viewerId),
    });
  });
}

module.exports = { commentsForPosts, serializeComment, getReactionSummary, summarizeReactions, withPostInteractions };
