const { DEFAULT_AVATAR_URL } = require("../../lib/defaultAvatar");
const request = require("supertest");
const { attachPostImages, cleanupPostImages } = require("../fixtures/postImages");
const { openTestEvent } = require("../fixtures/dailyEvents");
const DailyEvent = require("../../models/dailyEvent");
const JWT = require("jsonwebtoken");

const Comment = require("../../models/comment");
const app = require("../../app");
const Post = require("../../models/post");
const User = require("../../models/user");

require("../mongodb_helper");

const secret = process.env.JWT_SECRET;

function createToken(userId) {
  return JWT.sign(
    {
      sub: userId,
      // Backdate this token of 5 minutes
      iat: Math.floor(Date.now() / 1000) - 5 * 60,
      // Set the JWT token to expire in 10 minutes
      exp: Math.floor(Date.now() / 1000) + 10 * 60,
    },
    secret
  );
}

let token;
let user;
describe("/posts", () => {
  beforeEach(async () => {
    user = new User({
      email: "post-test@test.com",
      password: "12345678",
      username: "seeduser",
    });
    await user.save();
    await Post.deleteMany({});
    await openTestEvent();
    token = createToken(user.id);
  });

  afterEach(async () => {
    await cleanupPostImages();
    await User.deleteMany({});
    await Post.deleteMany({});
    await DailyEvent.deleteMany({});
  });

  describe("POST, when a valid token is present", () => {
    test("responds with a 201", async () => {
      const response = await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", "Hello World!"));
      expect(response.status).toEqual(201);
    });

    test("creates a new post", async () => {
      await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", "Hello World!!"));

      const posts = await Post.find();
      expect(posts.length).toEqual(1);
      expect(posts[0].content).toEqual("Hello World!!");
    });

    test("returns a new token", async () => {
      const testApp = request(app);
      const response = await attachPostImages(testApp
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", "hello world"));

      const newToken = response.body.token;
      const newTokenDecoded = JWT.decode(newToken, process.env.JWT_SECRET);
      const oldTokenDecoded = JWT.decode(token, process.env.JWT_SECRET);

      // iat stands for issued at
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });

    test("response includes the author's username", async () => {
      const bob = await new User({
        email: "bob@email.com",
        password: "12345678",
        username: "bob",
      }).save();
      const bobToken = createToken(bob.id);

      const response = await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${bobToken}`)
        .field("content", "Hello from Bob"));

      expect(response.body.author.username).toEqual("bob");
    });

    test("returns a createdAt timestamp", async () => {
      const response = await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", "Hello World!"));

      expect(response.body.createdAt).toBeDefined();
      expect(new Date(response.body.createdAt).toString()).not.toEqual(
        "Invalid Date"
      );
    });
  });

  describe("POST, when content is invalid", () => {
    test("responds with 400 when both images are missing", async () => {
      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(response.status).toEqual(400);
    });

    test("accepts an empty optional caption", async () => {
      const response = await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", ""));

      expect(response.status).toEqual(201);
    });

    test("responds with 400 when content exceeds 300 characters", async () => {
      const response = await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", "a".repeat(301)));

      expect(response.status).toEqual(400);
    });

    test("does not create a post when content is invalid", async () => {
      await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", "a".repeat(301)));

      const posts = await Post.find();
      expect(posts.length).toEqual(0);
    });

    test("accepts content of exactly 300 characters", async () => {
      const response = await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", "a".repeat(300)));

      expect(response.status).toEqual(201);
    });

    
  });

  describe("POST, when token is missing", () => {
    test("responds with a 401", async () => {
      const response = await request(app)
        .post("/posts")
        .send({ content: "hello again world" });

      expect(response.status).toEqual(401);
    });

    test("a post is not created", async () => {
      const response = await request(app)
        .post("/posts")
        .send({ content: "hello again world" });

      const posts = await Post.find();
      expect(posts.length).toEqual(0);
    });

    test("a token is not returned", async () => {
      const response = await request(app)
        .post("/posts")
        .send({ content: "hello again world" });

      expect(response.body.token).toEqual(undefined);
    });
  });

  describe("GET, when token is present", () => {
    test("the response code is 200", async () => {
      const post1 = new Post({ content: "I love all my children equally", author: user._id });
      const post2 = new Post({ content: "I've never cared for GOB", author: user._id });
      await post1.save();
      await post2.save();

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      expect(response.status).toEqual(200);
    });

    test("returns every post in the collection", async () => {
      const post1 = new Post({
        content: "howdy!",
        author: user._id,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      });
      const post2 = new Post({
        content: "hola!",
        author: user._id,
        createdAt: new Date("2026-02-01T00:00:00Z"),
      });
      await post1.save();
      await post2.save();

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      const posts = response.body.posts;
      const firstPost = posts[0];
      const secondPost = posts[1];

      expect(firstPost.content).toEqual("hola!");
      expect(secondPost.content).toEqual("howdy!");
    });

    test("returns a new token", async () => {
      const post1 = new Post({ content: "First Post!", author: user._id });
      const post2 = new Post({ content: "Second Post!", author: user._id });
      await post1.save();
      await post2.save();

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      const newToken = response.body.token;
      const newTokenDecoded = JWT.decode(newToken, process.env.JWT_SECRET);
      const oldTokenDecoded = JWT.decode(token, process.env.JWT_SECRET);

      // iat stands for issued at
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });

    test("includes the author's username on each post", async () => {
      const alice = await new User({
        email: "alice@email.com",
        password: "12345678",
        username: "alice",
      }).save();
      const aliceToken = createToken(alice.id);

      await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${aliceToken}`)
        .field("content", "Hello from Alice"));

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${aliceToken}`);

      const [post] = response.body.posts;
      expect(post.author.username).toEqual("alice");
    });

    test("returns posts ordered by createdAt descending (newest first)", async () => {
      const older = new Post({
        content: "older",
        author: user._id,
        createdAt: new Date("2026-01-01T00:00:00Z"),
      });
      const newer = new Post({
        content: "newer",
        author: user._id,
        createdAt: new Date("2026-06-01T00:00:00Z"),
      });
      // Save in oldest-first order so insertion order differs from desired order.
      await older.save();
      await newer.save();

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      const contents = response.body.posts.map((p) => p.content);
      expect(contents).toEqual(["newer", "older"]);
    });

    
  });

  describe("GET, when token is missing", () => {
    test("the response code is 401", async () => {
      const post1 = new Post({ content: "howdy!", author: user._id });
      const post2 = new Post({ content: "hola!", author: user._id });
      await post1.save();
      await post2.save();

      const response = await request(app).get("/posts");

      expect(response.status).toEqual(401);
    });

    test("returns no posts", async () => {
      const post1 = new Post({ content: "howdy!", author: user._id });
      const post2 = new Post({ content: "hola!", author: user._id });
      await post1.save();
      await post2.save();

      const response = await request(app).get("/posts");

      expect(response.body.posts).toEqual(undefined);
    });

    test("does not return a new token", async () => {
      const post1 = new Post({ content: "howdy!", author: user._id });
      const post2 = new Post({ content: "hola!", author: user._id });
      await post1.save();
      await post2.save();

      const response = await request(app).get("/posts");

      expect(response.body.token).toEqual(undefined);
    });
  });
    describe("author profile fields", () => {
    let author;

    beforeEach(async () => {
      author = await new User({
        email: "carol@test.com",
        password: "carol-secret-password",
        username: "carol",
        displayName: "Carol Jones",
        avatarUrl: "https://example.com/avatars/carol.png",
      }).save();
    });

    afterEach(async () => {
      await Comment.deleteMany({});
    });

    test("GET includes a placeholder for legacy post and comment authors", async () => {
      await User.collection.updateOne({ _id: author._id }, { $unset: { avatarUrl: "" } });
      const post = await Post.create({ content: "Hello", author: author._id });
      await Comment.create({ content: "Nice", author: author._id, post: post._id });
      const response = await request(app).get("/posts").set("Authorization", `Bearer ${createToken(author.id)}`);
      expect(response.statusCode).toBe(200);
      const result = response.body.posts.find(item => item._id === post.id);
      expect(result.author.avatarUrl).toBe(DEFAULT_AVATAR_URL);
      expect(result.comments[0].author.avatarUrl).toBe(DEFAULT_AVATAR_URL);
      expect(result.author).not.toHaveProperty("avatar");
    });

    test("GET includes the author's display name and avatar URL", async () => {
      await new Post({ content: "Hello", author: author._id }).save();

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      const post = response.body.posts[0];
      expect(post.author.displayName).toEqual("Carol Jones");
      expect(post.author.avatarUrl).toEqual(
        "https://example.com/avatars/carol.png"
      );
    });

    test("GET includes display name and avatar URL for comment authors", async () => {
      const post = await new Post({
        content: "Hello",
        author: user._id,
      }).save();
      await new Comment({
        content: "Nice",
        author: author._id,
        post: post._id,
      }).save();

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      const comment = response.body.posts[0].comments[0];
      expect(comment.author.displayName).toEqual("Carol Jones");
      expect(comment.author.avatarUrl).toEqual(
        "https://example.com/avatars/carol.png"
      );
    });

    test("GET does not expose the author's email or password", async () => {
      await new Post({ content: "Hello", author: author._id }).save();

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      const bodyText = JSON.stringify(response.body);
      expect(bodyText).not.toContain("carol@test.com");
      expect(bodyText).not.toContain("carol-secret-password");
    });

    test("POST response includes the author's display name and avatar URL", async () => {
      const carolToken = createToken(author.id);

      const response = await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${carolToken}`)
        .field("content", "Hello from Carol"));

      expect(response.body.author.displayName).toEqual("Carol Jones");
      expect(response.body.author.avatarUrl).toEqual(
        "https://example.com/avatars/carol.png"
      );
    });
  });
});
