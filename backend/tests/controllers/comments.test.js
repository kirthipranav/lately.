const request = require("supertest");
const JWT = require("jsonwebtoken");

const app = require("../../app");
const Post = require("../../models/post");
const Comment = require("../../models/comment");
const User = require("../../models/user");

require("../mongodb_helper");

const secret = process.env.JWT_SECRET;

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

let user;
let post;
let token;


describe("/posts/:postId/comments", () => {
  beforeEach(async () => {
    user = await new User({
      email: "commenter@test.com",
      password: "12345678",
      username: "commenter",
      avatar: "🙂",
    }).save();
    token = createToken(user.id);
    post = await new Post({
      content: "A post to comment on",
      author: user._id,
    }).save();
  });

  afterEach(async () => {
    await Comment.deleteMany({});
    await Post.deleteMany({});
    await User.deleteMany({});
  });

  describe("POST, when valid", () => {
    test("responds with 201", async () => {
      const response = await request(app)
        .post(`/posts/${post._id}/comments`)
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Nice post" });

      expect(response.status).toEqual(201);
    });

    test("saves the comment", async () => {
      await request(app)
        .post(`/posts/${post._id}/comments`)
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Nice post" });

      const comments = await Comment.find();
      expect(comments.length).toEqual(1);
      expect(comments[0].content).toEqual("Nice post");
      expect(comments[0].post.toString()).toEqual(post._id.toString());
      expect(comments[0].author.toString()).toEqual(user._id.toString());
    });

    test("response includes the comment with its author populated", async () => {
      const response = await request(app)
        .post(`/posts/${post._id}/comments`)
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Nice post" });

      expect(response.body.comment.content).toEqual("Nice post");
      expect(response.body.comment.author.username).toEqual("commenter");
    });

    test("returns a refreshed token", async () => {
      const response = await request(app)
        .post(`/posts/${post._id}/comments`)
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Nice post" });

      const newToken = response.body.token;
      const newTokenDecoded = JWT.decode(newToken, process.env.JWT_SECRET);
      const oldTokenDecoded = JWT.decode(token, process.env.JWT_SECRET);
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });
  });

  describe("POST, when invalid", () => {
    test("responds with 400 when content is missing", async () => {
      const response = await request(app)
        .post(`/posts/${post._id}/comments`)
        .set("Authorization", `Bearer ${token}`)
        .send({});

      expect(response.status).toEqual(400);
    });

    test("responds with 400 when content exceeds 300 characters", async () => {
      const response = await request(app)
        .post(`/posts/${post._id}/comments`)
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "a".repeat(301) });

      expect(response.status).toEqual(400);
    });

    test("responds with 404 when the post does not exist", async () => {
      const fakeId = "507f1f77bcf86cd799439011";
      const response = await request(app)
        .post(`/posts/${fakeId}/comments`)
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Nice post" });

      expect(response.status).toEqual(404);
    });
  });

  describe("POST, when token is missing", () => {
    test("responds with 401", async () => {
      const response = await request(app)
        .post(`/posts/${post._id}/comments`)
        .send({ content: "Nice post" });

      expect(response.status).toEqual(401);
    });
  });

  describe("GET /posts includes comments", () => {
    test("populates each post's comments with their authors", async () => {
      await new Comment({
        content: "First comment",
        author: user._id,
        post: post._id,
      }).save();

      const response = await request(app)
        .get("/posts")
        .set("Authorization", `Bearer ${token}`);

      const [returnedPost] = response.body.posts;
      expect(returnedPost.comments).toHaveLength(1);
      expect(returnedPost.comments[0].content).toEqual("First comment");
      expect(returnedPost.comments[0].author.username).toEqual("commenter");
    });
  });
    describe("POST, author profile fields", () => {
    test("the comment's author includes display name and avatar URL", async () => {
      await User.updateOne(
        { _id: user._id },
        {
          displayName: "Commenter Name",
          avatarUrl: "https://example.com/avatars/commenter.png",
        }
      );

      const response = await request(app)
        .post(`/posts/${post._id}/comments`)
        .set("Authorization", `Bearer ${token}`)
        .send({ content: "Nice post" });

      expect(response.body.comment.author.displayName).toEqual(
        "Commenter Name"
      );
      expect(response.body.comment.author.avatarUrl).toEqual(
        "https://example.com/avatars/commenter.png"
      );
    });
  });
});
