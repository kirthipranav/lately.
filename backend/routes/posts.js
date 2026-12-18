const express = require("express");
const router = express.Router();

const PostsController = require("../controllers/posts");
const CommentsController = require("../controllers/comments");
const uploadPostPhotos = require("../middleware/uploadPostPhotos");

router.get("/", PostsController.getAllPosts);
router.post("/", uploadPostPhotos, PostsController.createPost);
router.get("/:postId/images/:filename", PostsController.getPostImage);
router.post("/:postId/comments", CommentsController.createComment);
router.post("/:postId/vote", PostsController.createVote)



module.exports = router;
