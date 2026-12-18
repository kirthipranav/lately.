const mongoose = require("mongoose");

const REACTION_EMOJIS = Object.freeze([
  "❤️", "😂", "😍", "🔥", "😮",
  "👍", "😭", "💀", "🥹", "🙌",
  "👀", "🤩", "🫶", "👏", "💯",
]);

const ReactionSchema = new mongoose.Schema({
  post: { type: mongoose.Schema.Types.ObjectId, ref: "Post", required: true },
  user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  emoji: { type: String, enum: REACTION_EMOJIS, required: true },
}, { timestamps: true });

// Each user can have exactly one current reaction on each post.
ReactionSchema.index({ post: 1, user: 1 }, { unique: true });

const Reaction = mongoose.model("Reaction", ReactionSchema);
module.exports = Reaction;
module.exports.REACTION_EMOJIS = REACTION_EMOJIS;
