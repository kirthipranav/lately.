const mongoose = require("mongoose");
const Reaction = require("../../models/reaction");
const Comment = require("../../models/comment");
const { accessiblePostIds } = require("../../lib/postInteractionAccess");
const { summarizeReactions, withPostInteractions } = require("../../lib/postInteractions");
const { DEFAULT_AVATAR_URL } = require("../../lib/defaultAvatar");

const id = () => new mongoose.Types.ObjectId();
afterEach(() => jest.restoreAllMocks());

test("the interim access policy handles raw and populated author IDs and missing authors", async () => {
  const viewer = id();
  const posts = [
    { _id: id(), author: viewer },
    { _id: id(), author: { _id: viewer } },
    { _id: id(), author: id() },
    { _id: id(), author: null },
  ];
  expect(await accessiblePostIds(posts, viewer.toString())).toEqual(new Set(posts.slice(0, 2).map(post => String(post._id))));
});

test("summarizes only supported emoji and identifies the viewer's reaction", () => {
  const viewer = id();
  expect(summarizeReactions([
    { user: viewer, emoji: "🔥" },
    { user: id(), emoji: "🔥" },
    { user: id(), emoji: "❤️" },
    { user: id(), emoji: "__proto__" },
    { user: id(), emoji: "🫶" },
  ], viewer.toString())).toEqual({
    reactionCounts: {
      "❤️": 1, "😂": 0, "😍": 0, "🔥": 2, "😮": 0,
      "👍": 0, "😭": 0, "💀": 0, "🥹": 0, "🙌": 0,
      "👀": 0, "🤩": 0, "🫶": 1, "👏": 0, "💯": 0,
    },
    viewerReaction: "🔥",
  });
});

test("locked posts never query comments or reactions and cannot expose embedded fields", async () => {
  const comments = jest.spyOn(Comment, "find");
  const reactions = jest.spyOn(Reaction, "find");
  const [post] = await withPostInteractions([{
    _id: id(), author: { _id: id() }, comments: [{ content: "private" }],
    viewerReaction: "🔥", reactionCounts: { "🔥": 4 }, commentCount: 1,
  }], String(id()));
  expect(comments).not.toHaveBeenCalled();
  expect(reactions).not.toHaveBeenCalled();
  expect(post).toMatchObject({
  canInteract: false,
  comments: [],
  viewerReaction: null,
  reactionCounts: Object.fromEntries(
    Reaction.REACTION_EMOJIS.map(emoji => [emoji, 0])
  ),
  commentCount: 0,
});
});

test("only queries permitted posts and normalizes returned comment avatars", async () => {
  const viewer = id();
  const own = { _id: id(), author: { _id: viewer } };
  const locked = { _id: id(), author: { _id: id() } };
  const query = { post: { $in: [String(own._id)] } };
  const comments = jest.spyOn(Comment, "find").mockReturnValue({
    sort: () => ({ populate: () => ({ lean: async () => [{ post: own._id, author: { _id: viewer }, content: "hello" }] }) }),
  });
  const reactions = jest.spyOn(Reaction, "find").mockReturnValue({
    select: () => ({ lean: async () => [{ post: own._id, user: viewer, emoji: "🔥" }] }),
  });
  const [first, second] = await withPostInteractions([own, locked], String(viewer));
  expect(comments).toHaveBeenCalledWith(query);
  expect(reactions).toHaveBeenCalledWith(query);
  expect(first).toMatchObject({ canInteract: true, commentCount: 1, viewerReaction: "🔥", reactionCounts: { "🔥": 1 } });
  expect(first.comments[0].author.avatarUrl).toBe(DEFAULT_AVATAR_URL);
  expect(second).toMatchObject({
  canInteract: false,
  comments: [],
  commentCount: 0,
  reactionCounts: Object.fromEntries(
    Reaction.REACTION_EMOJIS.map(emoji => [emoji, 0])
  ),
});
});

test("reaction schema enforces its enum and declares a unique pair index", () => {
  const invalid = new Reaction({ post: id(), user: id(), emoji: "bad" });
  expect(invalid.validateSync().errors.emoji).toBeDefined();
  for (const emoji of Reaction.REACTION_EMOJIS) {
    const valid = new Reaction({ post: id(), user: id(), emoji });
    expect(valid.validateSync()).toBeUndefined();
  }
  expect(Reaction.schema.indexes()).toContainEqual([
    { post: 1, user: 1 }, expect.objectContaining({ unique: true }),
  ]);
});
