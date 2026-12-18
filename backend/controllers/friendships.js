const mongoose = require("mongoose");
const Friendship = require("../models/friendship");
const User = require("../models/user");
const { generateToken } = require("../lib/token");
const { avatarUrlOrDefault } = require("../lib/defaultAvatar");

const PUBLIC_USER_FIELDS = "username displayName avatarUrl";
const validId = (value) => typeof value === "string" && /^[a-f0-9]{24}$/i.test(value);

function publicUser(user) {
  return {
    _id: user._id,
    username: user.username,
    displayName: user.displayName,
    avatarUrl: avatarUrlOrDefault(user.avatarUrl),
  };
}

function relationshipSummary(friendship, viewerId) {
  const sent = friendship.requester._id.equals(viewerId);
  const other = sent ? friendship.recipient : friendship.requester;
  if (!other) return null; // An old relationship may reference a deleted user.
  return {
    friendshipId: friendship._id,
    user: publicUser(other),
    friendshipStatus: friendship.status === "accepted" ? "accepted" :
      sent ? "pending_sent" : "pending_received",
    createdAt: friendship.createdAt,
    updatedAt: friendship.updatedAt,
  };
}

function reply(req, res, status, body) {
  return res.status(status).json({ ...body, token: generateToken(req.user_id, req.token_version) });
}

// Keep the same error envelope as the existing protected API. Check the
// authenticated user still exists before listing or modifying relationships.
function handle(action) {
  return async (req, res) => {
    try {
      if (!validId(req.user_id) || !(await User.exists({ _id: req.user_id }))) {
        return res.status(401).json({ message: "User not found" });
      }
      return await action(req, res);
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({ message: "A friendship or request already exists" });
      }
      console.error("Friendship operation failed", error);
      return res.status(500).json({ message: "Could not complete friendship operation" });
    }
  };
}

const sendRequest = handle(async (req, res) => {
  const recipientId = req.body?.recipientId;
  if (!validId(recipientId)) {
    return res.status(400).json({ message: "Invalid recipient ID" });
  }
  if (new mongoose.Types.ObjectId(recipientId).equals(req.user_id)) {
    return res.status(400).json({ message: "You cannot be friends with yourself" });
  }
  const recipient = await User.findById(recipientId).select(PUBLIC_USER_FIELDS).lean();
  if (!recipient) return res.status(404).json({ message: "User not found" });

  // Card 10's unique pair index rejects both same-direction and reverse
  // duplicates, including simultaneous requests. Do not use check-then-insert.
  const friendship = await Friendship.create({ requester: req.user_id, recipient: recipientId });
  return reply(req, res, 201, { friendship: {
    friendshipId: friendship._id,
    user: publicUser(recipient),
    friendshipStatus: "pending_sent",
    createdAt: friendship.createdAt,
    updatedAt: friendship.updatedAt,
  } });
});

async function listRelationships(viewerId, status) {
  const relationships = await Friendship.find({
    status,
    $or: [{ requester: viewerId }, { recipient: viewerId }],
  }).sort({ createdAt: -1, _id: -1 })
    .populate("requester", PUBLIC_USER_FIELDS)
    .populate("recipient", PUBLIC_USER_FIELDS)
    .lean();
  return relationships.filter((relationship) => relationship.requester && relationship.recipient)
    .map((relationship) => relationshipSummary(relationship, viewerId));
}

const listRequests = handle(async (req, res) => {
  const requests = await listRelationships(req.user_id, "pending");
  return reply(req, res, 200, {
    incoming: requests.filter((item) => item.friendshipStatus === "pending_received"),
    outgoing: requests.filter((item) => item.friendshipStatus === "pending_sent"),
  });
});

const listFriends = handle(async (req, res) => {
  const friends = await listRelationships(req.user_id, "accepted");
  return reply(req, res, 200, { friends, friendCount: friends.length });
});

function actionFilter(req, res, status, role) {
  if (!validId(req.params.friendshipId)) {
    res.status(400).json({ message: "Invalid friendship ID" });
    return null;
  }
  const filter = { _id: req.params.friendshipId, status };
  if (role) filter[role] = req.user_id;
  else filter.$or = [{ requester: req.user_id }, { recipient: req.user_id }];
  return filter;
}

function notFound(res) {
  // Same response for a missing ID, wrong state, or wrong actor. This avoids
  // revealing another user's private relationship by probing IDs.
  return res.status(404).json({ message: "Friendship or request not found" });
}

const acceptRequest = handle(async (req, res) => {
  const filter = actionFilter(req, res, "pending", "recipient");
  if (!filter) return;
  // Actor and state are checked atomically, not in a preceding read.
  const friendship = await Friendship.findOneAndUpdate(filter,
    { $set: { status: "accepted" } }, { new: true, runValidators: true });
  if (!friendship) return notFound(res);
  return reply(req, res, 200, { friendshipId: friendship._id, friendshipStatus: "accepted" });
});

function deleteRelationship(status, role) {
  return handle(async (req, res) => {
    const filter = actionFilter(req, res, status, role);
    if (!filter) return;
    const friendship = await Friendship.findOneAndDelete(filter);
    if (!friendship) return notFound(res);
    return reply(req, res, 200, { friendshipId: friendship._id, friendshipStatus: "none" });
  });
}

const rejectRequest = deleteRelationship("pending", "recipient");
const cancelRequest = deleteRelationship("pending", "requester");
const removeFriend = deleteRelationship("accepted");

module.exports = { sendRequest, listRequests, acceptRequest, rejectRequest, cancelRequest, listFriends, removeFriend };
