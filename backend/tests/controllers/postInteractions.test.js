const request = require("supertest");
const mongoose = require("mongoose");
const JWT = require("jsonwebtoken");
const app = require("../../app");
const User = require("../../models/user");
const Post = require("../../models/post");
const Comment = require("../../models/comment");
const Reaction = require("../../models/reaction");
const Friendship = require("../../models/friendship");
const { generateToken } = require("../../lib/token");
const { DEFAULT_AVATAR_URL } = require("../../lib/defaultAvatar");

require("../mongodb_helper");

let owner, other, post, otherPost;
let ownerToken, otherToken;

beforeAll(async () => {
  await Promise.all([Reaction.init(), Friendship.init()]);
});

beforeEach(async () => {
  owner = await User.create({ email: "owner@interactions.test", username: "owner", password: "password123", tokenVersion: 2 });
  other = await User.create({ email: "other@interactions.test", username: "other", password: "password123" });
  post = await Post.create({ content: "Owner post", author: owner._id });
  otherPost = await Post.create({ content: "Other post", author: other._id });
  ownerToken = generateToken(owner.id, owner.tokenVersion);
  otherToken = generateToken(other.id, other.tokenVersion);
});

afterEach(async () => {
  await Promise.all([Reaction.deleteMany({}), Comment.deleteMany({}), Friendship.deleteMany({})]);
  await Post.deleteMany({});
  await User.deleteMany({});
});

function api(method, path, token = ownerToken) {
  return request(app)[method](path).set("Authorization", `Bearer ${token}`);
}

const commentsPath = () => `/posts/${post.id}/comments`;
const reactionsPath = () => `/posts/${post.id}/reactions`;

test("creates a trimmed comment, ignores client-supplied identity and returns count and versioned token", async () => {
  const response = await api("post", commentsPath()).send({
    content: "  Nice post!  ", author: other.id, post: otherPost.id,
  });
  expect(response.statusCode).toBe(201);
  expect(response.body.comment).toMatchObject({
    content: "Nice post!",
    post: post.id,
    author: { _id: owner.id, username: "owner", avatarUrl: DEFAULT_AVATAR_URL },
  });
  expect(response.body.comment.author).not.toHaveProperty("password");
  expect(response.body.comment.author).not.toHaveProperty("email");
  expect(response.body.commentCount).toBe(1);
  expect(JWT.verify(response.body.token, process.env.JWT_SECRET).ver).toBe(2);
});

test.each([{}, { content: "  " }, { content: 12 }, { content: ["hello"] }, { content: "x".repeat(301) }])(
  "rejects invalid comment bodies: %j",
  async body => {
    expect((await api("post", commentsPath()).send(body)).statusCode).toBe(400);
    expect(await Comment.countDocuments()).toBe(0);
  }
);

test("lists comments oldest first and deletes only the viewer's comment on this post", async () => {
  const first = await Comment.create({ content: "First", author: owner._id, post: post._id, createdAt: new Date("2024-01-01") });
  const second = await Comment.create({ content: "Second", author: other._id, post: post._id, createdAt: new Date("2024-01-02") });
  const wrongPost = await Comment.create({ content: "Wrong post", author: owner._id, post: otherPost._id });
  const list = await api("get", commentsPath());
  expect(list.statusCode).toBe(200);
  expect(list.body.comments.map(comment => comment._id)).toEqual([first.id, second.id]);
  expect(list.body.commentCount).toBe(2);
  for (const id of [second.id, wrongPost.id, new mongoose.Types.ObjectId().toString()]) {
    expect((await api("delete", `${commentsPath()}/${id}`)).statusCode).toBe(404);
  }
  expect((await api("delete", `${commentsPath()}/invalid`)).statusCode).toBe(400);
  const deletion = await api("delete", `${commentsPath()}/${first.id}`);
  expect(deletion.statusCode).toBe(200);
  expect(deletion.body).toMatchObject({ commentId: first.id, commentCount: 1 });
  expect(await Comment.findById(first.id)).toBeNull();
  expect(await Comment.findById(second.id)).not.toBeNull();
  expect(await Comment.findById(wrongPost.id)).not.toBeNull();
});

