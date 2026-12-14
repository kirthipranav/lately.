const request = require("supertest");
const JWT = require("jsonwebtoken");

const app = require("../../app");
const Post = require("../../models/post");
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
    secret,
  );
}

let user;
let post;
let token;

const samplePoll = (overrides = {}) => ({
  question: "I have a question",
  options: [
    { text: "Yes", votes: 0 },
    { text: "No", votes: 0 },
  ],
  voters: [],
  closesAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
  ...overrides,
});

describe("/posts/:postId/votes", () => {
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
      poll: samplePoll(),
      author: user._id,
    }).save();
  });
  afterEach(async () => {
    await Post.deleteMany({});
    await User.deleteMany({});
  });
  describe("POST, when valid", () => {
    test("respond with 201", async () => {
      const response = await request(app)
      .post(`/posts/${post._id}/vote`)
      .set("Authorization", `Bearer ${token}`)
      .send({ option: 1});
    expect(response.status).toEqual(201);
    })
    test("respone with 400 due to sending an invalid option", async () => {
      const response = await request(app)
      .post(`/posts/${post._id}/vote`)
      .set("Authorization", `Bearer ${token}`)
      .send({ option: 5});
    expect(response.status).toEqual(400);
    })

    test("respone with 400 due to voting on the same option twice", async () => {
      const responseOne = await request(app)
      .post(`/posts/${post._id}/vote`)
      .set("Authorization", `Bearer ${token}`)
      .send({ option: 1});
    expect(responseOne.status).toEqual(201);

    const responseTwo = await request(app)
      .post(`/posts/${post._id}/vote`)
      .set("Authorization", `Bearer ${token}`)
      .send({ option: 1});
    expect(responseTwo.status).toEqual(400);
    })
    
    test("respone with 400 due to voting on two different options", async () => {
      const responseOne = await request(app)
      .post(`/posts/${post._id}/vote`)
      .set("Authorization", `Bearer ${token}`)
      .send({ option: 1});
    expect(responseOne.status).toEqual(201);

    const responseTwo = await request(app)
      .post(`/posts/${post._id}/vote`)
      .set("Authorization", `Bearer ${token}`)
      .send({ option: 2});
    expect(responseTwo.status).toEqual(400);
    })
  })
  test("responds with 400 due to the poll being closed", async () => {
    const closedPost = await new Post({
  content: "A post with a closed poll",
  poll: samplePoll({ closesAt: new Date(Date.now() - 2 * 60 * 1000) }),
  author: user._id,
}).save();
    const responseOne = await request(app)
    .post(`/posts/${closedPost._id}/vote`)
      .set("Authorization", `Bearer ${token}`)
      .send({ option: 1});
    expect(responseOne.status).toEqual(400)

  })
});