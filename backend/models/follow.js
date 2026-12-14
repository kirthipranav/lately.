const mongoose = require("mongoose");

const FollowSchema = new mongoose.Schema({
  followerId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  followeeId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  createdAt: { type: Date, default: Date.now },
});

// A user can follow another user only once
FollowSchema.index({ followerId: 1, followeeId: 1 }, { unique: true });

const Follow = mongoose.model("Follow", FollowSchema);
module.exports = Follow;