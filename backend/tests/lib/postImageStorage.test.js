const fs = require("node:fs/promises");
const sharp = require("sharp");
const storage = require("../../lib/postImageStorage");
const images = require("../fixtures/imageBuffers");

describe("Private post image storage", () => {
  const postId = "507f1f77bcf86cd799439011";

  test.each([
    ["image/jpeg", "jpeg", "jpg"],
    ["image/png", "png", "png"],
    ["image/webp", "webp", "webp"],
  ])("decodes and re-encodes %s", async (mimetype, format, extension) => {
    const result = await storage.preparePostImage({ mimetype, buffer: images[format] });
    expect(result.extension).toBe(extension);
    const metadata = await sharp(result.buffer).metadata();
    expect(metadata.format).toBe(format);
    expect(metadata.width).toBe(2);
    expect(metadata.height).toBe(2);
    expect(metadata.exif).toBeUndefined();
  });

  test("rejects truncated and falsely labelled image bytes", async () => {
    for (const buffer of [images.jpeg.subarray(0, 4), images.jpeg.subarray(0, images.jpeg.length - 20), images.png]) {
      await expect(storage.preparePostImage({ mimetype: "image/jpeg", buffer }))
        .rejects.toMatchObject({ status: 400 });
    }
  });

  test("rejects oversized input and dimensions", async () => {
    const excessive = await sharp({
      create: { width: 5000, height: 5000, channels: 3, background: "white" },
    }).jpeg().toBuffer();
    await expect(storage.preparePostImage({ mimetype: "image/jpeg", buffer: excessive }))
      .rejects.toMatchObject({ status: 400 });
    const tooLarge = Buffer.concat([images.jpeg, Buffer.alloc(storage.MAX_IMAGE_BYTES)]);
    await expect(storage.preparePostImage({ mimetype: "image/jpeg", buffer: tooLarge }))
      .rejects.toMatchObject({ status: 400 });
  });

  test("creates an exclusive private file and safely removes it", async () => {
    const url = storage.newPostImageUrl(postId, "jpg");
    const target = storage.postImagePath(url);
    try {
      await storage.savePostImage(url, images.jpeg);
      expect(await fs.readFile(target)).toEqual(images.jpeg);
      await expect(storage.savePostImage(url, images.png)).rejects.toMatchObject({ code: "EEXIST" });
      expect(await fs.readFile(target)).toEqual(images.jpeg);
      await storage.removePostImage(url);
      await expect(fs.stat(target)).rejects.toMatchObject({ code: "ENOENT" });
      await expect(storage.removePostImage(url)).resolves.toBeUndefined();
    } finally {
      await storage.removePostImage(url);
    }
  });

  test("never resolves a public avatar or traversal path", () => {
    expect(storage.postImagePath("/uploads/avatar.jpg")).toBeNull();
    expect(storage.postImagePath(`/posts/${postId}/images/../../avatar.jpg`)).toBeNull();
  });
});
