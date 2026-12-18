const express = require("express");
const router = express.Router();

const PostsController = require("../controllers/posts");
const CommentsController = require("../controllers/comments");
const ReactionsController = require("../controllers/reactions");
const requirePostInteractionAccess = require("../middleware/postInteractionAccess");
const handleImageUpload = require("../middleware/uploadPhoto");

router.get("/", PostsController.getAllPosts);
router.post("/", handleImageUpload, PostsController.createPost);
router.get("/:postId/comments", requirePostInteractionAccess, CommentsController.getComments);
router.post("/:postId/comments", requirePostInteractionAccess, CommentsController.createComment);
router.delete("/:postId/comments/:commentId", requirePostInteractionAccess, CommentsController.deleteComment);
router.get("/:postId/reactions", requirePostInteractionAccess, ReactionsController.getReactions);
router.put("/:postId/reactions", requirePostInteractionAccess, ReactionsController.putReaction);
router.delete("/:postId/reactions", requirePostInteractionAccess, ReactionsController.deleteReaction);
router.post("/:postId/vote", PostsController.createVote)



module.exports = router;
