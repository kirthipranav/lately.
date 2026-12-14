const request = require("supertest");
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
      avatar: "🙂",
    });
    await user.save();
    await Post.deleteMany({});
    token = createToken(user.id);
  });

  afterEach(async () => {
    await User.deleteMany({});
    await Post.deleteMany({});
  });

  describe("POST, when a valid token is present", () => {
    test("responds with a 201", async () => {
      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Hello World!" });
      expect(response.status).toEqual(201);
    });

    test("creates a new post", async () => {
      await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Hello World!!" });

      const posts = await Post.find();
      expect(posts.length).toEqual(1);
      expect(posts[0].content).toEqual("Hello World!!");
    });

    test("returns a new token", async () => {
      const testApp = request(app);
      const response = await testApp
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "hello world" });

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
        avatar: "🙂",
      }).save();
      const bobToken = createToken(bob.id);

      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${bobToken}`)
        .send({ content: "Hello from Bob" });

      expect(response.body.author.username).toEqual("bob");
    });

    test("returns a createdAt timestamp", async () => {
      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Hello World!" });

      expect(response.body.createdAt).toBeDefined();
      expect(new Date(response.body.createdAt).toString()).not.toEqual(
        "Invalid Date"
      );
    });

    test("creates a reshared post with a quote and returns the author, quote and original post", async () => {
      const originalPost = await new Post({
        content: "OG Post",
        author: user.id
      }).save();

      const bob = await new User({ //the user who is resharing
        email: "bob@email.com",
        password: "12345678",
        username: "bob",
        avatar: "🙂",
      }).save();
      const bobToken = createToken(bob.id);

      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${bobToken}`)
        .send({ content: "Quote from Bob", resharedPostId: originalPost._id});

      expect(response.status).toEqual(201)
      expect(response.body.author.username).toEqual("bob");
      expect(response.body.content).toEqual("Quote from Bob");
      expect(response.body.resharedPostId).toEqual(originalPost._id.toString());
      expect(response.body.resharedPost.content).toEqual("OG Post");
      expect(response.body.resharedPost.author.username).toEqual("seeduser");
    });

    test("creates a reshared post without a quote", async () => {
      const originalPost = await new Post({
        content: "OG Post",
        author: user.id,
      }).save();

      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: undefined, resharedPostId: originalPost._id});

      
      expect(response.status).toEqual(201);
      expect(response.body.content).toBeUndefined();
      expect(response.body.resharedPostId).toEqual(originalPost._id.toString());
    });

    test("reshare of a reshare points to the original post rather than the first reshare", async () => {
      const rootPost = await new Post({
        content: "root post",
        author: user._id
      }).save();

      const firstResharedPost = await new Post({
        content: "first reshare!",
        author: user._id,
        resharedPostId: rootPost._id
      }).save();

      const response = await request(app) //resharing the first reshare
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({resharedPostId: firstResharedPost._id});
      
      expect(response.body.resharedPostId).toEqual(rootPost._id.toString());
    });
  });

  describe("POST, when content is invalid", () => {
    test("responds with 400 when content is missing", async () => {
      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(response.status).toEqual(400);
    });

    test("responds with 400 when content is an empty string", async () => {
      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "" });

      expect(response.status).toEqual(400);
    });

    test("responds with 400 when content exceeds 300 characters", async () => {
      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "a".repeat(301) });

      expect(response.status).toEqual(400);
    });

    test("does not create a post when content is invalid", async () => {
      await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "" });

      const posts = await Post.find();
      expect(posts.length).toEqual(0);
    });

    test("accepts content of exactly 300 characters", async () => {
      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "a".repeat(300) });

      expect(response.status).toEqual(201);
    });

    test("responds with a 404 when trying to create a reshare of a post that does not exist", async () => {
      const fakePostId = "507f1f77bcf86cd799439011";

      const response = await request(app)
        .post("/posts")
        .set("Authorization",`Bearer ${token}`)
        .send({resharedPostId: fakePostId})

      expect(response.status).toEqual(404);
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
        avatar: "🙂",
      }).save();
      const aliceToken = createToken(alice.id);

      await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${aliceToken}`)
        .send({ content: "Hello from Alice" });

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

    test("returns null for resharedPost and the original resharedPostId when the original post is deleted", async () => {
      const originalPost = await new Post({
        content: "OG Post",
        author: user._id
      }).save();

      const resharedPost = await new Post({
        content: "Reshared the OG post",
        author: user._id,
        resharedPostId: originalPost._id
      }).save();

      await Post.findByIdAndDelete(originalPost._id);

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      const [post] = response.body.posts;
      expect(post.resharedPostId).toEqual(originalPost._id.toString());
      expect(post.resharedPost).toBeNull();
    });
    
    test("Parse any tags in the post", async() => {

      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "I like #javascript #React"})
      
      expect(response.status).toBe(201)

      const savedPost = await Post.findOne({ content: "I like #javascript #React"})

      expect(savedPost.tags).toEqual(['javascript', 'React'])
    })

    test("find posts by tag", async() => {

      const contents = [
        "I like #javascript #React",
        "I like #javascript",
        "I like javascript",
      ];
      
      for(const content of contents){
        await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .send({ content });
      }

      const response = await request(app)
      .get("/posts?tag=javascript")
      .set("Authorization", `Bearer ${token}`)
    
      expect(response.body.posts).toHaveLength(2)
      expect(response.status).toBe(200)
      expect(response.body.posts[0].content).toBe("I like #javascript")
    })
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
        avatar: "🦁",
        displayName: "Carol Jones",
        avatarUrl: "https://example.com/avatars/carol.png",
      }).save();
    });

    afterEach(async () => {
      await Comment.deleteMany({});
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

      const response = await request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${carolToken}`)
        .send({ content: "Hello from Carol" });

      expect(response.body.author.displayName).toEqual("Carol Jones");
      expect(response.body.author.avatarUrl).toEqual(
        "https://example.com/avatars/carol.png"
      );
    });
  });
});
