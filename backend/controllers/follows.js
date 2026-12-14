const mongoose = require("mongoose");

const Follow = require("../models/follow");
const User = require("../models/user");
const { generateToken } = require("../lib/token");

// POST /users/:id/follow
async function followUser(req, res) {
  try {
    const followeeId = req.params.id;

    if (!mongoose.isValidObjectId(followeeId)) {
      return res.status(404).json({ message: "User not found" });
    }

    const [follower, followee] = await Promise.all([
      User.findById(req.user_id).select("_id"),
      User.findById(followeeId).select("_id"),
    ]);

    if (!follower) {
      return res.status(401).json({ message: "User not found" });
    }
    if (!followee) {
      return res.status(404).json({ message: "User not found" });
    }
    if (followee._id.equals(follower._id)) {
      return res.status(400).json({ message: "You cannot follow yourself" });
    }

    // The unique index rejects a second follow (error code 11000), so counts
    // below are only changed when a follow was really created.
    try {
      await Follow.create({ followerId: follower._id, followeeId: followee._id });
    } catch (err) {
      if (err.code === 11000) {
        return res.status(409).json({ message: "Already following this user" });
      }
      throw err;
    }

    const [updatedFollowee] = await Promise.all([
      User.findByIdAndUpdate(
        followee._id,
        { $inc: { followerCount: 1 } },
        { new: true }
      ),
      User.updateOne({ _id: follower._id }, { $inc: { followingCount: 1 } }),
    ]);

    res.status(201).json({
      followerCount: updatedFollowee.followerCount || 0,
      followingCount: updatedFollowee.followingCount || 0,
      followedByMe: true,
      token: generateToken(req.user_id),
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: err.message });
  }
}

// DELETE /users/:id/follow
async function unfollowUser(req, res) {
  try {
    const followeeId = req.params.id;

    if (!mongoose.isValidObjectId(followeeId)) {
      return res.status(404).json({ message: "User not found" });
    }

    // Only decrement when a follow was really removed, so counts never go
    // negative and a repeated request changes nothing.
    const removed = await Follow.findOneAndDelete({
      followerId: req.user_id,
      followeeId: followeeId,
    });
    if (!removed) {
      return res.status(404).json({ message: "Not following this user" });
    }

    const [updatedFollowee] = await Promise.all([
      User.findByIdAndUpdate(
        followeeId,
        { $inc: { followerCount: -1 } },
        { new: true }
      ),
      User.updateOne({ _id: req.user_id }, { $inc: { followingCount: -1 } }),
    ]);

    res.status(200).json({
      followerCount: updatedFollowee?.followerCount || 0,
      followingCount: updatedFollowee?.followingCount || 0,
      followedByMe: false,
      token: generateToken(req.user_id),
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: err.message });
  }
}

const FollowsController = {
  followUser: followUser,
  unfollowUser: unfollowUser,
};

module.exports = FollowsController;