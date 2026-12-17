const { DEFAULT_AVATAR_URL } = require("../../lib/defaultAvatar");
const request = require("supertest");

const app = require("../../app");
const User = require("../../models/user");
const Post = require("../../models/post");
const Comment = require("../../models/comment");
const fs = require("fs");
const path = require("path");
const images = require("../fixtures/imageBuffers");

const JWT = require("jsonwebtoken");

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

require("../mongodb_helper");

describe("/users", () => {
  beforeEach(async () => {
    await User.deleteMany({});
  });

  describe("POST, when email and password are provided", () => {
    test("the response code is 201", async () => {
      const response = await request(app)
        .post("/users")
        .send({ email: "poppy@email.com", password: "1234", username: "pop" });

      expect(response.statusCode).toBe(201);
    });

    test("a user is created", async () => {
      await request(app)
        .post("/users")
        .send({ email: "scarconstt@email.com", password: "1234", username: "scar" });

      const users = await User.find();
      const newUser = users[users.length - 1];
      expect(newUser.email).toEqual("scarconstt@email.com");
    });

    test("assigns a default avatar on registration", async () => {
      await request(app)
        .post("/users")
        .send({ email: "ava@email.com", password: "1234", username: "ava" });

      const users = await User.find();
      const newUser = users[users.length - 1];
      expect(newUser.avatarUrl).toEqual(DEFAULT_AVATAR_URL);
    });

    test("the password is stored hashed, not as typed", async () => {
      await request(app)
        .post("/users")
        .send({ email: "hashme@email.com", password: "1234", username: "hashme" });

      const saved = await User.findOne({ email: "hashme@email.com" });
      expect(saved.password).not.toEqual("1234");
      expect(await saved.checkPassword("1234")).toBe(true);
    });
  });

  describe("POST, when password is missing", () => {
    test("response code is 400", async () => {
      const response = await request(app)
        .post("/users")
        .send({ email: "skye@email.com", username: "skye" });

      expect(response.statusCode).toBe(400);
    });

    test("does not create a user", async () => {
      await request(app).post("/users").send({ email: "skye@email.com" });

      const users = await User.find();
      expect(users.length).toEqual(0);
    });
  });

  describe("POST, when email is missing", () => {
    test("response code is 400", async () => {
      const response = await request(app)
        .post("/users")
        .send({ password: "1234", username: "skye" });

      expect(response.statusCode).toBe(400);
    });

    test("does not create a user", async () => {
      await request(app).post("/users").send({ password: "1234" });

      const users = await User.find();
      expect(users.length).toEqual(0);
    });
  });

  describe("POST, when username is missing", () => {
    test("response code is 400", async () => {
      const response = await request(app)
        .post("/users")
        .send({ email: "noname@email.com", password: "1234" });

      expect(response.statusCode).toBe(400);
    });

    test("does not create a user", async () => {
      await request(app)
        .post("/users")
        .send({ email: "noname@email.com", password: "1234" });

      const users = await User.find();
      expect(users.length).toEqual(0);
    });
  });

  test("registration ignores client-supplied avatar URLs", async () => {
    const response = await request(app).post("/users").send({
      email: "noavatar@email.com", password: "1234", username: "noav",
      avatarUrl: "https://untrusted.example/avatar.png",
    });
    expect(response.statusCode).toBe(201);
    const saved = await User.findOne({ username: "noav" });
    expect(saved.avatarUrl).toBe(DEFAULT_AVATAR_URL);
  });

  test("the shared default avatar is publicly available", async () => {
    const response = await request(app).get(DEFAULT_AVATAR_URL);
    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/image\/png/);
  });

  describe("POST, when username is already taken", () => {
    test("rejects a duplicate username", async () => {
      await request(app).post("/users").send({
        email: "first@email.com",
        password: "1234",
        username: "alice",
      });

      const response = await request(app).post("/users").send({
        email: "second@email.com",
        password: "1234",
        username: "alice",
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe("POST, when username is invalid", () => {
    test("rejects a username longer than 30 characters", async () => {
      const response = await request(app).post("/users").send({
        email: "long@email.com",
        password: "1234",
        username: "a".repeat(31),
      });

      expect(response.statusCode).toBe(400);
    });

    test("rejects a username containing a space", async () => {
      const response = await request(app).post("/users").send({
        email: "spaced@email.com",
        password: "1234",
        username: "alice smith",
      });

      expect(response.statusCode).toBe(400);
    });

    test("rejects a username containing a special character", async () => {
      const response = await request(app).post("/users").send({
        email: "special@email.com",
        password: "1234",
        username: "alice<script>",
      });

      expect(response.statusCode).toBe(400);
    });

    test("accepts a username of up to 30 alphanumerics and underscores", async () => {
      const response = await request(app).post("/users").send({
        email: "ok@email.com",
        password: "1234",
        username: "alice_1".padEnd(30, "x"),
      });

      expect(response.statusCode).toBe(201);
    });
  });

    describe("GET /users/:username", () => {
    let viewer;
    let profileUser;
    let token;

    beforeEach(async () => {
      viewer = await new User({
        email: "viewer@email.com",
        password: "viewer-password",
        username: "viewer",
      }).save();

      profileUser = await new User({
        email: "alice@email.com",
        password: "alice-secret-password",
        username: "alice",
        displayName: "Alice Smith",
        bio: "I like cats.",
        avatarUrl: "https://example.com/avatars/alice.png",
      }).save();

      token = createToken(viewer.id);
    });

    function getProfile(username) {
      return request(app)
        .get(`/users/${username}`)
        .set("Authorization", `Bearer ${token}`);
    }

    test("responds with 200 for an existing user", async () => {
      const response = await getProfile("alice");

      expect(response.statusCode).toBe(200);
    });

    test("returns the user's public profile details", async () => {
      const response = await getProfile("alice");

      expect(response.body.user._id).toEqual(profileUser.id);
      expect(response.body.user.username).toEqual("alice");
      expect(response.body.user.displayName).toEqual("Alice Smith");
      expect(response.body.user.bio).toEqual("I like cats.");
      expect(response.body.user.avatarUrl).toEqual(
        "https://example.com/avatars/alice.png"
      );
      expect(response.body.user).not.toHaveProperty("avatar");
    });

    test("returns the placeholder for older accounts without an avatar URL", async () => {
      await User.collection.updateOne({ _id: profileUser._id }, { $unset: { avatarUrl: "" } });
      const response = await getProfile("alice");
      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toBe(DEFAULT_AVATAR_URL);
    });

    test("never returns the email or password", async () => {
      const response = await getProfile("alice");

      // Check the whole body as text, so a leak anywhere is caught.
      const bodyText = JSON.stringify(response.body);
      expect(bodyText).not.toContain("alice@email.com");
      expect(bodyText).not.toContain("alice-secret-password");
      expect(response.body.user).not.toHaveProperty("email");
      expect(response.body.user).not.toHaveProperty("password");
    });

    test("returns a join date", async () => {
      const response = await getProfile("alice");

      // Only checks the date is valid and recent, so it works whether you
      // derive it from the _id or add timestamps to the schema.
      const joinedAt = new Date(response.body.user.joinedAt);
      expect(Number.isNaN(joinedAt.getTime())).toBe(false);
      expect(Date.now() - joinedAt.getTime()).toBeLessThan(60 * 1000);
    });

    test("works for a user with no profile fields set", async () => {
      await new User({
        email: "bare@email.com",
        password: "1234",
        username: "bare",
      }).save();

      const response = await getProfile("bare");

      expect(response.statusCode).toBe(200);
      expect(response.body.user.username).toEqual("bare");
    });

    test("lets a user view their own profile", async () => {
      const response = await getProfile("viewer");

      expect(response.statusCode).toBe(200);
      expect(response.body.user.username).toEqual("viewer");
    });

    test("responds with 404 when the user does not exist", async () => {
      const response = await getProfile("nobody");

      expect(response.statusCode).toBe(404);
      expect(response.body.message).toEqual("User not found");
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app).get("/users/alice");

      expect(response.statusCode).toBe(401);
    });

    test("returns a refreshed token", async () => {
      const response = await getProfile("alice");

      const newTokenDecoded = JWT.decode(response.body.token, secret);
      const oldTokenDecoded = JWT.decode(token, secret);
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });
  });
    describe("GET /users/:username/posts", () => {
    let alice;
    let bob;
    let token;

    beforeEach(async () => {
      await Post.deleteMany({});
      await Comment.deleteMany({});

      alice = await new User({
        email: "alice@email.com",
        password: "alice-password",
        username: "alice",
      }).save();

      bob = await new User({
        email: "bob@email.com",
        password: "bob-password",
        username: "bob",
      }).save();

      // Bob is the logged-in viewer in these tests.
      token = createToken(bob.id);
    });

    afterEach(async () => {
      await Post.deleteMany({});
      await Comment.deleteMany({});
    });

    function getPosts(username) {
      return request(app)
        .get(`/users/${username}/posts`)
        .set("Authorization", `Bearer ${token}`);
    }

    test("responds with 200 for an existing user", async () => {
      const response = await getPosts("alice");

      expect(response.statusCode).toBe(200);
    });

    test("returns only the posts written by that user", async () => {
      await new Post({ content: "Alice one", author: alice._id }).save();
      await new Post({ content: "Alice two", author: alice._id }).save();
      await new Post({ content: "Bob one", author: bob._id }).save();

      const response = await getPosts("alice");

      expect(response.body.posts).toHaveLength(2);
      const contents = response.body.posts.map((post) => post.content);
      expect(contents).toContain("Alice one");
      expect(contents).toContain("Alice two");
      expect(contents).not.toContain("Bob one");
    });

    test("returns the newest post first", async () => {
      await new Post({
        content: "older",
        author: alice._id,
        createdAt: new Date("2024-01-01T10:00:00Z"),
      }).save();
      await new Post({
        content: "newer",
        author: alice._id,
        createdAt: new Date("2024-01-02T10:00:00Z"),
      }).save();

      const response = await getPosts("alice");

      const contents = response.body.posts.map((post) => post.content);
      expect(contents).toEqual(["newer", "older"]);
    });

    test("includes the author's username on each post", async () => {
      await new Post({ content: "Alice one", author: alice._id }).save();

      const response = await getPosts("alice");

      expect(response.body.posts[0].author.username).toEqual("alice");
    });

    test("includes each post's comments with their authors", async () => {
      const post = await new Post({
        content: "Alice one",
        author: alice._id,
      }).save();
      await new Comment({
        content: "Nice post!",
        author: bob._id,
        post: post._id,
      }).save();

      const response = await getPosts("alice");

      const comments = response.body.posts[0].comments;
      expect(comments).toHaveLength(1);
      expect(comments[0].content).toEqual("Nice post!");
      expect(comments[0].author.username).toEqual("bob");
    });

    test("returns an empty list for a user with no posts", async () => {
      const response = await getPosts("alice");

      expect(response.statusCode).toBe(200);
      expect(response.body.posts).toEqual([]);
    });

    test("responds with 404 when the user does not exist", async () => {
      const response = await getPosts("nobody");

      expect(response.statusCode).toBe(404);
      expect(response.body.message).toEqual("User not found");
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app).get("/users/alice/posts");

      expect(response.statusCode).toBe(401);
    });

    test("returns a refreshed token", async () => {
      const response = await getPosts("alice");

      const newTokenDecoded = JWT.decode(response.body.token, secret);
      const oldTokenDecoded = JWT.decode(token, secret);
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });
  });
    describe("PATCH /users/me", () => {
    let me;
    let other;
    let token;

    beforeEach(async () => {
      me = await new User({
        email: "me@email.com",
        password: "me-password",
        username: "meuser",
        displayName: "Old Name",
        bio: "Old bio",
      }).save();

      other = await new User({
        email: "other@email.com",
        password: "other-password",
        username: "otheruser",
        displayName: "Other Name",
        bio: "Other bio",
      }).save();

      token = createToken(me.id);
    });

    function patchMe(body) {
      return request(app)
        .patch("/users/me")
        .set("Authorization", `Bearer ${token}`)
        .send(body);
    }

    test("responds with 200 and the updated profile", async () => {
      const response = await patchMe({
        displayName: "New Name",
        bio: "New bio",
      });

      expect(response.statusCode).toBe(200);
      expect(response.body.user.username).toEqual("meuser");
      expect(response.body.user.displayName).toEqual("New Name");
      expect(response.body.user.bio).toEqual("New bio");
    });

    test("saves the changes to the database", async () => {
      await patchMe({ displayName: "New Name", bio: "New bio" });

      const saved = await User.findById(me.id);
      expect(saved.displayName).toEqual("New Name");
      expect(saved.bio).toEqual("New bio");
    });

    test("updates only the fields that were sent", async () => {
      await patchMe({ displayName: "New Name" });

      const saved = await User.findById(me.id);
      expect(saved.displayName).toEqual("New Name");
      expect(saved.bio).toEqual("Old bio");
    });

    test("lets a user clear their bio", async () => {
      const response = await patchMe({ bio: "" });

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.bio).toEqual("");
    });

    test("ignores email, password and username", async () => {
      const response = await patchMe({
        email: "hacker@email.com",
        password: "new-password",
        username: "hacker",
        displayName: "New Name",
      });

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.email).toEqual("me@email.com");
      expect(await saved.checkPassword("me-password")).toBe(true);
      expect(await saved.checkPassword("new-password")).toBe(false);
      expect(saved.username).toEqual("meuser");
      expect(saved.displayName).toEqual("New Name");
    });

    test("does not let the client set avatarUrl directly", async () => {
      const response = await patchMe({
        avatarUrl: "https://evil.example.com/x.png",
      });

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBe(DEFAULT_AVATAR_URL);
    });

    test("does not change any other user", async () => {
      const response = await patchMe({
        displayName: "New Name",
        bio: "New bio",
      });

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(other.id);
      expect(saved.displayName).toEqual("Other Name");
      expect(saved.bio).toEqual("Other bio");
    });

    test("never returns the email or password", async () => {
      const response = await patchMe({ displayName: "New Name" });

      expect(response.statusCode).toBe(200);
      const bodyText = JSON.stringify(response.body);
      expect(bodyText).not.toContain("me@email.com");
      expect(bodyText).not.toContain("me-password");
    });

    test.each([
      ["displayName", 123], ["displayName", null],
      ["bio", true], ["bio", { text: "bad" }], ["bio", ["bad"]],
    ])("rejects non-string %s values", async (field, value) => {
      const response = await patchMe({ [field]: value });
      expect(response.statusCode).toBe(400);
      const saved = await User.findById(me.id);
      expect(saved.displayName).toBe("Old Name");
      expect(saved.bio).toBe("Old bio");
    });

    test("ignores attempts to change another user's identity or counters", async () => {
      const response = await patchMe({ _id: other.id, user_id: other.id,
        username: other.username, followerCount: 999, followingCount: 999,
        displayName: "New Name" });
      expect(response.statusCode).toBe(200);
      expect(response.body.user).not.toHaveProperty("email");
      expect(response.body.user).not.toHaveProperty("password");
      const saved = await User.findById(me.id);
      expect(saved.username).toBe("meuser");
      expect((await User.findById(other.id)).displayName).toBe("Other Name");
    });

    test("rejects a display name over 50 characters", async () => {
      const response = await patchMe({ displayName: "a".repeat(51) });

      expect(response.statusCode).toBe(400);
      const saved = await User.findById(me.id);
      expect(saved.displayName).toEqual("Old Name");
    });

    test("rejects a bio over 160 characters", async () => {
      const response = await patchMe({ bio: "a".repeat(161) });

      expect(response.statusCode).toBe(400);
      const saved = await User.findById(me.id);
      expect(saved.bio).toEqual("Old bio");
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app)
        .patch("/users/me")
        .send({ displayName: "New Name" });

      expect(response.statusCode).toBe(401);
    });

    test("responds with 401 when the logged-in user no longer exists", async () => {
      await User.deleteMany({});

      const response = await patchMe({ displayName: "New Name" });

      expect(response.statusCode).toBe(401);
    });

    test("returns a refreshed token", async () => {
      const response = await patchMe({ displayName: "New Name" });

      const newTokenDecoded = JWT.decode(response.body.token, secret);
      const oldTokenDecoded = JWT.decode(token, secret);
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });
  });
    describe("GET /users/:username/posts, author profile fields", () => {
    afterEach(async () => {
      await Post.deleteMany({});
    });

    test("includes the author's display name and avatar URL", async () => {
      const author = await new User({
        email: "dana@email.com",
        password: "dana-password",
        username: "dana",
        displayName: "Dana Lee",
        avatarUrl: "https://example.com/avatars/dana.png",
      }).save();
      await new Post({ content: "Hello", author: author._id }).save();

      const response = await request(app)
        .get("/users/dana/posts")
        .set("Authorization", `Bearer ${createToken(author.id)}`);

      const post = response.body.posts[0];
      expect(post.author.displayName).toEqual("Dana Lee");
      expect(post.author.avatarUrl).toEqual(
        "https://example.com/avatars/dana.png"
      );
    });
  });
    describe("PATCH /users/me with an avatar image", () => {
    const uploadsDir = path.join(__dirname, "../../uploads");
    const createdFiles = [];
    let me;
    let token;

    const smallImage = images.jpeg;

    function fileFor(avatarUrl) {
      return path.join(uploadsDir, path.basename(avatarUrl));
    }

    // Remember every uploaded file so we can delete it afterwards.
    function track(avatarUrl) {
      if (avatarUrl) createdFiles.push(fileFor(avatarUrl));
    }

    function patchWithImage(
      buffer,
      { filename = "avatar.jpg", contentType = "image/jpeg", fields = {} } = {}
    ) {
      let req = request(app)
        .patch("/users/me")
        .set("Authorization", `Bearer ${token}`);
      Object.entries(fields).forEach(([key, value]) => {
        req = req.field(key, value);
      });
      return req.attach("image", buffer, { filename, contentType });
    }

    beforeEach(async () => {
      me = await new User({
        email: "avatar@email.com",
        password: "avatar-password",
        username: "avataruser",
        displayName: "Old Name",
        bio: "Old bio",
      }).save();
      token = createToken(me.id);
    });

    afterAll(() => {
      createdFiles.forEach((file) => {
        if (fs.existsSync(file)) fs.unlinkSync(file);
      });
    });

    test("can upload a custom avatar for an older account with no stored avatar URL", async () => {
      await User.collection.updateOne({ _id: me._id }, { $unset: { avatarUrl: "" } });
      const response = await patchWithImage(smallImage);
      track(response.body.user?.avatarUrl);
      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toMatch(/^\/uploads\//);
      expect((await request(app).get(DEFAULT_AVATAR_URL)).statusCode).toBe(200);
    });

    test("saves an uploaded JPEG as the user's avatarUrl", async () => {
      const response = await patchWithImage(smallImage);
      track(response.body.user?.avatarUrl);

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toMatch(/^\/uploads\/[0-9a-f-]{36}\.jpg$/);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toEqual(response.body.user.avatarUrl);
      expect(fs.readFileSync(fileFor(saved.avatarUrl))).toEqual(smallImage);
    });

    test.each([
      ["image/png", ".png", images.png],
      ["image/webp", ".webp", images.webp],
    ])("accepts %s images", async (contentType, extension, buffer) => {
      const response = await patchWithImage(buffer, {
        filename: `avatar${extension}`,
        contentType,
      });
      track(response.body.user?.avatarUrl);

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl.endsWith(extension)).toBe(true);
    });

    test("saves the image together with a display name and bio", async () => {
      const response = await patchWithImage(smallImage, {
        fields: { displayName: "New Name", bio: "New bio" },
      });
      track(response.body.user?.avatarUrl);

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.displayName).toEqual("New Name");
      expect(saved.bio).toEqual("New bio");
      expect(saved.avatarUrl).toMatch(/^\/uploads\//);
    });

    test("keeps the other profile fields when only an image is sent", async () => {
      const response = await patchWithImage(smallImage);
      track(response.body.user?.avatarUrl);

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.displayName).toEqual("Old Name");
      expect(saved.bio).toEqual("Old bio");
    });

    test("rejects a file that is not an image", async () => {
      const response = await patchWithImage(Buffer.from("%PDF-1.4"), {
        filename: "document.pdf",
        contentType: "application/pdf",
      });

      expect(response.statusCode).toBe(400);
      expect(response.body.message).toMatch(/Invalid file type/i);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBe(DEFAULT_AVATAR_URL);
    });

    test.each([
      ["image/jpeg", "fake.jpg", Buffer.from("not an image")],
      ["image/png", "fake.png", images.jpeg],
      ["image/webp", "fake.webp", images.png],
    ])("rejects spoofed %s without leaving a file", async (contentType, filename, buffer) => {
      const before = fs.readdirSync(uploadsDir).sort();
      const response = await patchWithImage(buffer, { filename, contentType });
      expect(response.statusCode).toBe(400);
      expect(response.body.message).toBe("Invalid image content");
      expect((await User.findById(me.id)).avatarUrl).toBe(DEFAULT_AVATAR_URL);
      expect(fs.readdirSync(uploadsDir).sort()).toEqual(before);
    });

    test("keeps the old avatar and profile when a replacement is invalid", async () => {
      const first = await patchWithImage(smallImage);
      track(first.body.user?.avatarUrl);
      expect(first.statusCode).toBe(200);
      const before = fs.readdirSync(uploadsDir).sort();
      const bad = await patchWithImage(images.png, { filename: "bad.png", contentType: "image/png",
        fields: { bio: "a".repeat(161) } });
      expect(bad.statusCode).toBe(400);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBe(first.body.user.avatarUrl);
      expect(saved.bio).toBe("Old bio");
      expect(fs.readFileSync(fileFor(saved.avatarUrl))).toEqual(smallImage);
      expect(fs.readdirSync(uploadsDir).sort()).toEqual(before);
    });

    test("cleans up a new file if the database update fails", async () => {
      const before = fs.readdirSync(uploadsDir).sort();
      const mock = jest.spyOn(User, "findOneAndUpdate").mockRejectedValueOnce(new Error("test write failure"));
      try {
        const response = await patchWithImage(smallImage);
        expect(response.statusCode).toBe(500);
        expect((await User.findById(me.id)).avatarUrl).toBe(DEFAULT_AVATAR_URL);
        expect(fs.readdirSync(uploadsDir).sort()).toEqual(before);
      } finally {
        mock.mockRestore();
      }
    });

    test("cleans up a losing avatar update if the profile changed concurrently", async () => {
      const before = fs.readdirSync(uploadsDir).sort();
      const mock = jest.spyOn(User, "findOneAndUpdate").mockResolvedValueOnce(null);
      try {
        const response = await patchWithImage(smallImage);
        expect(response.statusCode).toBe(409);
        expect(fs.readdirSync(uploadsDir).sort()).toEqual(before);
      } finally {
        mock.mockRestore();
      }
    });

    test("rejects an image over 2 MB", async () => {
      // 3 MB is under the 5 MB post limit, so this proves the avatar limit is 2 MB.
      const response = await patchWithImage(Buffer.alloc(3 * 1024 * 1024), {
        filename: "big.png",
        contentType: "image/png",
      });

      expect(response.statusCode).toBe(400);
      expect(response.body.message).toMatch(/2 MB limit/i);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBe(DEFAULT_AVATAR_URL);
    });

    test("accepts an image just under 2 MB", async () => {
      const response = await patchWithImage(
        // Synthetic padding tests the size boundary, not image decoding.
        Buffer.concat([images.png, Buffer.alloc(Math.floor(1.9 * 1024 * 1024) - images.png.length)]),
        { filename: "ok.png", contentType: "image/png" }
      );
      track(response.body.user?.avatarUrl);

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toMatch(/^\/uploads\//);
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app)
        .patch("/users/me")
        .attach("image", smallImage, {
          filename: "avatar.jpg",
          contentType: "image/jpeg",
        });

      expect(response.statusCode).toBe(401);
    });

    test("deletes the previous avatar file when it is replaced", async () => {
      const first = await patchWithImage(smallImage);
      track(first.body.user?.avatarUrl);
      const firstFile = fileFor(first.body.user.avatarUrl);
      expect(fs.existsSync(firstFile)).toBe(true);

      const second = await patchWithImage(smallImage);
      track(second.body.user?.avatarUrl);

      expect(second.statusCode).toBe(200);
      expect(second.body.user.avatarUrl).not.toBe(first.body.user.avatarUrl);
      expect(fs.existsSync(firstFile)).toBe(false);
      expect(fs.existsSync(fileFor(second.body.user.avatarUrl))).toBe(true);
    });

    test("takes the file extension from the image type, not the file name", async () => {
      const response = await patchWithImage(images.png, {
        filename: "evil.html",
        contentType: "image/png",
      });
      track(response.body.user?.avatarUrl);

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl.endsWith(".png")).toBe(true);
    });

    test("does not keep the uploaded file when the profile fields are invalid", async () => {
      // Only this test uses .webp for a failing save, so counting .webp
      // files avoids interference from other test files writing to uploads.
      const webpFiles = () =>
        fs.readdirSync(uploadsDir).filter((name) => name.endsWith(".webp"));
      const before = webpFiles();

      const response = await patchWithImage(images.webp, {
        filename: "avatar.webp",
        contentType: "image/webp",
        fields: { bio: "a".repeat(161) },
      });

      expect(response.statusCode).toBe(400);
      expect(webpFiles().sort()).toEqual(before.sort());
    });
  });
    describe("PATCH /users/me removing the avatar", () => {
    const uploadsDir = path.join(__dirname, "../../uploads");
    const fileName = "test-remove-avatar.png";
    const filePath = path.join(uploadsDir, fileName);
    const smallImage = images.png;
    const extraFiles = [];
    let me;
    let token;

    beforeEach(async () => {
      // A stand-in for a previously uploaded avatar file.
      fs.writeFileSync(filePath, "old avatar");
      me = await new User({
        email: "remove@email.com",
        password: "remove-password",
        username: "removeuser",
        displayName: "Old Name",
        avatarUrl: `/uploads/${fileName}`,
      }).save();
      token = createToken(me.id);
    });

    afterEach(() => {
      [filePath, ...extraFiles.splice(0)].forEach((file) => {
        if (fs.existsSync(file)) fs.unlinkSync(file);
      });
    });

    function patchMe() {
      return request(app)
        .patch("/users/me")
        .set("Authorization", `Bearer ${token}`);
    }

    test("removes the custom avatar and restores the placeholder", async () => {
      const response = await patchMe().field("removeAvatar", "true");

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toBe(DEFAULT_AVATAR_URL);
      expect(response.body.user).not.toHaveProperty("avatar");
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBe(DEFAULT_AVATAR_URL);
    });

    test("also accepts removeAvatar as JSON", async () => {
      const response = await patchMe().send({ removeAvatar: true });

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBe(DEFAULT_AVATAR_URL);
    });

    test("deletes the old avatar file", async () => {
      expect(fs.existsSync(filePath)).toBe(true);

      await patchMe().field("removeAvatar", "true");

      expect(fs.existsSync(filePath)).toBe(false);
    });

    test("can be combined with other profile changes", async () => {
      const response = await patchMe()
        .field("removeAvatar", "true")
        .field("displayName", "New Name");

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.displayName).toEqual("New Name");
      expect(saved.avatarUrl).toBe(DEFAULT_AVATAR_URL);
    });

    test("is harmless when the user has no uploaded avatar", async () => {
      await User.updateOne({ _id: me._id }, { $unset: { avatarUrl: "" } });

      const response = await patchMe().field("removeAvatar", "true");

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toBe(DEFAULT_AVATAR_URL);
      expect((await request(app).get(DEFAULT_AVATAR_URL)).statusCode).toBe(200);
    });

    test("clears an avatar URL that points outside the uploads folder", async () => {
      await User.updateOne(
        { _id: me._id },
        { avatarUrl: "https://example.com/x.png" }
      );

      const response = await patchMe().field("removeAvatar", "true");

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBe(DEFAULT_AVATAR_URL);
      // Our own file is not touched: it wasn't this user's avatar any more.
      expect(fs.existsSync(filePath)).toBe(true);
    });

    test("a newly uploaded image wins over removeAvatar", async () => {
      const response = await patchMe()
        .field("removeAvatar", "true")
        .attach("image", smallImage, {
          filename: "new.png",
          contentType: "image/png",
        });
      if (response.body.user?.avatarUrl) {
        extraFiles.push(
          path.join(uploadsDir, path.basename(response.body.user.avatarUrl))
        );
      }

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toMatch(/^\/uploads\/.+\.png$/);
      expect(fs.existsSync(filePath)).toBe(false);
    });

    test("does not remove the avatar when removeAvatar is false", async () => {
      const response = await patchMe()
        .field("removeAvatar", "false")
        .field("displayName", "New Name");

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toEqual(`/uploads/${fileName}`);
      expect(fs.existsSync(filePath)).toBe(true);
    });
  });
    describe("GET /users/:username/posts", () => {
    let alice;
    let bob;
    let token;

    beforeEach(async () => {
      await Post.deleteMany({});
      

      alice = await new User({
        email: "alice-react@email.com",
        password: "alice-password",
        username: "alicereact",
      }).save();

      bob = await new User({
        email: "bob-react@email.com",
        password: "bob-password",
        username: "bobreact",
        displayName: "Bob Jones",
        avatarUrl: "https://example.com/avatars/bob.png",
      }).save();

      // Bob is the viewer; Alice's profile is the one being looked at.
      token = createToken(bob.id);
    });

    afterEach(async () => {
      await Post.deleteMany({});
    });

    function getAlicePosts() {
      return request(app)
        .get("/users/alicereact/posts")
        .set("Authorization", `Bearer ${token}`);
    }

    const postWith = (response, content) =>
      response.body.posts.find((post) => post.content === content);

    

    test("returns the viewer's id as user_id, for polls", async () => {
      const response = await getAlicePosts();

      expect(response.body.user_id).toEqual(bob.id);
    });

    
    });
 

  describe("GET /users/:username follow information", () => {
    let viewer;
    let alice;
    let bob;
    let token;

    beforeEach(async () => {
      await Follow.deleteMany({});

      viewer = await new User({
        email: "viewer-f@email.com",
        password: "viewer-password",
        username: "viewerf",
        avatar: "🙂",
      }).save();
      alice = await new User({
        email: "alice-f@email.com",
        password: "alice-password",
        username: "alicef",
        avatar: "🦊",
        followerCount: 3,
        followingCount: 2,
      }).save();
      bob = await new User({
        email: "bob-f@email.com",
        password: "bob-password",
        username: "bobf",
        avatar: "🐼",
      }).save();

      token = createToken(viewer.id);
    });

    afterEach(async () => {
      await Follow.deleteMany({});
    });

    function getProfile(username) {
      return request(app)
        .get(`/users/${username}`)
        .set("Authorization", `Bearer ${token}`);
    }

    test("returns the follower and following counts", async () => {
      const response = await getProfile("alicef");

      expect(response.statusCode).toBe(200);
      expect(response.body.user.followerCount).toBe(3);
      expect(response.body.user.followingCount).toBe(2);
    });

    test("returns zero counts for a user saved before follow counts existed", async () => {
      await User.collection.updateOne(
        { _id: bob._id },
        { $unset: { followerCount: "", followingCount: "" } }
      );

      const response = await getProfile("bobf");

      expect(response.body.user.followerCount).toBe(0);
      expect(response.body.user.followingCount).toBe(0);
    });

    test("followedByMe is true when the viewer follows the user", async () => {
      await Follow.create({ followerId: viewer._id, followeeId: alice._id });

      const response = await getProfile("alicef");

      expect(response.body.user.followedByMe).toBe(true);
    });

    test("followedByMe is false when the viewer does not follow the user", async () => {
      const response = await getProfile("alicef");

      expect(response.body.user.followedByMe).toBe(false);
    });

    test("followedByMe is false when only someone else follows the user", async () => {
      await Follow.create({ followerId: bob._id, followeeId: alice._id });

      const response = await getProfile("alicef");

      expect(response.body.user.followedByMe).toBe(false);
    });

    test("followedByMe is false when the user follows the viewer, not the other way round", async () => {
      await Follow.create({ followerId: alice._id, followeeId: viewer._id });

      const response = await getProfile("alicef");

      expect(response.body.user.followedByMe).toBe(false);
    });

    test("followedByMe is false on your own profile", async () => {
      const response = await getProfile("viewerf");

      expect(response.statusCode).toBe(200);
      expect(response.body.user.followedByMe).toBe(false);
    });

    test("reflects the follow and unfollow endpoints", async () => {
      await request(app)
        .post(`/users/${bob.id}/follow`)
        .set("Authorization", `Bearer ${token}`);

      let response = await getProfile("bobf");
      expect(response.body.user.followerCount).toBe(1);
      expect(response.body.user.followedByMe).toBe(true);

      await request(app)
        .delete(`/users/${bob.id}/follow`)
        .set("Authorization", `Bearer ${token}`);

      response = await getProfile("bobf");
      expect(response.body.user.followerCount).toBe(0);
      expect(response.body.user.followedByMe).toBe(false);
    });
  
  });
  
  describe("GET /users/:search ", () => {
    let viewer;
    let alice;
    let bob;
    let token;

    beforeEach(async () => {

      viewer = await new User({
        email: "viewer-f@email.com",
        password: "viewer-password",
        username: "viewerf",
        avatar: "🙂",
      }).save();
      alice = await new User({
        email: "alice-f@email.com",
        password: "alice-password",
        username: "alicef",
        avatar: "🦊",
        followerCount: 3,
        followingCount: 2,
      }).save();
      bob = await new User({
        email: "bob-f@email.com",
        password: "bob-password",
        username: "bobf",
        avatar: "🐼",
      }).save();

      token = createToken(viewer.id);
    });

  function searchUsers(searchInput) {
    return request(app)
    .get(`/users/search?username=${searchInput}`)
    .set("Authorization", `Bearer ${token}`)
    }  

  test("returns correct user for partial search", async() => {
      const response = await searchUsers("ali")

      expect(response.statusCode).toBe(200);
      const usernames = response.body.users.map((user) => user.username);
      expect(usernames).toContain("alicef");

    })

    //need to validate + escape input to test 

  test("limits search results to 10 where matching users exceeds limit", async() => {
    const manyUsers = [];
    for (let i = 0; i < 20; i++) {
      manyUsers.push({
        email: `limit${i}@email.com`,
        password: "limit-password",
        username: `limit${i}`,
        avatar: "🙂",
      });
    }
    await User.insertMany(manyUsers);

    const response = await searchUsers("limit");

    expect(response.statusCode).toBe(200);
    expect(response.body.users).toHaveLength(10)
  })

  test("does not include logged in user in search results", async() => {
      const response = await searchUsers("viewer")
      expect(response.statusCode).toBe(200);
      expect (response.body.users).toEqual([])

  })

  test("responds with 400 when no search term is sent", async () => {
    const response = await request(app)
      .get("/users/search")
      .set("Authorization", `Bearer ${token}`);

    expect(response.statusCode).toBe(400);
  });

  test("never returns the email or password", async () => {
    const response = await searchUsers("ali");

    const bodyText = JSON.stringify(response.body);
    expect(bodyText).not.toContain("alice-s@email.com");
    expect(bodyText).not.toContain("alice-password");
  });

  test("responds with 400 if characters are not allowed in usernames", async () => {
    const response = await searchUsers("a.*");

    expect(response.statusCode).toBe(400);
});

  test("responds with 400 if exceeds cap of 30 characters", async () => {
    const response = await searchUsers("a".repeat(31));

    expect(response.statusCode).toBe(400);
});

  test("responds with 400 when the search input is not text", async () => {
    const response = await request(app)
      .get("/users/search?username[$ne]=x")
      .set("Authorization", `Bearer ${token}`);

    expect(response.statusCode).toBe(400);
  });
  })
});