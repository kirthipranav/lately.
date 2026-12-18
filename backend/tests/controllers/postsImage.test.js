const request = require("supertest");
const fs = require("node:fs/promises");
const path = require("node:path");
const app = require("../../app");
const Post = require("../../models/post");
const User = require("../../models/user");
const { generateToken, decodeToken } = require("../../lib/token");
const storage = require("../../lib/postImageStorage");
const images = require("../fixtures/imageBuffers");
const { attachPostImages, cleanupPostImages } = require("../fixtures/postImages");
const { openTestEvent } = require("../fixtures/dailyEvents");
const DailyEvent = require("../../models/dailyEvent");

require("../mongodb_helper");

describe("POST /posts with dual-image uploads", () => {
  let token, otherToken, owner;
  beforeAll(async () => {
    owner = await User.create({
      username: "testuser", email: "test@example.com", password: "Password123!",
      tokenVersion: 3,
    });
    const other = await User.create({
      username: "otheruser", email: "other@example.com", password: "Password123!",
    });
    token = generateToken(owner._id, owner.tokenVersion);
    otherToken = generateToken(other._id, other.tokenVersion);
  });

  beforeEach(async () => {
    await openTestEvent();
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await cleanupPostImages();
    await Post.deleteMany({});
  });

  afterAll(async () => {
    await User.deleteMany({});
    await DailyEvent.deleteMany({});
  });

  const postRequest = () => request(app).post("/posts").set("Authorization", `Bearer ${token}`);
  const attach = (req, field, buffer = images.jpeg, mime = "image/jpeg") =>
    req.attach(field, buffer, { filename: "untrusted-name.jpg", contentType: mime });

  async function listPrivateFiles() {
    return (await fs.readdir(storage.privatePostsDir).catch(err => {
      if (err.code === "ENOENT") return [];
      throw err;
    })).sort();
  }

  async function rejectsWithoutFiles(req, expectedStatus = 400) {
    const before = await listPrivateFiles();
    const response = await req;
    expect(response.status).toBe(expectedStatus);
    expect(await Post.countDocuments()).toBe(0);
    expect(await listPrivateFiles()).toEqual(before);
    return response;
  }

  test("stores both images privately, returns paths and accepts an optional caption", async () => {
    const response = await attachPostImages(postRequest().field("caption", "My day"));
    expect(response.status).toBe(201);
    expect(response.body.content).toBe("My day");
    expect(decodeToken(response.body.token).ver).toBe(owner.tokenVersion);
    expect(response.body.frontImageUrl).toMatch(/^\/posts\/.+\/images\/.+\.jpg$/);
    expect(response.body.backImageUrl).toMatch(/^\/posts\/.+\/images\/.+\.png$/);
    expect(response.body).not.toHaveProperty("imageUrl");
    const saved = await Post.findById(response.body._id);
    expect(saved.frontImageUrl).toBe(response.body.frontImageUrl);
    expect(saved.backImageUrl).toBe(response.body.backImageUrl);
    for (const url of [saved.frontImageUrl, saved.backImageUrl]) {
      expect((await fs.stat(storage.postImagePath(url))).size).toBeGreaterThan(0);
      const authorised = await request(app).get(url).set("Authorization", `Bearer ${response.body.token}`);
      expect(authorised.status).toBe(200);
      expect(authorised.headers["cache-control"]).toBe("private, no-store");
      expect((await request(app).get(url)).status).toBe(401);
      expect((await request(app).get(url).set("Authorization", `Bearer ${otherToken}`)).status).toBe(404);
      expect((await request(app).get(`/uploads/private-posts/${path.basename(url)}`)).status).toBe(404);
      expect((await request(app).get(`/uploads/private-posts%2F${path.basename(url)}`)).status).toBe(404);
    }
    const feed = await request(app).get("/posts").set("Authorization", `Bearer ${token}`);
    expect(feed.body.posts[0].frontImageUrl).toBe(saved.frontImageUrl);
    expect(feed.body.posts[0].backImageUrl).toBe(saved.backImageUrl);
  });

  test("accepts both images without a caption", async () => {
    const response = await attachPostImages(postRequest());
    expect(response.status).toBe(201);
    expect(response.body.content).toBe("");
  });

  test("accepts real WebP images", async () => {
    const response = await attach(attach(postRequest(), "frontImage", images.webp, "image/webp"), "backImage");
    expect(response.status).toBe(201);
    expect(response.body.frontImageUrl.endsWith(".webp")).toBe(true);
  });

  test("rejects a text-only JSON post", async () => {
    await rejectsWithoutFiles(postRequest().send({ content: "hello" }));
  });

  test.each(["frontImage", "backImage"])("rejects only %s", async field => {
    await rejectsWithoutFiles(attach(postRequest(), field));
  });

  test("rejects a duplicate or unexpected file field", async () => {
    await rejectsWithoutFiles(attach(attach(postRequest(), "frontImage"), "frontImage"));
    await rejectsWithoutFiles(attach(attachPostImages(postRequest()), "extraImage"));
    await rejectsWithoutFiles(attach(postRequest(), "image"));
  });

  test("rejects unsupported image types", async () => {
    await rejectsWithoutFiles(attach(attach(postRequest(), "frontImage"), "backImage", Buffer.from("%PDF-1.4"), "application/pdf"));
  });

  test("rejects spoofed content and a JPEG signature without a valid image", async () => {
    await rejectsWithoutFiles(attach(attach(postRequest(), "frontImage"), "backImage", images.png));
    await rejectsWithoutFiles(attach(attach(postRequest(), "frontImage"), "backImage", Buffer.from([0xff, 0xd8, 0xff, 0xe0])));
    await rejectsWithoutFiles(attach(attach(postRequest(), "frontImage"), "backImage", images.jpeg.subarray(0, images.jpeg.length - 20)));
  });

  test("rejects a file over 5 MB even if the other photo is valid", async () => {
    const response = await rejectsWithoutFiles(attach(attach(postRequest(), "frontImage"), "backImage", Buffer.alloc(6 * 1024 * 1024)));
    expect(response.body.message).toMatch(/5 MB limit/);
  });

  test("rejects a caption over 300 characters or duplicate caption fields", async () => {
    await rejectsWithoutFiles(attachPostImages(postRequest().field("caption", "a".repeat(301))));
    await rejectsWithoutFiles(attachPostImages(postRequest().field("caption", "one").field("caption", "two")));
    await rejectsWithoutFiles(attachPostImages(postRequest().field("caption", "one").field("content", "two")));
  });

  test("rejects unauthenticated uploads", async () => {
    await rejectsWithoutFiles(attachPostImages(request(app).post("/posts")), 401);
  });

  test("rejects an upload with a revoked token without saving images", async () => {
    const revokedToken = generateToken(owner._id, owner.tokenVersion - 1);
    await rejectsWithoutFiles(attachPostImages(request(app).post("/posts")
      .set("Authorization", `Bearer ${revokedToken}`)), 401);
  });

  test("cleans up both files when saving the post fails", async () => {
    jest.spyOn(Post.prototype, "save").mockRejectedValueOnce(new Error("simulated DB failure"));
    await rejectsWithoutFiles(attachPostImages(postRequest()), 500);
  });

  test("cleans up the first file if writing the second fails", async () => {
    const save = storage.savePostImage;
    jest.spyOn(storage, "savePostImage")
      .mockImplementationOnce(save)
      .mockRejectedValueOnce(new Error("simulated disk failure"));
    await rejectsWithoutFiles(attachPostImages(postRequest()), 500);
  });
});
