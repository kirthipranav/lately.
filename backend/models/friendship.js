const mongoose = require("mongoose");
const { ObjectId } = mongoose.Schema.Types;

// Both A -> B and B -> A produce the same key. Keep the original
// direction separately so only the recipient can accept a request (card 11).
function pairKeyFor(first, second) {
  if (![first, second].every((id) => mongoose.isObjectIdOrHexString(id))) {
    throw new TypeError("Invalid user ID");
  }
  return [first, second]
    .map((id) => new mongoose.Types.ObjectId(id).toHexString())
    .sort()
    .join(":");
}

const FriendshipSchema = new mongoose.Schema({
  requester: { type: ObjectId, ref: "User", required: true, immutable: true },
  recipient: { type: ObjectId, ref: "User", required: true, immutable: true },
  pairKey: { type: String, required: true, immutable: true, select: false },
  status: {
    type: String,
    enum: ["pending", "accepted"],
    default: "pending",
    required: true,
  },
}, { timestamps: true });

FriendshipSchema.pre("validate", function () {
  if (!this.requester || !this.recipient) return;
  if (this.requester.equals(this.recipient)) {
    this.invalidate("recipient", "You cannot be friends with yourself");
    return;
  }
  // Derive the key instead of trusting a supplied value. Existing documents
  // may have the key excluded by default, so do not rewrite immutable fields.
  if (this.isNew) this.pairKey = pairKeyFor(this.requester, this.recipient);
});

FriendshipSchema.index({ pairKey: 1 }, { unique: true });
FriendshipSchema.index({ requester: 1, status: 1 });
FriendshipSchema.index({ recipient: 1, status: 1 });
FriendshipSchema.statics.pairKeyFor = pairKeyFor;

module.exports = mongoose.model("Friendship", FriendshipSchema);
