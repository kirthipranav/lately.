// Temporary policy for cards 23/24. Card 21 must extend this shared policy
// to accepted friends who can view the current event's unlocked feed.
async function accessiblePostIds(posts, viewerId) {
  return new Set(posts.filter(post => {
    const authorId = post.author?._id ?? post.author;
    return authorId != null && String(authorId) === String(viewerId);
  }).map(post => String(post._id)));
}

function isObjectId(value) {
  return typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);
}

module.exports = { accessiblePostIds, isObjectId };
