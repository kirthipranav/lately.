const request = require("supertest");
const { attachPostImages, cleanupPostImages } = require("../fixtures/postImages");
const { openTestEvent } = require("../fixtures/dailyEvents");
const DailyEvent = require("../../models/dailyEvent");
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
      // Backdate this token of 5 minutes
      iat: Math.floor(Date.now() / 1000) - 5 * 60,
      // Set the JWT token to expire in 10 minutes
      exp: Math.floor(Date.now() / 1000) + 10 * 60,
    },
    secret,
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

  describe("Create a Poll when valid token is present", () => {
    test("creates a new post with a poll", async () => {
      const response = await attachPostImages(request(app)
        .post("/posts")
        .set("Authorization", `Bearer ${token}`)
        .field("content", "Very important question")
        .field("poll", JSON.stringify({
          question: "Do I have tapas?",
          options: [{ text: "Yes", votes: 0 }, { text: "No", votes: 0 }],
          voters: [],
        })));
      
      expect(response.status).toEqual(201)
      const posts = await Post.find();
      expect(posts.length).toEqual(1);
      expect(posts[0].content).toEqual("Very important question");
      expect(posts[0].poll.question).toEqual("Do I have tapas?");
    });
  });

  test("creates a new post without a poll", async () => {
    const response = await attachPostImages(request(app)
      .post("/posts")
      .set("Authorization", `Bearer ${token}`)
      .field("content", "I love tapas!"));
    
    expect(response.status).toEqual(201)
    const posts = await Post.find();
    expect(posts.length).toEqual(1);
    expect(posts[0].poll).toBeUndefined();
  });

  
});
