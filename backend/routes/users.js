const express = require("express");

const UsersController = require("../controllers/users");
const tokenChecker = require("../middleware/tokenChecker");
const { avatarUpload } = require("../middleware/uploadPhoto");

const router = express.Router();

router.post("/", UsersController.create);
router.get("/search", tokenChecker, UsersController.searchUsers);
router.get("/:username", tokenChecker, UsersController.getProfile);
router.get("/:username/posts", tokenChecker, UsersController.getPosts);
router.patch("/me", tokenChecker, avatarUpload, UsersController.updateMe);

module.exports = router;
