const Friendship = require("../models/friendship");

function acceptedFilter(userId) {
  return {
    status: "accepted",
    $or: [{ requester: userId }, { recipient: userId }],
  };
}

// Return IDs rather than user documents so callers can use them directly in
// a MongoDB $in query without exposing any private user fields.
async function getAcceptedFriendIds(userId) {
  const friendships = await Friendship.find(acceptedFilter(userId))
    .select("requester recipient").lean();
  return friendships.map(({ requester, recipient }) =>
    requester.equals(userId) ? recipient : requester);
}

async function countAcceptedFriends(userId) {
  return Friendship.countDocuments(acceptedFilter(userId));
}

// Direction is relative to the viewer, not the profile owner.
async function getFriendshipStatus(viewerId, otherId) {
  const pairKey = Friendship.pairKeyFor(viewerId, otherId);
  const [first, second] = pairKey.split(":");
  if (first === second) return "self";

  const friendship = await Friendship.findOne({ pairKey })
    .select("requester status").lean();
  if (!friendship) return "none";
  if (friendship.status === "accepted") return "accepted";
  return friendship.requester.equals(viewerId) ? "pending_sent" : "pending_received";
}

module.exports = { getAcceptedFriendIds, countAcceptedFriends, getFriendshipStatus };
