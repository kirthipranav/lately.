const User = require("../models/user");
const { generateToken } = require("../lib/token");
const Post = require("../models/post");
const { saveAvatar, removeAvatarFile } = require("../lib/avatarStorage");
const Follow = require("../models/follow");

async function create(req, res) {
  const email = req.body.email;
  const password = req.body.password;
  const username = req.body.username;
  const avatar = req.body.avatar;

  const existingUser = await User.findOne({
    $or: [
      { email: email },
      { username: username }
    ]
  });

  if (existingUser) {
    res.status(400).json({ message: "That email or username is already taken." });
    return;
  }

  const user = new User({ email, password, username, avatar });
  user
    .save()
    .then((user) => {
      console.log("User created, id:", user._id.toString());
      res.status(201).json({ message: "OK" });
    })
    .catch((err) => {
      console.error(err);
      const firstError = err.errors && Object.values(err.errors)[0];
      const message = firstError ? firstError.message : "Could not sign up. Please try again.";
      res.status(400).json({ message });
    });
}

async function getProfile(req, res) {
  try {
    const user = await User.findOne({
      username: req.params.username,
    }).select(
      "username displayName bio avatarUrl avatar followerCount followingCount"
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Does the logged-in viewer follow this user? (Never true for yourself,
    // because following yourself is rejected.)
    const followedByMe = await Follow.exists({
      followerId: req.user_id,
      followeeId: user._id,
    });

    const newToken = generateToken(req.user_id);
    res.status(200).json({
      user: {
        _id: user._id,
        username: user.username,
        displayName: user.displayName,
        bio: user.bio,
        avatarUrl: user.avatarUrl,
        avatar: user.avatar,
        joinedAt: user._id.getTimestamp(),
        followerCount: user.followerCount || 0,
        followingCount: user.followingCount || 0,
        followedByMe: Boolean(followedByMe),
      },
      token: newToken,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load profile." });
  }
}

async function getPosts(req, res) {
  try {
    const user = await User.findOne({ username: req.params.username }).select(
      "_id"
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const posts = await Post.find({ author: user._id })
      .sort({ createdAt: -1 })
      .populate("author", "username displayName avatar avatarUrl")
      .populate({
        path: "comments",
        populate: { path: "author", select: "username displayName avatar avatarUrl" },
      })
  
      .lean();


    const newToken = generateToken(req.user_id);
    res.status(200).json({
      posts: posts,
      token: newToken,
      user_id: req.user_id,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load posts." });
  }
}

async function updateMe(req, res) {
  let newAvatarUrl;
  let committed = false;
  try {
    let user = await User.findById(req.user_id);
    if (!user) {
      return res.status(401).json({ message: "User not found" });
    }

    const previousAvatarUrl = user.avatarUrl;
    const body = req.body || {};
    const removeAvatar = body.removeAvatar === true || body.removeAvatar === "true";
    const changes = {};

    // Keep the existing API: username, email, password and avatarUrl cannot
    // be edited directly. Reject non-string values before Mongoose casts them.
    for (const field of ["displayName", "bio"]) {
      if (body[field] !== undefined) {
        if (typeof body[field] !== "string") {
          return res.status(400).json({ message: `${field} must be a string` });
        }
        changes[field] = body[field].trim();
      }
    }

    // Validate the existing schema limits before writing any file.
    user.set(changes);
    await user.validate(Object.keys(changes));

    if (req.file) {
      newAvatarUrl = await saveAvatar(req.file);
      changes.avatarUrl = newAvatarUrl;
    }

    const update = {};
    if (Object.keys(changes).length) update.$set = changes;
    if (removeAvatar && !req.file) update.$unset = { avatarUrl: 1 };

    if (Object.keys(update).length) {
      const filter = { _id: user._id };
      // Compare-and-set: two overlapping avatar changes cannot both replace
      // the same old reference and leave one new file orphaned.
      if (req.file || removeAvatar) {
        filter.avatarUrl = previousAvatarUrl === undefined
          ? { $exists: false } : previousAvatarUrl;
      }
      user = await User.findOneAndUpdate(filter, update, {
        new: true,
        runValidators: true,
      });
      if (!user) {
        await removeAvatarFile(newAvatarUrl);
        return res.status(409).json({ message: "Profile changed. Please try again." });
      }
      committed = true;
    }

    // Only remove the old image after the new database reference is saved.
    if (req.file || removeAvatar) await removeAvatarFile(previousAvatarUrl);

    const newToken = generateToken(req.user_id);
    res.status(200).json({
      user: {
        _id: user._id,
        username: user.username,
        displayName: user.displayName,
        bio: user.bio,
        avatarUrl: user.avatarUrl,
        avatar: user.avatar,
        joinedAt: user._id.getTimestamp(),
      },
      token: newToken,
    });
  } catch (err) {
    if (!committed) await removeAvatarFile(newAvatarUrl);
    if (err.status === 400) return res.status(400).json({ message: err.message });
    if (err.name === "ValidationError") {
      const firstError = Object.values(err.errors)[0];
      return res.status(400).json({ message: firstError.message });
    }
    console.error(err);
    res.status(500).json({ message: "Could not update profile." });
  }
}

const UsersController = {
  create: create,
  getProfile: getProfile,
  getPosts: getPosts,
  updateMe: updateMe,
};

module.exports = UsersController;
