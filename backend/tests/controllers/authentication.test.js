const { DEFAULT_AVATAR_URL } = require("../../lib/defaultAvatar");
const app = require("../../app");
const supertest = require("supertest");
require("../mongodb_helper");
const User = require("../../models/user");

describe("/tokens", () => {
  beforeAll(async () => {
    const user = new User({
      email: "auth-test@test.com",
      password: "12345678",
      username: "authtest",
    });

    // We need to use `await` so that the "beforeAll" setup function waits for
    // the asynchronous user.save() to be done before exiting.
    // Otherwise, the tests belowc ould run without the user actyakkt being
    // saved, causing tests to fail inconsistently.
    await user.save();
  });

  afterAll(async () => {
    await User.deleteMany({});
  });

  test("returns a token when credentials are valid", async () => {
    const testApp = supertest(app);
    const response = await testApp
      .post("/tokens")
      .send({ email: "auth-test@test.com", password: "12345678" });

    expect(response.status).toEqual(201);
    expect(response.body.token).not.toEqual(undefined);
    expect(response.body.message).toEqual("OK");
  });

  test("doesn't return a token when the user doesn't exist", async () => {
    const testApp = supertest(app);
    const response = await testApp
      .post("/tokens")
      .send({ email: "non-existent@test.com", password: "1234" });

    expect(response.status).toEqual(401);
    expect(response.body.token).toEqual(undefined);
    expect(response.body.message).toEqual("User not found");
  });

  test("doesn't return a token when the wrong password is given", async () => {
    let testApp = supertest(app);
    const response = await testApp
      .post("/tokens")
      .send({ email: "auth-test@test.com", password: "1234" });

    expect(response.status).toEqual(401);
    expect(response.body.token).toEqual(undefined);
    expect(response.body.message).toEqual("Password incorrect");
  });
    test("returns the avatarUrl when the user has one", async () => {
    await new User({
      email: "auth-url@test.com",
      password: "12345678",
      username: "authurl",
      avatarUrl: "https://example.com/avatars/authurl.png",
    }).save();

    const response = await supertest(app)
      .post("/tokens")
      .send({ email: "auth-url@test.com", password: "12345678" });

    expect(response.status).toEqual(201);
    expect(response.body.avatarUrl).toEqual(
      "https://example.com/avatars/authurl.png"
    );
  });

  test("returns the default avatar when the user has no uploaded picture", async () => {
    const response = await supertest(app)
      .post("/tokens")
      .send({ email: "auth-test@test.com", password: "12345678" });

    expect(response.status).toEqual(201);
    expect(response.body.avatarUrl).toBe(DEFAULT_AVATAR_URL);
    expect(response.body).not.toHaveProperty("avatar");
  });

  test("never returns the email or password", async () => {
    const response = await supertest(app)
      .post("/tokens")
      .send({ email: "auth-test@test.com", password: "12345678" });

    expect(response.body).not.toHaveProperty("email");
    expect(response.body).not.toHaveProperty("password");
  });

  test("a user who signed up through POST /users can log in", async () => {
    await supertest(app).post("/users").send({
      email: "signup-login@test.com",
      password: "my-password",
      username: "signuplogin",
    });

    const response = await supertest(app)
      .post("/tokens")
      .send({ email: "signup-login@test.com", password: "my-password" });

    expect(response.status).toEqual(201);
    expect(response.body.token).toBeDefined();
  });

  test("the stored hash itself does not work as a password", async () => {
    const user = await User.findOne({ email: "auth-test@test.com" });

    const response = await supertest(app)
      .post("/tokens")
      .send({ email: "auth-test@test.com", password: user.password });

    expect(response.status).toEqual(401);
    expect(response.body.token).toBeUndefined();
  });

  test("doesn't return a token when no password is given", async () => {
    const response = await supertest(app)
      .post("/tokens")
      .send({ email: "auth-test@test.com" });

    expect(response.status).toEqual(401);
    expect(response.body.token).toBeUndefined();
  });
});
