const multer = require("multer");
const { MAX_IMAGE_BYTES, FORMATS } = require("../lib/postImageStorage");

// Nothing is written to disk until BOTH files and the post fields pass
// validation. Two files of <= 5 MB each cap the combined image bytes at 10 MB.
// Limit text parts as well, so large multipart text cannot bypass the cap.
const upload = multer({
  storage: multer.memoryStorage(),
  fileFilter: (_req, file, cb) => {
    if (!Object.hasOwn(FORMATS, file.mimetype)) {
      return cb(new Error("Invalid file type. Only JPEG, PNG, and WebP are allowed."));
    }
    cb(null, true);
  },
  limits: {
    fileSize: MAX_IMAGE_BYTES,
    files: 2,
    fields: 3,
    parts: 6,
    fieldSize: 16 * 1024,
    fieldNameSize: 64,
  },
}).fields([
  { name: "frontImage", maxCount: 1 },
  { name: "backImage", maxCount: 1 },
]);

function uploadPostPhotos(req, res, next) {
  if (!req.is("multipart/form-data")) {
    return res.status(400).json({ message: "Use multipart/form-data with frontImage and backImage." });
  }
  upload(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ message: "File size exceeds the 5 MB limit." });
      }
      if (err instanceof multer.MulterError) {
        return res.status(400).json({ message: "Invalid multipart upload. Send one frontImage and one backImage." });
      }
      return res.status(400).json({ message: err.message });
    }
    if (!req.files?.frontImage?.[0] || !req.files?.backImage?.[0]) {
      return res.status(400).json({ message: "Both frontImage and backImage are required." });
    }
    next();
  });
}

module.exports = uploadPostPhotos;
