const multer = require("multer");
const path = require("path");
const fs = require("fs");

// Make sure the /uploads directory exists at the root of the backend
const uploadDir = path.join(__dirname, "../uploads");
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// The only types accepted. The saved file's extension comes from this list,
// never from the uploaded file's own name.
const EXTENSIONS = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    // A unique name so two users uploading "photo.jpg" don't overwrite each other
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
    cb(null, `${uniqueSuffix}${EXTENSIONS[file.mimetype]}`);
  },
});

// Reject unsupported file types immediately
const fileFilter = (req, file, cb) => {
  if (EXTENSIONS[file.mimetype]) {
    cb(null, true);
  } else {
    cb(new Error("Invalid file type. Only JPEG, PNG, and WebP are allowed."), false);
  }
};

// Builds a middleware that accepts one "image" file up to the given size
function createImageUpload(maxMegabytes, uploadStorage = storage) {
  const upload = multer({
    storage: uploadStorage,
    fileFilter,
    limits: { fileSize: maxMegabytes * 1024 * 1024 },
  });

  // Wrapper that turns Multer errors into a 400 response
  return function handleImageUpload(req, res, next) {
    upload.single("image")(req, res, (err) => {
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
        return res
          .status(400)
          .json({ message: `File size exceeds the ${maxMegabytes} MB limit.` });
      }
      if (err) {
        return res.status(400).json({ message: err.message });
      }
      next();
    });
  };
}

// The default export is still the 5 MB post upload, so existing routes
// keep working exactly as before.
module.exports = createImageUpload(5);
// Keep avatar bytes in memory (at most 2 MB) until validated and saved.
module.exports.avatarUpload = createImageUpload(2, multer.memoryStorage());