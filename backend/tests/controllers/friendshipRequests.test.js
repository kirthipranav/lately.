const request = require("supertest");
const mongoose = require("mongoose");
const JWT = require("jsonwebtoken");
const app = require("../../app");
const User = require("../../models/user");
const Friendship = require("../../models/friendship");
const { getAcceptedFriendIds, countAcceptedFriends, getFriendshipStatus } = require("../../lib/friendships");
require("../mongodb_helper");

// Insert minimal fixtures, like card 10, to isolate relationship tests from
// registration and password hashing. The private fields must never be returned.
async function fixture(username, extra = {}) {
  const _id = new mongoose.Types.ObjectId();
  await User.collection.insertOne({ _id, username, email: `${username}@example.com`, password: "private-test-value", ...extra });
  return _id;
}
const root = "/friendships";
const requests = `${root}/requests`;
function api(method, url, actor) {
  const req = request(app)[method](url);
  return actor ? req.set("Authorization", `Bearer ${JWT.sign({ sub: String(actor) }, process.env.JWT_SECRET, { expiresIn: "5m" })}`) : req;
}
const send = (from, to) => api("post", requests, from).send({ recipientId: String(to) });
const accept = (actor, id) => api("patch", `${requests}/${id}/accept`, actor);
const reject = (actor, id) => api("delete", `${requests}/${id}/reject`, actor);
const cancel = (actor, id) => api("delete", `${requests}/${id}/cancel`, actor);
const remove = (actor, id) => api("delete", `${root}/${id}`, actor);
const list = (actor) => api("get", root, actor);
const pending = (actor) => api("get", requests, actor);

function assertPublicUser(user) {
  expect(user).toHaveProperty("avatarUrl");
  for (const key of ["email", "password", "avatar", "pairKey"]) expect(user).not.toHaveProperty(key);
}

