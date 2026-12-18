const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const uploadsDir = path.join(__dirname, "../uploads");
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// Check actual file bytes, not only the client's declared MIME type.
// A signature check is not a full image decoder.
function validSignature(bytes, mime) {
  if (!Buffer.isBuffer(bytes)) return false;
  if (mime === "image/jpeg") return bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"));
  if (mime === "image/png") return bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  if (mime === "image/webp") return bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP";
  return false;
}

// Accept only direct upload filenames, including legacy timestamp names.
function filePath(url) {
  if (typeof url !== "string" || !/^\/uploads\/[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(url)) return null;
  return path.join(uploadsDir, path.basename(url));
}

async function removeAvatarFile(url) {
  const target = filePath(url);
  if (!target) return;
  try {
    await fs.unlink(target);
  } catch (err) {
    if (err.code !== "ENOENT") console.error("Could not remove avatar file", err);
  }
}

async function saveAvatar(file) {
  if (!validSignature(file.buffer, file.mimetype)) {
    const err = new Error("Invalid image content");
    err.status = 400;
    throw err;
  }
  const url = `/uploads/${randomUUID()}.${EXTENSIONS[file.mimetype]}`;
  const target = filePath(url);
  await fs.mkdir(uploadsDir, { recursive: true });
  const handle = await fs.open(target, "wx");
  try {
    await handle.writeFile(file.buffer);
    await handle.close();
  } catch (err) {
    await handle.close().catch(() => {});
    await removeAvatarFile(url);
    throw err;
  }
  return url;
}

module.exports = { validSignature, saveAvatar, removeAvatarFile };
