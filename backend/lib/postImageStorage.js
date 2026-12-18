const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const sharp = require("sharp");
const { validSignature } = require("./avatarStorage");

// Keep using the existing persistent uploads volume. app.js only serves
// registered avatar filenames, never this subdirectory.
const privatePostsDir = path.join(__dirname, "../uploads/private-posts");
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 20_000_000;
const FORMATS = {
  "image/jpeg": { format: "jpeg", extension: "jpg" },
  "image/png": { format: "png", extension: "png" },
  "image/webp": { format: "webp", extension: "webp" },
};

function badImage(message) {
  return Object.assign(new Error(message), { status: 400 });
}

// Decode AND re-encode each image. This strips embedded metadata (e.g.
// location), rejects corrupt/truncated images and defeats MIME spoofing.
async function preparePostImage(file) {
  const type = FORMATS[file.mimetype];
  if (!type || !validSignature(file.buffer, file.mimetype)) {
    throw badImage("Invalid image content");
  }
  if (file.buffer.length > MAX_IMAGE_BYTES) {
    throw badImage("File size exceeds the 5 MB limit.");
  }
  let buffer;
  try {
    const image = sharp(file.buffer, {
      failOn: "warning",
      limitInputPixels: MAX_IMAGE_PIXELS,
    });
    const metadata = await image.metadata();
    if (metadata.format !== type.format || (metadata.pages || 1) !== 1) {
      throw new Error("Unexpected format or animated image");
    }
    // Honour EXIF orientation before dropping EXIF.
    buffer = await image.rotate().toFormat(type.format).toBuffer();
  } catch {
    throw badImage("Invalid image content or unsupported image dimensions");
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw badImage("Processed image exceeds the 5 MB limit.");
  }
  return { buffer, extension: type.extension };
}

function newPostImageUrl(postId, extension) {
  return `/posts/${postId}/images/${randomUUID()}.${extension}`;
}

function postImagePath(url) {
  if (typeof url !== "string" ||
      !/^\/posts\/[0-9a-f]{24}\/images\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(url)) {
    return null;
  }
  return path.join(privatePostsDir, path.basename(url));
}

async function removePostImage(url) {
  const target = postImagePath(url);
  if (!target) return;
  try {
    await fs.unlink(target);
  } catch (err) {
    if (err.code !== "ENOENT") console.error("Could not remove post image", err);
  }
}

async function savePostImage(url, buffer) {
  const target = postImagePath(url);
  if (!target) throw new Error("Invalid post image path");
  await fs.mkdir(privatePostsDir, { recursive: true, mode: 0o700 });
  // Never overwrite an existing file.
  const handle = await fs.open(target, "wx", 0o600);
  try {
    await handle.writeFile(buffer);
    await handle.close();
  } catch (err) {
    await handle.close().catch(() => {});
    await removePostImage(url);
    throw err;
  }
}

module.exports = {
  privatePostsDir, MAX_IMAGE_BYTES, FORMATS,
  preparePostImage, newPostImageUrl, postImagePath, savePostImage, removePostImage,
};
