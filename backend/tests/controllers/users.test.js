const request = require("supertest");

const app = require("../../app");
const User = require("../../models/user");
const Post = require("../../models/post");
const Comment = require("../../models/comment");
const Like = require("../../models/likeButton")
const Dislike = require("../../models/dislikeButton")
const fs = require("fs");
const path = require("path");
const Follow = require("../../models/follow");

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
        .send({ email: "poppy@email.com", password: "1234", username: "pop", avatar: "🙂" });

      expect(response.statusCode).toBe(201);
    });

    test("a user is created", async () => {
      await request(app)
        .post("/users")
        .send({ email: "scarconstt@email.com", password: "1234", username: "scar", avatar: "🙂" });

      const users = await User.find();
      const newUser = users[users.length - 1];
      expect(newUser.email).toEqual("scarconstt@email.com");
    });

    test("the avatar is saved", async () => {
      await request(app)
        .post("/users")
        .send({ email: "ava@email.com", password: "1234", username: "ava", avatar: "🦊" });

      const users = await User.find();
      const newUser = users[users.length - 1];
      expect(newUser.avatar).toEqual("🦊");
    });
  });

  describe("POST, when password is missing", () => {
    test("response code is 400", async () => {
      const response = await request(app)
        .post("/users")
        .send({ email: "skye@email.com", username: "skye", avatar: "🙂" });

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
        .send({ password: "1234", username: "skye", avatar: "🙂" });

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
        .send({ email: "noname@email.com", password: "1234", avatar: "🙂" });

      expect(response.statusCode).toBe(400);
    });

    test("does not create a user", async () => {
      await request(app)
        .post("/users")
        .send({ email: "noname@email.com", password: "1234", avatar: "🙂" });

      const users = await User.find();
      expect(users.length).toEqual(0);
    });
  });

  describe("POST, when avatar is missing", () => {
    test("response code is 400", async () => {
      const response = await request(app)
        .post("/users")
        .send({ email: "noavatar@email.com", password: "1234", username: "noav" });

      expect(response.statusCode).toBe(400);
    });

    test("does not create a user", async () => {
      await request(app)
        .post("/users")
        .send({ email: "noavatar@email.com", password: "1234", username: "noav" });

      const users = await User.find();
      expect(users.length).toEqual(0);
    });
  });

  describe("POST, when username is already taken", () => {
    test("rejects a duplicate username", async () => {
      await request(app).post("/users").send({
        email: "first@email.com",
        password: "1234",
        username: "alice",
        avatar: "🙂",
      });

      const response = await request(app).post("/users").send({
        email: "second@email.com",
        password: "1234",
        username: "alice",
        avatar: "🙂",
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
        avatar: "🙂",
      });

      expect(response.statusCode).toBe(400);
    });

    test("rejects a username containing a space", async () => {
      const response = await request(app).post("/users").send({
        email: "spaced@email.com",
        password: "1234",
        username: "alice smith",
        avatar: "🙂",
      });

      expect(response.statusCode).toBe(400);
    });

    test("rejects a username containing a special character", async () => {
      const response = await request(app).post("/users").send({
        email: "special@email.com",
        password: "1234",
        username: "alice<script>",
        avatar: "🙂",
      });

      expect(response.statusCode).toBe(400);
    });

    test("accepts a username of up to 30 alphanumerics and underscores", async () => {
      const response = await request(app).post("/users").send({
        email: "ok@email.com",
        password: "1234",
        username: "alice_1".padEnd(30, "x"),
        avatar: "🙂",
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
        avatar: "🙂",
      }).save();

      profileUser = await new User({
        email: "alice@email.com",
        password: "alice-secret-password",
        username: "alice",
        avatar: "🦊",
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
      expect(response.body.user.avatar).toEqual("🦊");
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
        avatar: "🐼",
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
        avatar: "🦊",
      }).save();

      bob = await new User({
        email: "bob@email.com",
        password: "bob-password",
        username: "bob",
        avatar: "🐼",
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
        avatar: "🦊",
        displayName: "Old Name",
        bio: "Old bio",
      }).save();

      other = await new User({
        email: "other@email.com",
        password: "other-password",
        username: "otheruser",
        avatar: "🐼",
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
      expect(saved.password).toEqual("me-password");
      expect(saved.username).toEqual("meuser");
      expect(saved.displayName).toEqual("New Name");
    });

    test("does not let the client set avatarUrl directly", async () => {
      const response = await patchMe({
        avatarUrl: "https://evil.example.com/x.png",
      });

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBeUndefined();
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
        avatar: "🐸",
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

    // A few bytes are enough: the server checks the declared type and size.
    const smallImage = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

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
        avatar: "🦊",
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

    test("saves an uploaded JPEG as the user's avatarUrl", async () => {
      const response = await patchWithImage(smallImage);
      track(response.body.user?.avatarUrl);

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toMatch(/^\/uploads\/.+\.jpg$/);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toEqual(response.body.user.avatarUrl);
      expect(fs.existsSync(fileFor(saved.avatarUrl))).toBe(true);
    });

    test.each([
      ["image/png", ".png"],
      ["image/webp", ".webp"],
    ])("accepts %s images", async (contentType, extension) => {
      const response = await patchWithImage(smallImage, {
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
      expect(saved.avatarUrl).toBeUndefined();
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
      expect(saved.avatarUrl).toBeUndefined();
    });

    test("accepts an image just under 2 MB", async () => {
      const response = await patchWithImage(
        Buffer.alloc(Math.floor(1.9 * 1024 * 1024)),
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
      expect(fs.existsSync(firstFile)).toBe(false);
      expect(fs.existsSync(fileFor(second.body.user.avatarUrl))).toBe(true);
    });

    test("takes the file extension from the image type, not the file name", async () => {
      const response = await patchWithImage(smallImage, {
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

      const response = await patchWithImage(smallImage, {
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
    const smallImage = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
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
        avatar: "🦊",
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

    test("removes the avatar and returns the user without it", async () => {
      const response = await patchMe().field("removeAvatar", "true");

      expect(response.statusCode).toBe(200);
      expect(response.body.user.avatarUrl).toBeUndefined();
      expect(response.body.user.avatar).toEqual("🦊");
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBeUndefined();
    });

    test("also accepts removeAvatar as JSON", async () => {
      const response = await patchMe().send({ removeAvatar: true });

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBeUndefined();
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
      expect(saved.avatarUrl).toBeUndefined();
    });

    test("is harmless when the user has no uploaded avatar", async () => {
      await User.updateOne({ _id: me._id }, { $unset: { avatarUrl: "" } });

      const response = await patchMe().field("removeAvatar", "true");

      expect(response.statusCode).toBe(200);
    });

    test("clears an avatar URL that points outside the uploads folder", async () => {
      await User.updateOne(
        { _id: me._id },
        { avatarUrl: "https://example.com/x.png" }
      );

      const response = await patchMe().field("removeAvatar", "true");

      expect(response.statusCode).toBe(200);
      const saved = await User.findById(me.id);
      expect(saved.avatarUrl).toBeUndefined();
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
    describe("GET /users/:username/posts with reactions and reshares", () => {
    let alice;
    let bob;
    let token;

    beforeEach(async () => {
      await Post.deleteMany({});
      await Like.deleteMany({});
      await Dislike.deleteMany({});

      alice = await new User({
        email: "alice-react@email.com",
        password: "alice-password",
        username: "alicereact",
        avatar: "🦊",
      }).save();

      bob = await new User({
        email: "bob-react@email.com",
        password: "bob-password",
        username: "bobreact",
        avatar: "🐼",
        displayName: "Bob Jones",
        avatarUrl: "https://example.com/avatars/bob.png",
      }).save();

      // Bob is the viewer; Alice's profile is the one being looked at.
      token = createToken(bob.id);
    });

    afterEach(async () => {
      await Post.deleteMany({});
      await Like.deleteMany({});
      await Dislike.deleteMany({});
    });

    function getAlicePosts() {
      return request(app)
        .get("/users/alicereact/posts")
        .set("Authorization", `Bearer ${token}`);
    }

    const postWith = (response, content) =>
      response.body.posts.find((post) => post.content === content);

    test("returns the like and dislike counts of each post", async () => {
      await new Post({
        content: "Counted",
        author: alice._id,
        likeCount: 3,
        dislikeCount: 1,
      }).save();

      const response = await getAlicePosts();

      expect(postWith(response, "Counted").likeCount).toEqual(3);
      expect(postWith(response, "Counted").dislikeCount).toEqual(1);
    });

    test("marks the posts the viewer has liked", async () => {
      const liked = await new Post({ content: "Liked", author: alice._id }).save();
      await new Post({ content: "Not liked", author: alice._id }).save();
      await new Like({ userId: bob._id, postId: liked._id }).save();

      const response = await getAlicePosts();

      expect(postWith(response, "Liked").likedByMe).toBe(true);
      expect(postWith(response, "Not liked").likedByMe).toBe(false);
    });

    test("marks the posts the viewer has disliked", async () => {
      const disliked = await new Post({
        content: "Disliked",
        author: alice._id,
      }).save();
      await new Post({ content: "Not disliked", author: alice._id }).save();
      await new Dislike({ userId: bob._id, postId: disliked._id }).save();

      const response = await getAlicePosts();

      expect(postWith(response, "Disliked").dislikedByMe).toBe(true);
      expect(postWith(response, "Not disliked").dislikedByMe).toBe(false);
    });

    test("ignores likes and dislikes from other users", async () => {
      const post = await new Post({ content: "Popular", author: alice._id }).save();
      await new Like({ userId: alice._id, postId: post._id }).save();
      await new Dislike({ userId: alice._id, postId: post._id }).save();

      const response = await getAlicePosts();

      expect(postWith(response, "Popular").likedByMe).toBe(false);
      expect(postWith(response, "Popular").dislikedByMe).toBe(false);
    });

    test("returns the viewer's id as user_id, for polls", async () => {
      const response = await getAlicePosts();

      expect(response.body.user_id).toEqual(bob.id);
    });

    test("includes the original post of a reshare, with its author's profile fields", async () => {
      const original = await new Post({ content: "Original", author: bob._id }).save();
      await new Post({
        content: "Look at this",
        author: alice._id,
        resharedPostId: original._id,
      }).save();

      const response = await getAlicePosts();

      const reshared = postWith(response, "Look at this").resharedPost;
      expect(reshared.content).toEqual("Original");
      expect(reshared.author.username).toEqual("bobreact");
      expect(reshared.author.displayName).toEqual("Bob Jones");
      expect(reshared.author.avatarUrl).toEqual(
        "https://example.com/avatars/bob.png"
      );
    });

    test("returns resharedPost as null when the original was deleted", async () => {
      const original = await new Post({ content: "Original", author: bob._id }).save();
      await new Post({
        content: "Look at this",
        author: alice._id,
        resharedPostId: original._id,
      }).save();
      await Post.deleteOne({ _id: original._id });

      const response = await getAlicePosts();

      expect(postWith(response, "Look at this").resharedPost).toBeNull();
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
});
