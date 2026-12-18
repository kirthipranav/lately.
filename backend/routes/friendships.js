const express = require("express");
const FriendsController = require("../controllers/friendships");

const router = express.Router();
router.get("/", FriendsController.listFriends);
router.get("/requests", FriendsController.listRequests);
router.post("/requests", FriendsController.sendRequest);
router.patch("/requests/:friendshipId/accept", FriendsController.acceptRequest);
router.delete("/requests/:friendshipId/reject", FriendsController.rejectRequest);
router.delete("/requests/:friendshipId/cancel", FriendsController.cancelRequest);
router.delete("/:friendshipId", FriendsController.removeFriend);

module.exports = router;
