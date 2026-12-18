const DEFAULT_AVATAR_URL = "/assets/default-avatar.png";

function avatarUrlOrDefault(url) {
  return url || DEFAULT_AVATAR_URL;
}

// Lean queries do not apply Mongoose defaults to older user records.
function withDefaultAvatar(author) {
  if (!author) return author;
  const result = typeof author.toObject === "function" ? author.toObject() : author;
  return { ...result, avatarUrl: avatarUrlOrDefault(result.avatarUrl) };
}

function withPostAvatars(post) {
  return {
    ...post,
    author: withDefaultAvatar(post.author),
    ...(Array.isArray(post.comments) ? {
      comments: post.comments.map(comment => ({
        ...comment, author: withDefaultAvatar(comment.author),
      })),
    } : {}),
  };
}

module.exports = { DEFAULT_AVATAR_URL, avatarUrlOrDefault, withDefaultAvatar, withPostAvatars };
