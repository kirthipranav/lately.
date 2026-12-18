const Reaction = require("../models/reaction");
const { generateToken } = require("../lib/token");
const { getReactionSummary } = require("../lib/postInteractions");

async function respondWithSummary(req, res, message) {
  return res.status(200).json({
    ...(message ? { message } : {}),
    ...await getReactionSummary(req.interactionPost._id, req.user_id),
    token: generateToken(req.user_id, req.token_version),
  });
}

function getReactionOptions(req, res) {
  return res.status(200).json({
    emojis: Reaction.REACTION_EMOJIS,
    token: generateToken(req.user_id, req.token_version),
  });
}

async function getReactions(req, res) {
  try {
    return await respondWithSummary(req, res);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Could not load reactions." });
  }
}

async function putReaction(req, res) {
  try {
    const emoji = req.body?.emoji;
    if (!Reaction.REACTION_EMOJIS.includes(emoji)) {
      return res.status(400).json({ message: "Choose a supported reaction emoji." });
    }

    await Reaction.init();
    const filter = { post: req.interactionPost._id, user: req.user_id };
    const update = { $set: { emoji } };
    // The unique index prevents duplicates even if two requests arrive at once.
    // Retry duplicate-key races with other upserts.
    for (let attempt = 0; ; attempt++) {
      try {
        await Reaction.findOneAndUpdate(filter, update, {
          upsert: true, new: true, runValidators: true,
        });
        break;
      } catch (err) {
        if (err.code !== 11000 || attempt >= 2) throw err;
      }
    }
    return await respondWithSummary(req, res, "Reaction saved");
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Could not save reaction." });
  }
}

async function deleteReaction(req, res) {
  try {
    await Reaction.deleteOne({ post: req.interactionPost._id, user: req.user_id });
    return await respondWithSummary(req, res, "Reaction removed");
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Could not remove reaction." });
  }
}

module.exports = { getReactionOptions, getReactions, putReaction, deleteReaction };
