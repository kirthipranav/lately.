// Exercise the real Express/Multer/Sharp/file pipeline without a MongoDB
// process. The database-backed integration suite is postsImage.test.js.
const fs = require("node:fs/promises");
const path = require("node:path");
const mongoose = require("mongoose");
const request = require("supertest");
const app = require("../../app");
const Post = require("../../models/post");
const User = require("../../models/user");
const DailyEvent = require("../../models/dailyEvent");
const { generateToken, decodeToken } = require("../../lib/token");
const storage = require("../../lib/postImageStorage");
const { attachPostImages } = require("../fixtures/postImages");
const images = require("../fixtures/imageBuffers");

describe("Dual-image upload route (mocked database)", () => {
  let user, otherUser, token, saved, before;
  const files = async () => (await fs.readdir(storage.privatePostsDir).catch(err => {
    if (err.code === "ENOENT") return [];
    throw err;
  })).sort();
  const postRequest = () => request(app).post("/posts").set("Authorization", `Bearer ${token}`);

  beforeEach(async () => {
    before = await files();
    saved = null;
    user = {
      _id: new mongoose.Types.ObjectId(), username: "tester",
      email: "private@example.com", password: "private-password",
      tokenVersion: 3,
    };
    otherUser = { _id: new mongoose.Types.ObjectId(), tokenVersion: 0 };
    token = generateToken(user._id, user.tokenVersion);
    // Mongoose queries are both awaitable and chainable. Authentication uses
    // findById().select("tokenVersion").lean(); createPost awaits findById().
    jest.spyOn(User, "findById").mockImplementation(id => {
      const found = [user, otherUser].find(account => String(account._id) === String(id)) || null;
      return Object.assign(Promise.resolve(found), {
        select: () => ({
          lean: async () => found ? { tokenVersion: found.tokenVersion } : null,
        }),
      });
    });
    const openEvent = {
      _id: new mongoose.Types.ObjectId(),
      opensAt: new Date(Date.now() - 60000),
      deadlineAt: new Date(Date.now() + 60000),
    };
    jest.spyOn(DailyEvent, "findOne").mockReturnValue({ sort: async () => openEvent });
    jest.spyOn(Post, "exists").mockResolvedValue(null);
    jest.spyOn(Post.prototype, "save").mockImplementation(async function () {
      this.createdAt = new Date();
      saved = this;
      return this;
    });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    if (saved) {
      await storage.removePostImage(saved.frontImageUrl);
      await storage.removePostImage(saved.backImageUrl);
    }
    expect(await files()).toEqual(before);
  });

  test("returns two protected image URLs and no private user fields", async () => {
    const result = await attachPostImages(postRequest().field("caption", "test"));
    expect(result.status).toBe(201);
    expect(result.body.content).toBe("test");
    expect(decodeToken(result.body.token).ver).toBe(user.tokenVersion);
    expect(result.body.author).not.toHaveProperty("password");
    expect(result.body.author).not.toHaveProperty("email");
    expect(await files()).toHaveLength(before.length + 2);
    expect(result.body.frontImageUrl).toBe(saved.frontImageUrl);
    expect(result.body.backImageUrl).toBe(saved.backImageUrl);
    jest.spyOn(Post, "findOne").mockImplementation(filter => ({
      select: async () => String(filter.author) === String(user._id) &&
        String(filter._id) === String(saved._id) &&
        filter.$or.some(condition => Object.entries(condition).every(([key, value]) => saved[key] === value))
        ? { _id: saved._id } : null,
    }));
    const owner = await request(app).get(saved.frontImageUrl).set("Authorization", `Bearer ${result.body.token}`);
    expect(owner.status).toBe(200);
    expect(owner.headers["content-type"]).toMatch(/image\/jpeg/);
    expect(owner.headers["cache-control"]).toBe("private, no-store");
    expect((await request(app).get(saved.frontImageUrl)).status).toBe(401);
    const other = generateToken(otherUser._id, otherUser.tokenVersion);
    expect((await request(app).get(saved.frontImageUrl).set("Authorization", `Bearer ${other}`)).status).toBe(404);
    expect((await request(app).get("/uploads/private-posts/" + path.basename(saved.frontImageUrl))).status).toBe(404);
    expect((await request(app).get("/uploads/private-posts%2F" + path.basename(saved.frontImageUrl))).status).toBe(404);
  });

  test("rejects one image and malformed images without writing files", async () => {
    const frontOnly = await postRequest().attach("frontImage", images.jpeg, { filename: "front.jpg", contentType: "image/jpeg" });
    expect(frontOnly.status).toBe(400);
    const bad = await postRequest()
      .attach("frontImage", images.jpeg, { filename: "front.jpg", contentType: "image/jpeg" })
      .attach("backImage", images.jpeg.subarray(0, 4), { filename: "back.jpg", contentType: "image/jpeg" });
    expect(bad.status).toBe(400);
    expect(await files()).toEqual(before);
    expect(Post.prototype.save).not.toHaveBeenCalled();
  });

  test("rejects duplicate and unexpected files, oversized photo bytes and invalid captions", async () => {
    const attach = (req, field, buffer = images.jpeg) =>
      req.attach(field, buffer, { filename: "photo.jpg", contentType: "image/jpeg" });
    expect((await attach(attach(postRequest(), "frontImage"), "frontImage")).status).toBe(400);
    expect((await attach(attachPostImages(postRequest()), "extra")).status).toBe(400);
    expect((await attach(attach(postRequest(), "frontImage"), "backImage", Buffer.alloc(6 * 1024 * 1024))).status).toBe(400);
    expect((await attachPostImages(postRequest().field("caption", "a".repeat(301)))).status).toBe(400);
    expect((await attachPostImages(postRequest().field("caption", "one").field("content", "two"))).status).toBe(400);
    expect(Post.prototype.save).not.toHaveBeenCalled();
    expect(await files()).toEqual(before);
  });

  test("rejects unauthenticated uploads before processing", async () => {
    expect((await attachPostImages(request(app).post("/posts"))).status).toBe(401);
    expect(User.findById).not.toHaveBeenCalled();
  });

  test("rejects revoked tokens before uploading any images", async () => {
    const revokedToken = generateToken(user._id, user.tokenVersion - 1);
    const response = await attachPostImages(request(app).post("/posts")
      .set("Authorization", `Bearer ${revokedToken}`));
    expect(response.status).toBe(401);
    expect(Post.prototype.save).not.toHaveBeenCalled();
    expect(await files()).toEqual(before);
  });

  test("rejects a validly signed token for a missing user", async () => {
    const missingToken = generateToken(new mongoose.Types.ObjectId(), 0);
    const response = await attachPostImages(request(app).post("/posts")
      .set("Authorization", `Bearer ${missingToken}`));
    expect(response.status).toBe(401);
    expect(Post.prototype.save).not.toHaveBeenCalled();
    expect(await files()).toEqual(before);
  });

  test("deletes uploaded files if database save fails", async () => {
    Post.prototype.save.mockRejectedValueOnce(new Error("test database failure"));
    const result = await attachPostImages(postRequest());
    expect(result.status).toBe(500);
    expect(await files()).toEqual(before);
  });

  test("deletes the first image if the second write fails", async () => {
    const original = storage.savePostImage;
    jest.spyOn(storage, "savePostImage").mockImplementationOnce(original).mockRejectedValueOnce(new Error("test disk failure"));
    expect((await attachPostImages(postRequest())).status).toBe(500);
    expect(await files()).toEqual(before);
    expect(Post.prototype.save).not.toHaveBeenCalled();
  });

  test("public avatar route only serves registered avatar files", async () => {
    const filename = "test-card17-avatar-" + new mongoose.Types.ObjectId() + ".jpg";
    const filePath = path.join(__dirname, "../../uploads", filename);
    try {
      await fs.writeFile(filePath, images.jpeg, { flag: "wx" });
      const exists = jest.spyOn(User, "exists").mockResolvedValue(null);
      expect((await request(app).get("/uploads/" + filename)).status).toBe(404);
      exists.mockResolvedValue({ _id: user._id });
      expect((await request(app).get("/uploads/" + filename)).status).toBe(200);
      expect(exists).toHaveBeenCalledWith({ avatarUrl: "/uploads/" + filename });
    } finally {
      await fs.unlink(filePath).catch(() => {});
    }
  });
});