describe("Friend requests and friends list (cards 11 and 12)", () => {
  let a, b, c, d;
  beforeAll(async () => { await Friendship.init(); });
  beforeEach(async () => {
    await Friendship.deleteMany({});
    await User.deleteMany({});
    [a, b, c, d] = await Promise.all([
      fixture("alice"), fixture("bob", { avatarUrl: "/uploads/bob.png" }), fixture("carol"), fixture("dan"),
    ]);
  });
  afterEach(async () => { await Friendship.deleteMany({}); await User.deleteMany({}); });

  test("all routes require authentication; stale user tokens are rejected", async () => {
    const id = new mongoose.Types.ObjectId();
    for (const [method, path] of [
      ["get", root], ["get", requests], ["post", requests],
      ["patch", `${requests}/${id}/accept`], ["delete", `${requests}/${id}/reject`],
      ["delete", `${requests}/${id}/cancel`], ["delete", `${root}/${id}`],
    ]) expect((await api(method, path)).statusCode).toBe(401);
    expect((await list(id)).statusCode).toBe(401);
  });

  test("rejects missing, malformed, object, self and nonexistent recipient IDs", async () => {
    for (const body of [{}, { recipientId: "invalid" }, { recipientId: { $ne: null } }, { recipientId: [String(b)] }]) {
      expect((await api("post", requests, a).send(body)).statusCode).toBe(400);
    }
    expect((await send(a, a)).statusCode).toBe(400);
    expect((await send(a, new mongoose.Types.ObjectId())).statusCode).toBe(404);
    expect(await Friendship.countDocuments()).toBe(0);
  });

  test("send creates pending request and shows the correct other user on each list", async () => {
    const response = await api("post", requests, a).send({ recipientId: String(b), requester: String(c), status: "accepted", pairKey: "bad" });
    expect(response.statusCode).toBe(201);
    const id = response.body.friendship.friendshipId;
    expect(response.body.friendship).toMatchObject({ friendshipStatus: "pending_sent", user: { _id: String(b), avatarUrl: "/uploads/bob.png" } });
    expect(JWT.verify(response.body.token, process.env.JWT_SECRET).sub).toBe(String(a));
    assertPublicUser(response.body.friendship.user);
    const from = await pending(a);
    const to = await pending(b);
    expect(from.body.incoming).toEqual([]);
    expect(from.body.outgoing).toHaveLength(1);
    expect(from.body.outgoing[0]).toMatchObject({ friendshipId: id, friendshipStatus: "pending_sent", user: { _id: String(b) } });
    expect(to.body.outgoing).toEqual([]);
    expect(to.body.incoming[0]).toMatchObject({ friendshipId: id, friendshipStatus: "pending_received", user: { _id: String(a), avatarUrl: "/assets/default-avatar.png" } });
    assertPublicUser(to.body.incoming[0].user);
    expect((await pending(c)).body).toMatchObject({ incoming: [], outgoing: [] });
    expect((await list(a)).body).toMatchObject({ friends: [], friendCount: 0 });
    expect(await getFriendshipStatus(a, b)).toBe("pending_sent");
  });

  test("same-direction and reverse duplicates return 409, even after acceptance", async () => {
    const first = await send(a, b);
    expect(first.statusCode).toBe(201);
    expect((await send(a, b)).statusCode).toBe(409);
    expect((await send(b, a)).statusCode).toBe(409);
    expect((await accept(b, first.body.friendship.friendshipId)).statusCode).toBe(200);
    expect((await send(a, b)).statusCode).toBe(409);
    expect(await Friendship.countDocuments()).toBe(1);
  });

  test("simultaneous reversed requests create exactly one record", async () => {
    const responses = await Promise.all([send(a, b), send(b, a)]);
    expect(responses.map((response) => response.statusCode).sort()).toEqual([201, 409]);
    expect(await Friendship.countDocuments()).toBe(1);
  });

  test("only recipient can accept; accepted friends are mutual and pending disappears", async () => {
    const id = (await send(a, b)).body.friendship.friendshipId;
    expect((await accept(a, id)).statusCode).toBe(404);
    expect((await accept(c, id)).statusCode).toBe(404);
    expect((await accept(b, id)).body.friendshipStatus).toBe("accepted");
    expect((await accept(b, id)).statusCode).toBe(404);
    expect((await pending(a)).body.outgoing).toEqual([]);
    expect((await pending(b)).body.incoming).toEqual([]);
    expect((await list(a)).body).toMatchObject({ friends: [{ friendshipId: id, friendshipStatus: "accepted", user: { _id: String(b) } }], friendCount: 1 });
    expect((await list(b)).body).toMatchObject({ friends: [{ friendshipId: id, friendshipStatus: "accepted", user: { _id: String(a) } }], friendCount: 1 });
    expect(await countAcceptedFriends(a)).toBe(1);
  });

  test("accept and cancel racing cannot both succeed", async () => {
    const id = (await send(a, b)).body.friendship.friendshipId;
    const results = await Promise.all([accept(b, id), cancel(a, id)]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 404]);
    const stored = await Friendship.findById(id);
    if (results[0].statusCode === 200) expect(stored.status).toBe("accepted");
    else expect(stored).toBeNull();
  });

  test("only recipient can reject, only sender can cancel, either can request again", async () => {
    let id = (await send(a, b)).body.friendship.friendshipId;
    expect((await reject(a, id)).statusCode).toBe(404);
    expect((await reject(c, id)).statusCode).toBe(404);
    expect((await cancel(b, id)).statusCode).toBe(404);
    expect((await cancel(c, id)).statusCode).toBe(404);
    expect((await reject(b, id)).body.friendshipStatus).toBe("none");
    expect(await getFriendshipStatus(a, b)).toBe("none");
    id = (await send(b, a)).body.friendship.friendshipId;
    expect((await cancel(b, id)).body.friendshipStatus).toBe("none");
    expect(await Friendship.countDocuments()).toBe(0);
    expect((await send(a, b)).statusCode).toBe(201);
  });

  test("friends list includes both directions, excludes pending and private fields", async () => {
    await Friendship.create({ requester: a, recipient: b, status: "accepted" });
    await Friendship.create({ requester: c, recipient: a, status: "accepted" });
    await Friendship.create({ requester: a, recipient: d });
    const response = await list(a);
    expect(response.statusCode).toBe(200);
    expect(response.body.friendCount).toBe(2);
    expect(response.body.friends.map((friend) => friend.user._id).sort()).toEqual([String(b), String(c)].sort());
    response.body.friends.forEach((friend) => assertPublicUser(friend.user));
    expect((await list(d)).body).toMatchObject({ friends: [], friendCount: 0 });
  });

  test.each(["sender", "recipient"])("%s may remove an accepted friend; helper access is revoked", async (role) => {
    const id = (await send(a, b)).body.friendship.friendshipId;
    expect((await remove(a, id)).statusCode).toBe(404); // pending is not an accepted friend
    expect((await accept(b, id)).statusCode).toBe(200);
    expect((await reject(b, id)).statusCode).toBe(404);
    expect((await cancel(a, id)).statusCode).toBe(404);
    expect((await remove(c, id)).statusCode).toBe(404);
    expect((await remove(role === "sender" ? a : b, id)).body.friendshipStatus).toBe("none");
    expect((await remove(a, id)).statusCode).toBe(404);
    expect(await getAcceptedFriendIds(a)).toEqual([]);
    expect(await getAcceptedFriendIds(b)).toEqual([]);
    expect(await getFriendshipStatus(a, b)).toBe("none");
    expect((await list(a)).body.friendCount).toBe(0);
    expect((await list(b)).body.friendCount).toBe(0);
    expect((await send(a, b)).statusCode).toBe(201);
  });

  test("malformed relationship IDs return 400 and unknown IDs return 404", async () => {
    const missing = new mongoose.Types.ObjectId();
    for (const action of [accept, reject, cancel, remove]) {
      expect((await action(a, "bad-id")).statusCode).toBe(400);
      expect((await action(a, missing)).statusCode).toBe(404);
    }
  });
});
