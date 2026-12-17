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

// Direction is relative to the viewer, not the profile owner. Include the
// relationship ID so the viewer can act directly from the profile.
async function getFriendshipDetails(viewerId, otherId) {
  const pairKey = Friendship.pairKeyFor(viewerId, otherId);
  const [first, second] = pairKey.split(":");
  if (first === second) {
    return { friendshipId: null, friendshipStatus: "self" };
  }

  const friendship = await Friendship.findOne({ pairKey })
    .select("_id requester status").lean();
  if (!friendship) {
    return { friendshipId: null, friendshipStatus: "none" };
  }

  return {
    friendshipId: friendship._id,
    friendshipStatus: friendship.status === "accepted" ? "accepted" :
      friendship.requester.equals(viewerId) ? "pending_sent" : "pending_received",
  };
}

// Preserve the existing string-returning helper for search and other callers.
async function getFriendshipStatus(viewerId, otherId) {
  return (await getFriendshipDetails(viewerId, otherId)).friendshipStatus;
}

module.exports = {
  getAcceptedFriendIds, countAcceptedFriends, getFriendshipStatus, getFriendshipDetails,
};
