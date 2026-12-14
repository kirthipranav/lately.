const express = require("express");
const router = express.Router();

const PostsController = require("../controllers/posts");
const CommentsController = require("../controllers/comments");
const handleImageUpload = require("../middleware/uploadPhoto");
const { tagMiddleware } = require("../middleware/extractHashTags");
const tokenChecker = require("../middleware/tokenChecker");

router.get("/", PostsController.getAllPosts);
router.post("/", handleImageUpload, tagMiddleware, PostsController.createPost);
router.post("/:postId/comments", CommentsController.createComment);
router.post("/:postId/vote", PostsController.createVote)

// Like & Dislike endpoints
router.post("/:id/likes", tokenChecker, PostsController.likePost);
router.delete("/:id/likes", tokenChecker, PostsController.unlikePost);
router.post("/:id/dislikes", tokenChecker, PostsController.dislikePost);
router.delete("/:id/dislikes", tokenChecker, PostsController.undislikePost);

module.exports = router;
