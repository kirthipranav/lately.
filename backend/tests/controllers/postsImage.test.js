const request = require("supertest");
const fs = require("fs");
const path = require("path");
const app = require("../../app");
const Post = require("../../models/post");
const User = require("../../models/user");
const { generateToken } = require("../../lib/token");

require("../mongodb_helper");

describe("POST /posts with image uploads", () => {
  let token;
  let testUser;
  const uploadedFiles = [];

  beforeAll(async () => {
    // Create a test user and generate a valid JWT token
    testUser = await User.create({
      username: "testuser",
      email: "test@example.com",
      password: "Password123!",
      avatar: "🙂",
    });
    token = generateToken(testUser._id);
  });

  afterEach(async () => {
    await Post.deleteMany({});
  });

  afterAll(async () => {
    await User.deleteMany({});
    // Clean up any test images saved to /uploads during tests
    uploadedFiles.forEach((filePath) => {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    });
  });

  // Acceptance Criterion 1: Creating a post with a valid image
  test("creates a post with a valid JPEG image and returns imageUrl", async () => {
    // Create a small dummy JPEG buffer (valid JPEG magic bytes)
    const fakeJpegBuffer = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

    const response = await request(app)
      .post("/posts")
      .set("Authorization", `Bearer ${token}`)
      .field("content", "Post with a photo")
      .attach("image", fakeJpegBuffer, {
        filename: "photo.jpg",
        contentType: "image/jpeg",
      });

    expect(response.status).toBe(201);
    expect(response.body.imageUrl).toMatch(/^\/uploads\/.+\.jpg$/);

    // Track file for cleanup
    uploadedFiles.push(path.join(__dirname, "..", response.body.imageUrl));
  });

  // Acceptance Criterion 2: Creating a text-only post without an image
  test("creates a text-only post with imageUrl set to null", async () => {
    const response = await request(app)
      .post("/posts")
      .set("Authorization", `Bearer ${token}`)
      .field("content", "Text only post");

    expect(response.status).toBe(201);
    expect(response.body.imageUrl).toBeNull();
  });

  // Acceptance Criterion 3: Rejecting an unsupported file type
  test("returns 400 when attaching a non-image file (e.g. PDF)", async () => {
    const fakePdfBuffer = Buffer.from("%PDF-1.4");

    const response = await request(app)
      .post("/posts")
      .set("Authorization", `Bearer ${token}`)
      .field("content", "Invalid file post")
      .attach("image", fakePdfBuffer, {
        filename: "document.pdf",
        contentType: "application/pdf",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(/Invalid file type/i);
  });

  // Acceptance Criterion 4: Enforcing the 5 MB size limit
  test("returns 400 when image exceeds the 5 MB size limit", async () => {
    // Allocate a 6 MB buffer (exceeds 5 MB limit)
    const oversizedBuffer = Buffer.alloc(6 * 1024 * 1024);

    const response = await request(app)
      .post("/posts")
      .set("Authorization", `Bearer ${token}`)
      .field("content", "Oversized image post")
      .attach("image", oversizedBuffer, {
        filename: "huge.png",
        contentType: "image/png",
      });

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(/5 MB limit/i);
  });
});
