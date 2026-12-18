const { DEFAULT_AVATAR_URL, avatarUrlOrDefault, withPostAvatars } = require("../lib/defaultAvatar");
const User = require("../models/user");
const { generateToken } = require("../lib/token");
const Post = require("../models/post");
const { saveAvatar, removeAvatarFile } = require("../lib/avatarStorage");
const { countAcceptedFriends, getFriendshipDetails } = require("../lib/friendships");

async function create(req, res) {
  const email = req.body.email;
  const password = req.body.password;
  const username = req.body.username;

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

  const user = new User({ email, password, username });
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
      "username displayName bio avatarUrl"
    );

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const [friendCount, friendship] = await Promise.all([
      countAcceptedFriends(user._id),
      getFriendshipDetails(req.user_id, user._id),
    ]);

    const newToken = generateToken(req.user_id, req.token_version);
    res.status(200).json({
      user: {
        _id: user._id,
        username: user.username,
        displayName: user.displayName,
        bio: user.bio,
        avatarUrl: avatarUrlOrDefault(user.avatarUrl),
        joinedAt: user._id.getTimestamp(),
        friendCount,
        ...friendship,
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
      .populate("author", "username displayName avatarUrl")
      .populate({
        path: "comments",
        populate: { path: "author", select: "username displayName avatarUrl" },
      })
  
      .lean();


    const newToken = generateToken(req.user_id, req.token_version);
    res.status(200).json({
      posts: posts.map(withPostAvatars),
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

    if (removeAvatar && !req.file) changes.avatarUrl = DEFAULT_AVATAR_URL;

    const update = {};
    if (Object.keys(changes).length) update.$set = changes;

    if (Object.keys(update).length) {
      const filter = { _id: user._id };
      // Compare-and-set: two overlapping avatar changes cannot both replace
      // the same old reference and leave one new file orphaned.
      if (req.file || removeAvatar) {
        filter.avatarUrl = previousAvatarUrl === DEFAULT_AVATAR_URL
          ? { $in: [DEFAULT_AVATAR_URL, null] }
          : previousAvatarUrl === undefined ? { $exists: false } : previousAvatarUrl;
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

    const newToken = generateToken(req.user_id, req.token_version);
    res.status(200).json({
      user: {
        _id: user._id,
        username: user.username,
        displayName: user.displayName,
        bio: user.bio,
        avatarUrl: avatarUrlOrDefault(user.avatarUrl),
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

// Find up to 10 username prefix matches, relative to the authenticated viewer.
async function searchUsers(req, res) {
  try {
    const searchInput = req.query.username;
    if (searchInput === undefined || searchInput === "") {
      return res.status(400).json({ message: "Please enter a search" });
    }

    // Only username characters are permitted, so no regex operators can enter
    // the query. Reject arrays, objects, whitespace and trailing newlines too.
    if (typeof searchInput !== "string" || searchInput.length > 30 ||
        searchInput.length < 1 || /[^\w]/.test(searchInput)) {
      return res.status(400).json({ message: "Please enter a valid search input" });
    }

    const users = await User.find({
      username: { $regex: "^" + searchInput, $options: "i" },
      _id: { $ne: req.user_id },
    })
      .select("_id username displayName avatarUrl")
      .sort({ username: 1, _id: 1 })
      .limit(10)
      .lean();

    // Reuse the profile's relationship contract, including the friendship ID
    // needed to accept/cancel/remove a relationship without another lookup.
    const usersWithStatus = await Promise.all(users.map(async user => ({
      _id: user._id,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: avatarUrlOrDefault(user.avatarUrl),
      ...await getFriendshipDetails(req.user_id, user._id),
    })));

    return res.status(200).json({
      users: usersWithStatus,
      token: generateToken(req.user_id, req.token_version),
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ message: "Could not search user." });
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
