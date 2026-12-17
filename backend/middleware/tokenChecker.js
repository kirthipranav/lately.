const JWT = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/user");

// Middleware function to check for valid tokens
async function tokenChecker(req, res, next) {
  let token;
  const authHeader = req.get("Authorization");

  if (authHeader) {
    token = authHeader.slice(7);
  }

  let user_id;
  let user;
  try {
    const payload = JWT.verify(token, process.env.JWT_SECRET);
    user_id = payload.sub;

    if (!user_id) {
      throw new Error("No sub claim in JWT token");
    }

    if (mongoose.isValidObjectId(user_id)) {
      user = await User.findById(user_id).select("tokenVersion").lean();
    }
    if (user && (payload.ver || 0) !== (user.tokenVersion || 0)) {
      throw new Error("Token has been revoked");
    }
  } catch (err) {
    console.log(err);
    return res.status(401).json({ message: "auth error" });
  }

  if (!user) {
    return res.status(401).json({ message: "User not found" });
  }

  const currentVersion = user.tokenVersion || 0;

  // Add the user_id from the payload to the Express req object.
  req.user_id = user_id;
  req.token_version = currentVersion;
  next();
}

module.exports = tokenChecker;
