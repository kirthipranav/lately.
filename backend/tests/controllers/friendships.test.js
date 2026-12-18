const request = require("supertest");
const JWT = require("jsonwebtoken");
const mongoose = require("mongoose");
const app = require("../../app");
const User = require("../../models/user");
const Friendship = require("../../models/friendship");
const { getAcceptedFriendIds, countAcceptedFriends, getFriendshipStatus } = require("../../lib/friendships");
require("../mongodb_helper");

// Minimal stored users isolate these tests from registration/avatar changes.
// No login or password validation is under test here.
async function fixture(username) {
  const _id = new mongoose.Types.ObjectId();
  await User.collection.insertOne({ _id, username, email: `${username}@example.com`, password: "private-test-value" });
  return _id;
}
function token(id) {
  return JWT.sign({ sub: id.toHexString() }, process.env.JWT_SECRET, { expiresIn: "5m" });
}
function profile(username, viewer) {
  return request(app).get(`/users/${username}`).set("Authorization", `Bearer ${token(viewer)}`);
}

describe("Mutual friendship lookups and profiles", () => {
  let a, b, c, d;
  beforeAll(async () => { await Friendship.init(); });
  beforeEach(async () => {
    await Friendship.deleteMany({});
    await User.deleteMany({});
    [a, b, c, d] = await Promise.all(["alice", "bob", "carol", "dan"].map(fixture));
  });
  afterEach(async () => { await Friendship.deleteMany({}); });

  test("no relationship gives none and zero friends", async () => {
    const response = await profile("bob", a);
    expect(response.statusCode).toBe(200);
    expect(response.body.user).toMatchObject({ friendCount: 0, friendshipStatus: "none" });
    for (const field of ["password", "email", "followerCount", "followingCount", "followedByMe"]) {
      expect(response.body.user).not.toHaveProperty(field);
    }
  });

  test("own profile reports self", async () => {
    const response = await profile("alice", a);
    expect(response.statusCode).toBe(200);
    expect(response.body.user.friendshipStatus).toBe("self");
  });

  test("pending request has different status in each direction and no friend count", async () => {
    await Friendship.create({ requester: a, recipient: b });
    expect((await profile("bob", a)).body.user).toMatchObject({ friendCount: 0, friendshipStatus: "pending_sent" });
    expect((await profile("alice", b)).body.user).toMatchObject({ friendCount: 0, friendshipStatus: "pending_received" });
    expect(await getAcceptedFriendIds(a)).toEqual([]);
    expect(await getAcceptedFriendIds(b)).toEqual([]);
  });

  test("accepted friendships are mutual and pending requests do not count", async () => {
    await Friendship.create({ requester: a, recipient: b, status: "accepted" });
    await Friendship.create({ requester: c, recipient: a, status: "accepted" });
    await Friendship.create({ requester: a, recipient: d });
    expect((await getAcceptedFriendIds(a)).map(String).sort()).toEqual([String(b), String(c)].sort());
    expect((await getAcceptedFriendIds(b)).map(String)).toEqual([String(a)]);
    expect(await countAcceptedFriends(a)).toBe(2);
    expect(await countAcceptedFriends(d)).toBe(0);
    expect(await getFriendshipStatus(a, b)).toBe("accepted");
    expect(await getFriendshipStatus(b, a)).toBe("accepted");
    expect((await profile("alice", b)).body.user).toMatchObject({ friendCount: 2, friendshipStatus: "accepted" });
    expect((await profile("bob", a)).body.user).toMatchObject({ friendCount: 1, friendshipStatus: "accepted" });
    expect((await profile("alice", d)).body.user.friendshipStatus).toBe("pending_received");
  });

  test("ignores obsolete counts on existing documents", async () => {
    await User.collection.updateOne({ _id: b }, { $set: { followerCount: 99, followingCount: 99 } });
    expect((await profile("bob", a)).body.user.friendCount).toBe(0);
  });

  test("unauthenticated profile access still fails", async () => {
    expect((await request(app).get("/users/bob")).statusCode).toBe(401);
  });

  test("old follow endpoints no longer create relationships", async () => {
    const url = `/users/${b}/follow`;
    expect((await request(app).post(url).set("Authorization", `Bearer ${token(a)}`)).statusCode).toBe(404);
    expect((await request(app).delete(url).set("Authorization", `Bearer ${token(a)}`)).statusCode).toBe(404);
    expect(await Friendship.countDocuments()).toBe(0);
  });
});
