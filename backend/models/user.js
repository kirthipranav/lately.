const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const UserSchema = new mongoose.Schema({
  email: { type: String, required: [true, "Please enter an email address"] },
  username: {
    type: String,
    required: [true, "Please enter a username"],
    maxLength: [30, "Your username must be under 30 characters"],
    match: [/^\w+$/, 'Username can only contain letters, numbers, and underscores.']
  },
  password: { type: String, required: [true, "Please enter a password"] },
  avatar: {
    type: String,
    required: [true, "Please choose an avatar"],
    maxLength: [8, "Avatar must be a single emoji"],
  },
  displayName: {
    type: String,
    trim: true,
    maxLength: [50, "Your display name must be 50 characters or fewer"]
  },
  bio: {
    type: String, 
    trim: true,
    maxLength: [160, "Your bio must be 160 characters or fewer"]
  },
  avatarUrl: {
    type: String
  },
  followerCount: {
    type: Number,
    default: 0,
    min: [0, "followerCount cannot be negative"]
  },
  followingCount: {
    type: Number,
    default: 0,
    min: [0, "followingCount cannot be negative"]
  }
});

UserSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  this.password = await bcrypt.hash(this.password, 10);
});

UserSchema.methods.checkPassword = function (candidate) {
  if (typeof candidate !== "string") return Promise.resolve(false);
  return bcrypt.compare(candidate, this.password);
};

const User = mongoose.model("User", UserSchema);

module.exports = User;
