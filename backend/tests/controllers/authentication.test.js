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

describe("DELETE /tokens", () => {
  let token;
  let otherDeviceToken;

  beforeEach(async () => {
    await User.deleteMany({});
    await new User({
      email: "logout@test.com",
      password: "12345678",
      username: "logoutuser",
    }).save();

    const login = () =>
      supertest(app)
        .post("/tokens")
        .send({ email: "logout@test.com", password: "12345678" });
    token = (await login()).body.token;
    otherDeviceToken = (await login()).body.token;
  });

  afterAll(async () => {
    await User.deleteMany({});
  });

  const getPosts = (authToken) =>
    supertest(app).get("/posts").set("Authorization", `Bearer ${authToken}`);
  const logout = (authToken) =>
    supertest(app).delete("/tokens").set("Authorization", `Bearer ${authToken}`);

  test("responds with 200", async () => {
    const response = await logout(token);

    expect(response.status).toEqual(200);
    expect(response.body.message).toEqual("Logged out");
    expect(response.body.token).toBeUndefined();
  });

  test("the token no longer works after logging out", async () => {
    expect((await getPosts(token)).status).toEqual(200);

    await logout(token);

    const response = await getPosts(token);
    expect(response.status).toEqual(401);
    expect(response.body.token).toBeUndefined();
  });

  test("logs out every device", async () => {
    await logout(token);

    expect((await getPosts(otherDeviceToken)).status).toEqual(401);
  });

  test("a refreshed token from before logging out also stops working", async () => {
    const refreshedToken = (await getPosts(token)).body.token;

    await logout(token);

    expect((await getPosts(refreshedToken)).status).toEqual(401);
  });

  test("logging in again gives a working token", async () => {
    await logout(token);

    const login = await supertest(app)
      .post("/tokens")
      .send({ email: "logout@test.com", password: "12345678" });

    expect(login.status).toEqual(201);
    expect((await getPosts(login.body.token)).status).toEqual(200);
  });

  test("tokens refreshed after logging in again keep working", async () => {
    await logout(token);
    const login = await supertest(app)
      .post("/tokens")
      .send({ email: "logout@test.com", password: "12345678" });

    const refreshedToken = (await getPosts(login.body.token)).body.token;

    expect((await getPosts(refreshedToken)).status).toEqual(200);
  });

  test("a logged-out token cannot log out again", async () => {
    await logout(token);

    expect((await logout(token)).status).toEqual(401);
  });

  test("responds with 401 when there is no token", async () => {
    const response = await supertest(app).delete("/tokens");

    expect(response.status).toEqual(401);
  });

  test("responds with 401 when the user no longer exists", async () => {
    await User.deleteMany({});

    expect((await logout(token)).status).toEqual(401);
  });
});

describe("requests with a token for a missing user", () => {
  const JWT = require("jsonwebtoken");
  const { generateToken } = require("../../lib/token");

  afterEach(async () => {
    await User.deleteMany({});
  });

  test("are rejected once the user has been deleted", async () => {
    const user = await new User({
      email: "deleted@test.com",
      password: "12345678",
      username: "deleteduser",
    }).save();
    const token = generateToken(user.id);
    await User.deleteMany({});

    const response = await supertest(app)
      .get("/posts")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toEqual(401);
    expect(response.body.message).toEqual("User not found");
    expect(response.body.posts).toBeUndefined();
  });

  test("are rejected when the token's user id is not a valid id", async () => {
    const token = JWT.sign({ sub: "not-an-id" }, process.env.JWT_SECRET, { expiresIn: "5m" });

    const response = await supertest(app)
      .get("/posts")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toEqual(401);
    expect(response.body.posts).toBeUndefined();
  });

  test("cannot create comments", async () => {
    const user = await new User({
      email: "ghost@test.com",
      password: "12345678",
      username: "ghostuser",
    }).save();
    const token = generateToken(user.id);
    await User.deleteMany({});

    const response = await supertest(app)
      .post("/posts/507f1f77bcf86cd799439011/comments")
      .set("Authorization", `Bearer ${token}`)
      .send({ content: "hello" });

    expect(response.status).toEqual(401);
  });
});
