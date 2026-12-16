const express = require("express");

const UsersController = require("../controllers/users");
const tokenChecker = require("../middleware/tokenChecker");
const { avatarUpload } = require("../middleware/uploadPhoto");
const FollowsController = require("../controllers/follows");

const router = express.Router();

router.post("/", UsersController.create);
router.get("/:search", tokenChecker, UsersController.searchUsers)
router.get("/:username", tokenChecker, UsersController.getProfile);
router.get("/:username/posts", tokenChecker, UsersController.getPosts);
router.patch("/me", tokenChecker, avatarUpload, UsersController.updateMe);
router.post("/:id/follow", tokenChecker, FollowsController.followUser);
router.delete("/:id/follow", tokenChecker, FollowsController.unfollowUser);

module.exports = router;
