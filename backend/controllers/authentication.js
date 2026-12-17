const { avatarUrlOrDefault } = require("../lib/defaultAvatar");
const User = require("../models/user");
const { generateToken } = require("../lib/token");

async function createToken(req, res) {
  const email = req.body.email;
  const password = req.body.password;

  const user = await User.findOne({ email: email });
  if (!user) {
    console.log("Auth Error: User not found");
    res.status(401).json({ message: "User not found" });
  } else if (!(await user.checkPassword(password))) {
    console.log("Auth Error: Passwords do not match");
    res.status(401).json({ message: "Password incorrect" });
  } else {
    const token = generateToken(user.id, user.tokenVersion);
    res.status(201).json({
      token: token,
      username: user.username,

      avatarUrl: avatarUrlOrDefault(user.avatarUrl),
      message: "OK",
    });
  }
}

async function deleteToken(req, res) {
  const result = await User.updateOne(
    { _id: req.user_id },
    { $inc: { tokenVersion: 1 } }
  );
  if (result.matchedCount === 0) {
    return res.status(401).json({ message: "User not found" });
  }
  res.status(200).json({ message: "Logged out" });
}

const AuthenticationController = {
  createToken: createToken,
  deleteToken: deleteToken,
};

module.exports = AuthenticationController;
