// Exercise the real Express routes, JWT checks and controllers without MongoDB.
// Database integration and unique-index concurrency are tested separately.
const request = require("supertest");
const mongoose = require("mongoose");
const JWT = require("jsonwebtoken");
const app = require("../../app");
const User = require("../../models/user");
const Post = require("../../models/post");
const Comment = require("../../models/comment");
const Reaction = require("../../models/reaction");
const { generateToken } = require("../../lib/token");

const owner = new mongoose.Types.ObjectId();
const other = new mongoose.Types.ObjectId();
const post = new mongoose.Types.ObjectId();
const comment = new mongoose.Types.ObjectId();
const path = `/posts/${post}`;
const query = result => ({ select: () => ({ lean: async () => result }) });

function api(method, suffix, token = generateToken(String(owner), 3)) {
  return request(app)[method](path + suffix).set("Authorization", `Bearer ${token}`);
}

beforeEach(() => {
  jest.spyOn(User, "findById").mockImplementation(() => query({ tokenVersion: 3 }));
  jest.spyOn(Post, "findById").mockImplementation(() => query({ _id: post, author: owner }));
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

test("real route rejects a missing or revoked token before accessing a post", async () => {
  expect((await request(app).get(path + "/comments")).statusCode).toBe(401);
  expect((await api("get", "/reactions", generateToken(String(owner), 2))).statusCode).toBe(401);
  expect(Post.findById).not.toHaveBeenCalled();
});

test("non-owner cannot call any interaction route", async () => {
  const denied = generateToken(String(other), 3);
  const results = await Promise.all([
    api("get", "/comments", denied),
    api("post", "/comments", denied).send({ content: "hello" }),
    api("delete", `/comments/${comment}`, denied),
    api("get", "/reactions", denied),
    api("put", "/reactions", denied).send({ emoji: "🔥" }),
    api("delete", "/reactions", denied),
  ]);
  expect(results.map(result => result.statusCode)).toEqual([404, 404, 404, 404, 404, 404]);
});

test("validates input before saving anything", async () => {
  const save = jest.spyOn(Comment.prototype, "save");
  const upsert = jest.spyOn(Reaction, "findOneAndUpdate");
  expect((await api("post", "/comments").send({ content: "   " })).statusCode).toBe(400);
  expect((await api("put", "/reactions").send({ emoji: "not-supported" })).statusCode).toBe(400);
  expect(save).not.toHaveBeenCalled();
  expect(upsert).not.toHaveBeenCalled();
});

test("comment creation uses identity from token and returns the refreshed token", async () => {
  const save = jest.spyOn(Comment.prototype, "save").mockResolvedValue();
  jest.spyOn(Comment.prototype, "populate").mockResolvedValue();
  jest.spyOn(Comment, "countDocuments").mockResolvedValue(1);
  const result = await api("post", "/comments").send({ content: "  hello  ", author: String(other) });
  expect(result.statusCode).toBe(201);
  expect(save.mock.instances[0].author).toEqual(owner);
  expect(save.mock.instances[0].post).toEqual(post);
  expect(result.body.comment.content).toBe("hello");
  expect(result.body.commentCount).toBe(1);
  expect(JWT.decode(result.body.token).ver).toBe(3);
});

test("comment deletion restricts the database operation by post and author", async () => {
  const remove = jest.spyOn(Comment, "findOneAndDelete").mockResolvedValueOnce(null).mockResolvedValue({ _id: comment });
  jest.spyOn(Comment, "countDocuments").mockResolvedValue(0);
  expect((await api("delete", `/comments/${comment}`)).statusCode).toBe(404);
  const result = await api("delete", `/comments/${comment}`);
  expect(remove).toHaveBeenCalledWith({ _id: String(comment), post, author: String(owner) });
  expect(result.body).toMatchObject({ commentId: String(comment), commentCount: 0 });
});

test("reaction upsert retries duplicate-key race and keeps logout token version", async () => {
  jest.spyOn(Reaction, "init").mockResolvedValue();
  const upsert = jest.spyOn(Reaction, "findOneAndUpdate")
    .mockRejectedValueOnce(Object.assign(new Error("duplicate"), { code: 11000 })).mockResolvedValue({});
  jest.spyOn(Reaction, "find").mockReturnValue(query([{ user: owner, emoji: "🔥" }]));
  const result = await api("put", "/reactions").send({ emoji: "🔥", user: String(other) });
  expect(result.statusCode).toBe(200);
  expect(upsert).toHaveBeenCalledTimes(2);
  expect(upsert).toHaveBeenCalledWith({ post, user: String(owner) }, { $set: { emoji: "🔥" } }, expect.objectContaining({ upsert: true }));
  expect(result.body).toMatchObject({ viewerReaction: "🔥", reactionCounts: { "🔥": 1 } });
  expect(JWT.decode(result.body.token).ver).toBe(3);
});

test("reaction removal is scoped to viewer and post", async () => {
  const remove = jest.spyOn(Reaction, "deleteOne").mockResolvedValue({ deletedCount: 0 });
  jest.spyOn(Reaction, "find").mockReturnValue(query([{ user: other, emoji: "👍" }]));
  const result = await api("delete", "/reactions");
  expect(result.statusCode).toBe(200);
  expect(remove).toHaveBeenCalledWith({ post, user: String(owner) });
  expect(result.body).toMatchObject({ viewerReaction: null, reactionCounts: { "👍": 1 } });
});

test("reaction options return the full ordered list and refreshed token without querying posts", async () => {
  const result = await request(app).get("/reactions/options")
    .set("Authorization", `Bearer ${generateToken(String(owner), 3)}`);
  expect(result.statusCode).toBe(200);
  expect(result.body.emojis).toEqual([
    "❤️", "😂", "😍", "🔥", "😮",
    "👍", "😭", "💀", "🥹", "🙌",
    "👀", "🤩", "🫶", "👏", "💯",
  ]);
  expect(result.body.emojis).toEqual(Reaction.REACTION_EMOJIS);
  expect(JWT.verify(result.body.token, process.env.JWT_SECRET).ver).toBe(3);
  expect(Post.findById).not.toHaveBeenCalled();
});

test("reaction options require a current token", async () => {
  expect((await request(app).get("/reactions/options")).statusCode).toBe(401);
  const result = await request(app).get("/reactions/options")
    .set("Authorization", `Bearer ${generateToken(String(owner), 2)}`);
  expect(result.statusCode).toBe(401);
});

test.each(["😭", "💀", "🥹", "🙌", "👀", "🤩", "🫶", "👏", "💯"])(
  "accepts expanded reaction %s and includes all count keys",
  async emoji => {
    jest.spyOn(Reaction, "init").mockResolvedValue();
    const upsert = jest.spyOn(Reaction, "findOneAndUpdate").mockResolvedValue({});
    jest.spyOn(Reaction, "find").mockReturnValue(query([{ user: owner, emoji }]));
    const result = await api("put", "/reactions").send({ emoji });
    expect(result.statusCode).toBe(200);
    expect(upsert).toHaveBeenCalledWith(
      { post, user: String(owner) }, { $set: { emoji } }, expect.objectContaining({ upsert: true })
    );
    expect(result.body.viewerReaction).toBe(emoji);
    expect(result.body.reactionCounts[emoji]).toBe(1);
    expect(Object.keys(result.body.reactionCounts)).toEqual(Reaction.REACTION_EMOJIS);
  }
);
