const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../../app");
const User = require("../../models/user");
const Friendship = require("../../models/friendship");
const { generateToken } = require("../../lib/token");
const { getFriendshipStatus } = require("../../lib/friendships");
require("../mongodb_helper");

describe("Friendship IDs on user profiles", () => {
  let sender, recipient, unrelated;
  let ids = [];

  async function fixture() {
    const _id = new mongoose.Types.ObjectId();
    ids.push(_id);
    const username = `user_${_id.toHexString()}`;
    const user = { _id, username, email: `${username}@example.com`, password: "test-only", tokenVersion: 0 };
    await User.collection.insertOne(user);
    return user;
  }

  function api(method, url, actor) {
    return request(app)[method](url)
      .set("Authorization", `Bearer ${generateToken(String(actor._id), actor.tokenVersion)}`);
  }

  const profile = (viewer, other) => api("get", `/users/${other.username}`, viewer);

  beforeAll(async () => { await Friendship.init(); });
  beforeEach(async () => {
    ids = [];
    [sender, recipient, unrelated] = await Promise.all([fixture(), fixture(), fixture()]);
  });

  afterEach(async () => {
    await Friendship.deleteMany({ requester: { $in: ids }, recipient: { $in: ids } });
    await User.deleteMany({ _id: { $in: ids } });
  });

  test("returns the ID from send and profile so the recipient can accept directly", async () => {
    const sent = await api("post", "/friendships/requests", sender)
      .send({ recipientId: String(recipient._id) });
    expect(sent.statusCode).toBe(201);
    const friendshipId = sent.body.friendship.friendshipId;
    expect(friendshipId).toMatch(/^[a-f0-9]{24}$/);

    const received = await profile(recipient, sender);
    expect(received.statusCode).toBe(200);
    expect(received.body.user).toMatchObject({ friendshipId, friendshipStatus: "pending_received" });
    expect((await profile(sender, recipient)).body.user)
      .toMatchObject({ friendshipId, friendshipStatus: "pending_sent" });
    expect(await getFriendshipStatus(recipient._id, sender._id)).toBe("pending_received");

    const acceptUrl = `/friendships/requests/${received.body.user.friendshipId}/accept`;
    expect((await api("patch", acceptUrl, sender)).statusCode).toBe(404);
    expect((await api("patch", acceptUrl, unrelated)).statusCode).toBe(404);
    expect((await api("patch", acceptUrl, recipient)).statusCode).toBe(200);
    expect((await profile(recipient, sender)).body.user)
      .toMatchObject({ friendshipId, friendshipStatus: "accepted" });
  });

  test("returns null for the user's own profile and unrelated users", async () => {
    expect((await profile(sender, sender)).body.user)
      .toMatchObject({ friendshipId: null, friendshipStatus: "self" });
    expect((await profile(unrelated, recipient)).body.user)
      .toMatchObject({ friendshipId: null, friendshipStatus: "none" });
  });
});
