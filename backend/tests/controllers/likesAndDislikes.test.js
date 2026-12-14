const request = require("supertest");
const mongoose = require("mongoose");
const app = require("../../app");
const Post = require("../../models/post");
const User = require("../../models/user");
const Like = require("../../models/likeButton");
const Dislike = require("../../models/dislikeButton");
const { generateToken } = require("../../lib/token");

describe("Post Likes and Dislikes Endpoints", () => {
  let token;
  let testUser;
  let testPost;

  beforeAll(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(
        process.env.MONGODB_URL || "mongodb://127.0.0.1:27017/acebook_test"
      );
    }

    await User.deleteMany({});
    await Post.deleteMany({});
    await Like.deleteMany({});
    await Dislike.deleteMany({});

    testUser = await User.create({
      username: "reactuser",
      email: "react@example.com",
      password: "Password123!",
      avatar: "🐱",
    });
    token = generateToken(testUser._id);
  });

  beforeEach(async () => {
    await Post.deleteMany({});
    await Like.deleteMany({});
    await Dislike.deleteMany({});

    testPost = await Post.create({
      content: "A post to react to",
      author: testUser._id,
    });
  });

  afterAll(async () => {
    await User.deleteMany({});
    await Post.deleteMany({});
    await Like.deleteMany({});
    await Dislike.deleteMany({});
    await mongoose.connection.close();
  });

  // Scenario 1: Liking a post
  test("POST /posts/:id/likes increments likeCount and returns likedByMe: true", async () => {
    const response = await request(app)
      .post(`/posts/${testPost._id}/likes`)
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(201);
    expect(response.body.likeCount).toBe(1);
    expect(response.body.likedByMe).toBe(true);
    expect(response.body.dislikedByMe).toBe(false);
  });

  // Duplicate prevention check
  test("POST /posts/:id/likes returns 409 if the user already liked the post", async () => {
    await request(app)
      .post(`/posts/${testPost._id}/likes`)
      .set("Authorization", `Bearer ${token}`);

    const duplicateResponse = await request(app)
      .post(`/posts/${testPost._id}/likes`)
      .set("Authorization", `Bearer ${token}`);

    expect(duplicateResponse.status).toBe(409);
  });

  // Scenario 2: Unliking a post
  test("DELETE /posts/:id/likes decrements likeCount and returns likedByMe: false", async () => {
    await request(app)
      .post(`/posts/${testPost._id}/likes`)
      .set("Authorization", `Bearer ${token}`);

    const response = await request(app)
      .delete(`/posts/${testPost._id}/likes`)
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.likeCount).toBe(0);
    expect(response.body.likedByMe).toBe(false);
  });

  // Disliking & switching between dislike and like
  test("POST /posts/:id/dislikes increments dislikeCount and clears any existing like", async () => {
    // First like the post
    await request(app)
      .post(`/posts/${testPost._id}/likes`)
      .set("Authorization", `Bearer ${token}`);

    // Now dislike the same post -> should swap likeCount to 0 and dislikeCount to 1
    const response = await request(app)
      .post(`/posts/${testPost._id}/dislikes`)
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(201);
    expect(response.body.likeCount).toBe(0);
    expect(response.body.dislikeCount).toBe(1);
    expect(response.body.likedByMe).toBe(false);
    expect(response.body.dislikedByMe).toBe(true);
  });

  // Scenario 4: Persistence across sessions (re-fetching feed with a new token)
  test("GET /posts persists likedByMe and counts across new sessions", async () => {
    await request(app)
      .post(`/posts/${testPost._id}/likes`)
      .set("Authorization", `Bearer ${token}`);

    // Simulate logging back in with a freshly generated token
    const freshSessionToken = generateToken(testUser._id);

    const feedResponse = await request(app)
      .get("/posts")
      .set("Authorization", `Bearer ${freshSessionToken}`);

    expect(feedResponse.status).toBe(200);
    const fetchedPost = feedResponse.body.posts.find(
      (p) => p._id === testPost._id.toString()
    );
    expect(fetchedPost.likeCount).toBe(1);
    expect(fetchedPost.dislikeCount).toBe(0);
    expect(feedResponse.body.posts[0].likedByMe).toBe(true);
    expect(feedResponse.body.posts[0].dislikedByMe).toBe(false);
  });

  // Auth guard check
  test("returns 401 when liking without a valid token", async () => {
    const response = await request(app).post(`/posts/${testPost._id}/likes`);
    expect(response.status).toBe(401);
  });
});
