// Exercise the actual Express route and friendship/token helpers with mocked
// database queries. The users.test.js suite covers the real database.
const request = require("supertest");
const mongoose = require("mongoose");
const JWT = require("jsonwebtoken");
const app = require("../../app");
const User = require("../../models/user");
const Friendship = require("../../models/friendship");
const { DEFAULT_AVATAR_URL } = require("../../lib/defaultAvatar");
const { generateToken } = require("../../lib/token");

const viewer = new mongoose.Types.ObjectId();
const alice = new mongoose.Types.ObjectId();
const friendshipId = new mongoose.Types.ObjectId();
const auth = () => generateToken(String(viewer), 3);

const singleQuery = result => ({ select: () => ({ lean: async () => result }) });

beforeEach(() => {
  jest.spyOn(User, "findById").mockReturnValue(singleQuery({ tokenVersion: 3 }));
  jest.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

function mockSearch(results) {
  const lean = jest.fn().mockResolvedValue(results);
  const limit = jest.fn().mockReturnValue({ lean });
  const sort = jest.fn().mockReturnValue({ limit });
  const select = jest.fn().mockReturnValue({ sort });
  const find = jest.spyOn(User, "find").mockReturnValue({ select });
  return { find, select, sort, limit };
}

function search(username, token = auth()) {
  return request(app).get("/users/search").query({ username })
    .set("Authorization", `Bearer ${token}`);
}

test("uses a bounded prefix query, excludes the viewer, preserves token version and returns only public fields", async () => {
  const query = mockSearch([{
    _id: alice, username: "alice", displayName: "Alice",
    email: "private@example.test", password: "private", tokenVersion: 1,
  }]);
  const relationship = jest.spyOn(Friendship, "findOne").mockReturnValue(singleQuery({
    _id: friendshipId, requester: alice, status: "pending",
  }));
  const res = await search("ALI");
  expect(res.statusCode).toBe(200);
  expect(query.find).toHaveBeenCalledWith({
    username: { $regex: "^ALI", $options: "i" }, _id: { $ne: String(viewer) },
  });
  expect(query.select).toHaveBeenCalledWith("_id username displayName avatarUrl");
  expect(query.sort).toHaveBeenCalledWith({ username: 1, _id: 1 });
  expect(query.limit).toHaveBeenCalledWith(10);
  expect(relationship).toHaveBeenCalledWith({ pairKey: Friendship.pairKeyFor(viewer, alice) });
  expect(res.body.users).toEqual([{
    _id: String(alice), username: "alice", displayName: "Alice", avatarUrl: DEFAULT_AVATAR_URL,
    friendshipStatus: "pending_received", friendshipId: String(friendshipId),
  }]);
  expect(JWT.verify(res.body.token, process.env.JWT_SECRET)).toMatchObject({
    sub: String(viewer), ver: 3,
  });
});

test.each([
  [null, "none", null],
  [{ _id: friendshipId, requester: viewer, status: "pending" }, "pending_sent", String(friendshipId)],
  [{ _id: friendshipId, requester: viewer, status: "accepted" }, "accepted", String(friendshipId)],
])("returns correct friendship status (%s)", async (relationship, status, id) => {
  mockSearch([{ _id: alice, username: "alice", avatarUrl: "/uploads/alice.png" }]);
  jest.spyOn(Friendship, "findOne").mockReturnValue(singleQuery(relationship));
  const res = await search("ali");
  expect(res.statusCode).toBe(200);
  expect(res.body.users[0]).toMatchObject({
    friendshipStatus: status, friendshipId: id, avatarUrl: "/uploads/alice.png",
  });
});

test("returns an empty array without friendship lookups if no users match", async () => {
  mockSearch([]);
  const relationship = jest.spyOn(Friendship, "findOne");
  const res = await search("alice");
  expect(res.statusCode).toBe(200);
  expect(res.body.users).toEqual([]);
  expect(relationship).not.toHaveBeenCalled();
});

test.each(["", "a.*", "x".repeat(31), "ali\n", " ", "a b"])(
  "rejects invalid search input %j before searching", async username => {
    const find = jest.spyOn(User, "find");
    expect((await search(username)).statusCode).toBe(400);
    expect(find).not.toHaveBeenCalled();
  }
);

test.each(["", "?username[$ne]=x", "?username=ali&username=bob"])(
  "rejects missing or non-string input %s", async query => {
    const find = jest.spyOn(User, "find");
    const res = await request(app).get("/users/search" + query)
      .set("Authorization", `Bearer ${auth()}`);
    expect(res.statusCode).toBe(400);
    expect(find).not.toHaveBeenCalled();
  }
);

test("rejects unauthenticated and revoked requests before searching", async () => {
  const find = jest.spyOn(User, "find");
  expect((await request(app).get("/users/search?username=ali")).statusCode).toBe(401);
  expect((await search("ali", generateToken(String(viewer), 2))).statusCode).toBe(401);
  expect(find).not.toHaveBeenCalled();
});
