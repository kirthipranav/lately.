const request = require("supertest");
const JWT = require("jsonwebtoken");

const app = require("../../app");
const User = require("../../models/user");
const Follow = require("../../models/follow");
require("../mongodb_helper");

const secret = process.env.JWT_SECRET;

// A token issued five minutes ago, so a refreshed token is clearly newer.
function createToken(userId) {
  return JWT.sign(
    {
      sub: userId,
      iat: Math.floor(Date.now() / 1000) - 5 * 60,
      exp: Math.floor(Date.now() / 1000) + 10 * 60,
    },
    secret
  );
}

describe("/users/:id/follow", () => {
  let alice;
  let bob;
  let carol;
  let aliceToken;

  beforeAll(async () => {
    // Wait for the unique index so duplicate follows are really rejected.
    await Follow.init();
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await Follow.deleteMany({});

    alice = await new User({
      email: "alice@email.com",
      password: "alice-password",
      username: "alice",
      avatar: "🦊",
    }).save();
    bob = await new User({
      email: "bob@email.com",
      password: "bob-password",
      username: "bob",
      avatar: "🐼",
    }).save();
    carol = await new User({
      email: "carol@email.com",
      password: "carol-password",
      username: "carol",
      avatar: "🦁",
    }).save();

    aliceToken = createToken(alice.id);
  });

  function follow(id, token = aliceToken) {
    return request(app)
      .post(`/users/${id}/follow`)
      .set("Authorization", `Bearer ${token}`);
  }

  function unfollow(id, token = aliceToken) {
    return request(app)
      .delete(`/users/${id}/follow`)
      .set("Authorization", `Bearer ${token}`);
  }

  async function countsOf(user) {
    const saved = await User.findById(user.id);
    return {
      followerCount: saved.followerCount,
      followingCount: saved.followingCount,
    };
  }

  // Sets up an existing follow directly, so the unfollow tests stand alone.
  async function createFollow(follower, followee) {
    await Follow.create({ followerId: follower._id, followeeId: followee._id });
    await User.updateOne({ _id: followee._id }, { $inc: { followerCount: 1 } });
    await User.updateOne({ _id: follower._id }, { $inc: { followingCount: 1 } });
  }

  describe("POST", () => {
    test("responds with 201, the new counts and followedByMe: true", async () => {
      const response = await follow(bob.id);

      expect(response.statusCode).toBe(201);
      expect(response.body.followerCount).toBe(1);
      expect(response.body.followingCount).toBe(0);
      expect(response.body.followedByMe).toBe(true);
    });

    test("creates a follow from the logged-in user to the target", async () => {
      await follow(bob.id);

      const follows = await Follow.find();
      expect(follows).toHaveLength(1);
      expect(follows[0].followerId.toString()).toEqual(alice.id);
      expect(follows[0].followeeId.toString()).toEqual(bob.id);
    });

    test("adds one to the target's followers and the follower's following", async () => {
      await follow(bob.id);

      expect(await countsOf(bob)).toEqual({ followerCount: 1, followingCount: 0 });
      expect(await countsOf(alice)).toEqual({ followerCount: 0, followingCount: 1 });
    });

    test("does not change anyone else's counts", async () => {
      const response = await follow(bob.id);

      expect(response.statusCode).toBe(201);
      expect(await countsOf(carol)).toEqual({ followerCount: 0, followingCount: 0 });
    });

    test("counts several followers of the same person", async () => {
      await follow(bob.id);
      await follow(bob.id, createToken(carol.id));

      expect((await countsOf(bob)).followerCount).toBe(2);
    });

    test("counts following several different people", async () => {
      await follow(bob.id);
      await follow(carol.id);

      expect((await countsOf(alice)).followingCount).toBe(2);
    });

    test("works for a user stored before follow counts existed", async () => {
      await User.collection.updateOne(
        { _id: bob._id },
        { $unset: { followerCount: "", followingCount: "" } }
      );

      const response = await follow(bob.id);

      expect(response.statusCode).toBe(201);
      expect(response.body.followerCount).toBe(1);
      expect((await countsOf(bob)).followerCount).toBe(1);
    });

    test("returns a refreshed token", async () => {
      const response = await follow(bob.id);

      const newTokenDecoded = JWT.decode(response.body.token, secret);
      const oldTokenDecoded = JWT.decode(aliceToken, secret);
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });

    test("responds with 409 if already following, and changes nothing", async () => {
      await follow(bob.id);

      const response = await follow(bob.id);

      expect(response.statusCode).toBe(409);
      expect(response.body.message).toEqual("Already following this user");
      expect(await Follow.countDocuments()).toBe(1);
      expect((await countsOf(bob)).followerCount).toBe(1);
      expect((await countsOf(alice)).followingCount).toBe(1);
    });

    test("responds with 400 when following yourself, and changes nothing", async () => {
      const response = await follow(alice.id);

      expect(response.statusCode).toBe(400);
      expect(response.body.message).toEqual("You cannot follow yourself");
      expect(await Follow.countDocuments()).toBe(0);
      expect(await countsOf(alice)).toEqual({ followerCount: 0, followingCount: 0 });
    });

    test("responds with 404 when the user does not exist, and changes nothing", async () => {
      const missingId = "64b7f0c2e1d3a4b5c6d7e8f9";

      const response = await follow(missingId);

      expect(response.statusCode).toBe(404);
      expect(response.body.message).toEqual("User not found");
      expect(await Follow.countDocuments()).toBe(0);
      expect((await countsOf(alice)).followingCount).toBe(0);
    });

    test("responds with 404 when the id is not a valid id", async () => {
      const response = await follow("not-an-id");

      expect(response.statusCode).toBe(404);
      expect(response.body.message).toEqual("User not found");
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app).post(`/users/${bob.id}/follow`);

      expect(response.statusCode).toBe(401);
      expect(await Follow.countDocuments()).toBe(0);
    });

    test("responds with 401 when the logged-in user no longer exists", async () => {
      await User.deleteOne({ _id: alice._id });

      const response = await follow(bob.id);

      expect(response.statusCode).toBe(401);
      expect(await Follow.countDocuments()).toBe(0);
      expect((await countsOf(bob)).followerCount).toBe(0);
    });
  });

  describe("DELETE", () => {
    test("responds with 200, the new counts and followedByMe: false", async () => {
      await createFollow(alice, bob);

      const response = await unfollow(bob.id);

      expect(response.statusCode).toBe(200);
      expect(response.body.followerCount).toBe(0);
      expect(response.body.followingCount).toBe(0);
      expect(response.body.followedByMe).toBe(false);
    });

    test("removes the follow", async () => {
      await createFollow(alice, bob);

      await unfollow(bob.id);

      expect(await Follow.countDocuments()).toBe(0);
    });

    test("takes one off the target's followers and the follower's following", async () => {
      await createFollow(alice, bob);

      await unfollow(bob.id);

      expect(await countsOf(bob)).toEqual({ followerCount: 0, followingCount: 0 });
      expect(await countsOf(alice)).toEqual({ followerCount: 0, followingCount: 0 });
    });

    test("only removes the logged-in user's follow", async () => {
      await createFollow(alice, bob);
      await createFollow(carol, bob);

      await unfollow(bob.id);

      expect((await countsOf(bob)).followerCount).toBe(1);
      const remaining = await Follow.find();
      expect(remaining).toHaveLength(1);
      expect(remaining[0].followerId.toString()).toEqual(carol.id);
    });

    test("responds with 404 when not following, and counts stay at zero", async () => {
      const response = await unfollow(bob.id);

      expect(response.statusCode).toBe(404);
      expect(response.body.message).toEqual("Not following this user");
      expect(await countsOf(bob)).toEqual({ followerCount: 0, followingCount: 0 });
      expect(await countsOf(alice)).toEqual({ followerCount: 0, followingCount: 0 });
    });

    test("unfollowing twice only changes the counts once", async () => {
      await createFollow(alice, bob);
      await createFollow(carol, bob);

      await unfollow(bob.id);
      const second = await unfollow(bob.id);

      expect(second.statusCode).toBe(404);
      expect((await countsOf(bob)).followerCount).toBe(1);
      expect((await countsOf(alice)).followingCount).toBe(0);
    });

    test("responds with 404 when the id is not a valid id", async () => {
      const response = await unfollow("not-an-id");

      expect(response.statusCode).toBe(404);
      expect(response.body.message).toEqual("User not found");
    });

    test("responds with 401 when there is no token", async () => {
      await createFollow(alice, bob);

      const response = await request(app).delete(`/users/${bob.id}/follow`);

      expect(response.statusCode).toBe(401);
      expect(await Follow.countDocuments()).toBe(1);
    });

    test("returns a refreshed token", async () => {
      await createFollow(alice, bob);

      const response = await unfollow(bob.id);

      const newTokenDecoded = JWT.decode(response.body.token, secret);
      const oldTokenDecoded = JWT.decode(aliceToken, secret);
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });

    test("can follow again after unfollowing", async () => {
      await follow(bob.id);
      await unfollow(bob.id);

      const response = await follow(bob.id);

      expect(response.statusCode).toBe(201);
      expect(response.body.followerCount).toBe(1);
      expect(await Follow.countDocuments()).toBe(1);
    });
  });
});