test("reaction is idempotent, replaceable and removable without changing someone else's reaction", async () => {
  await Reaction.create({ post: post._id, user: other._id, emoji: "👍" });
  const first = await api("put", reactionsPath()).send({ emoji: "🔥", user: other.id });
  expect(first.statusCode).toBe(200);
  expect(first.body).toMatchObject({ viewerReaction: "🔥", reactionCounts: { "🔥": 1, "👍": 1 } });
  expect(JWT.verify(first.body.token, process.env.JWT_SECRET).ver).toBe(2);
  const repeat = await api("put", reactionsPath()).send({ emoji: "🔥" });
  expect(repeat.body.reactionCounts["🔥"]).toBe(1);
  const changed = await api("put", reactionsPath()).send({ emoji: "🫶" });
  expect(changed.body).toMatchObject({ viewerReaction: "🫶", reactionCounts: { "🔥": 0, "🫶": 1, "👍": 1 } });
  expect(await Reaction.countDocuments({ post: post._id, user: owner._id })).toBe(1);
  const get = await api("get", reactionsPath());
  expect(get.body.viewerReaction).toBe("🫶");
  expect(Object.keys(get.body.reactionCounts)).toEqual(Reaction.REACTION_EMOJIS);
  for (let i = 0; i < 2; i++) {
    const deleted = await api("delete", reactionsPath());
    expect(deleted.statusCode).toBe(200);
    expect(deleted.body).toMatchObject({ viewerReaction: null, reactionCounts: { "🫶": 0, "👍": 1 } });
  }
  expect(await Reaction.countDocuments({ post: post._id })).toBe(1);
});

test.each([{}, { emoji: "no" }, { emoji: ["🔥"] }, { emoji: 2 }, { emoji: "🔥🔥" }])(
  "rejects unsupported reactions: %j", async body => {
    expect((await api("put", reactionsPath()).send(body)).statusCode).toBe(400);
    expect(await Reaction.countDocuments()).toBe(0);
  }
);

test("concurrent reaction updates create just one reaction", async () => {
  const results = await Promise.all(["🔥", "😂", "❤️", "👍"].map(emoji =>
    api("put", reactionsPath()).send({ emoji })
  ));
  expect(results.map(result => result.statusCode)).toEqual([200, 200, 200, 200]);
  expect(await Reaction.countDocuments({ user: owner._id, post: post._id })).toBe(1);
});

test("the database rejects a duplicate user/post reaction", async () => {
  await Reaction.create({ user: owner._id, post: post._id, emoji: "🔥" });
  await expect(Reaction.create({ user: owner._id, post: post._id, emoji: "😂" }))
    .rejects.toMatchObject({ code: 11000 });
});

test("requires a valid token, including the current logout token version", async () => {
  const stale = generateToken(owner.id, 0);
  expect((await request(app).get(commentsPath())).statusCode).toBe(401);
  expect((await api("put", reactionsPath(), stale).send({ emoji: "🔥" })).statusCode).toBe(401);
});

test("rejects malformed and nonexistent post IDs", async () => {
  for (const suffix of ["comments", "reactions"]) {
    expect((await api("get", `/posts/bad/${suffix}`)).statusCode).toBe(400);
    expect((await api("get", `/posts/${new mongoose.Types.ObjectId()}/${suffix}`)).statusCode).toBe(404);
  }
});

test("even accepted friends cannot interact until the card 21 feed policy is implemented", async () => {
  await Friendship.create({ requester: owner._id, recipient: other._id, status: "accepted" });
  const comment = await Comment.create({ post: post._id, author: other._id, content: "Existing comment" });
  const attempts = [
    api("get", commentsPath(), otherToken),
    api("post", commentsPath(), otherToken).send({ content: "No access" }),
    api("delete", `${commentsPath()}/${comment.id}`, otherToken),
    api("get", reactionsPath(), otherToken),
    api("put", reactionsPath(), otherToken).send({ emoji: "🔥" }),
    api("delete", reactionsPath(), otherToken),
  ];
  const responses = await Promise.all(attempts);
  expect(responses.map(response => response.statusCode)).toEqual([404, 404, 404, 404, 404, 404]);
  expect(await Comment.countDocuments()).toBe(1);
  expect(await Reaction.countDocuments()).toBe(0);
});

test("both feeds show own interactions and hide other posts' interactions", async () => {
  await Comment.create({ post: post._id, author: owner._id, content: "Private comment" });
  await Reaction.create({ post: post._id, user: owner._id, emoji: "🔥" });
  const ownFeed = await api("get", "/posts");
  expect(ownFeed.statusCode).toBe(200);
  expect(ownFeed.body.posts.find(item => item._id === post.id)).toMatchObject({
    canInteract: true, commentCount: 1, viewerReaction: "🔥", reactionCounts: { "🔥": 1 },
  });
  const ownProfile = await api("get", "/users/owner/posts");
  expect(ownProfile.body.posts[0].comments[0].content).toBe("Private comment");
  for (const path of ["/posts", "/users/owner/posts"]) {
    const response = await api("get", path, otherToken);
    expect(response.statusCode).toBe(200);
    expect(response.body.posts.find(item => item._id === post.id)).toMatchObject({
      canInteract: false, comments: [], commentCount: null, reactionCounts: null, viewerReaction: null,
    });
    expect(JSON.stringify(response.body)).not.toContain("Private comment");
  }
});
