const User = require("../models/user");
const { generateToken } = require("../lib/token");
const Post = require("../models/post");
const fs = require("fs");
const path = require("path");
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

const uploadsDir = path.join(__dirname, "../uploads");

// Deletes a file from the uploads folder. Takes a file name or a stored
// "/uploads/..." path. It never throws, because a missing file is fine.
async function deleteUpload(fileName) {
  if (!fileName) return;
  // basename keeps a stored value like "../../x" from escaping the folder
  await fs.promises
    .unlink(path.join(uploadsDir, path.basename(fileName)))
    .catch(() => {});
}

async function updateMe(req, res) {
  try {
    const user = await User.findById(req.user_id);
    if (!user) {
      await deleteUpload(req.file?.filename);
      return res.status(401).json({ message: "User not found" });
    }

    const previousAvatarUrl = user.avatarUrl;
    // Multipart forms send "true" as text; JSON sends a real boolean.
    const removeAvatar =
      req.body.removeAvatar === true || req.body.removeAvatar === "true";

    // Only these fields can be edited through this endpoint.
    const editableFields = ["displayName", "bio"];
    editableFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        user[field] = req.body[field];
      }
    });

    if (req.file) {
      user.avatarUrl = `/uploads/${req.file.filename}`;
    } else if (removeAvatar) {
      user.avatarUrl = undefined;
    }

    try {
      await user.save();
    } catch (saveError) {
      // The new file was already written, so don't leave it behind.
      await deleteUpload(req.file?.filename);
      throw saveError;
    }

    // The old avatar file is no longer used once it is replaced or removed.
    if (
      (req.file || removeAvatar) &&
      previousAvatarUrl?.startsWith("/uploads/")
    ) {
      await deleteUpload(previousAvatarUrl);
    }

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
    if (err.name === "ValidationError") {
      const firstError = Object.values(err.errors)[0];
      return res.status(400).json({ message: firstError.message });
    }
    console.error(err);
    res.status(500).json({ message: "Could not update profile." });
  }
}

//Search user function to be called each time search text changes returning all users with a partial match 
async function searchUsers(req, res) {
  try {
    const searchInput = req.query.username
    if (! searchInput) {
      return res.status(400).json({message: "Please enter a search"})
    }

    //entry validation matching user model
    if (typeof searchInput !== "string" || !/^\w{1,30}$/.test(searchInput)) {
      return res.status(400).json({ message: "Please enter a valid search input" });
    }

    // finds up to 10 users starting with input, ignoring case, excluding self
    const users = await User.find({
      username: { $regex: "^" + searchInput, $options: "i" },
      _id: { $ne: req.user_id },
    })
      .select("username displayName avatar avatarUrl")
      .limit(10)
      .lean();

    const newToken = generateToken(req.user_id);
    res.status(200).json({
      users: users,
      token: newToken,
    });

    
    
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not search user." });
  }
}
const UsersController = {
  create: create,
  getProfile: getProfile,
  getPosts: getPosts,
  updateMe: updateMe,
  searchUsers: searchUsers,
};

module.exports = UsersController;
