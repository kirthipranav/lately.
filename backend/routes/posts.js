const express = require("express");
const router = express.Router();

const PostsController = require("../controllers/posts");
const CommentsController = require("../controllers/comments");
const handleImageUpload = require("../middleware/uploadPhoto");

router.get("/", PostsController.getAllPosts);
router.post("/", handleImageUpload, PostsController.createPost);
router.post("/:postId/comments", CommentsController.createComment);
router.post("/:postId/vote", PostsController.createVote)



module.exports = router;
