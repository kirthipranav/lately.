const { withDefaultAvatar } = require("../lib/defaultAvatar");
const { withPostInteractions } = require("../lib/postInteractions");
const Post = require("../models/post");
const { generateToken } = require("../lib/token");
const User = require("../models/user");
const mongoose = require("mongoose");
const path = require("node:path");
const imageStorage = require("../lib/postImageStorage");
const { isLateFor } = require("../lib/dailyEvent");

const DUPLICATE_POST_MESSAGE = "You have already posted for this event.";


async function getAllPosts(req, res) {
  try {
    const posts = await Post.find()
      .sort({ createdAt: -1 })
      .populate("author", "username displayName avatarUrl")
      .lean();

    const token = generateToken(req.user_id, req.token_version);
    res.status(200).json({
      posts: await withPostInteractions(posts, req.user_id),
      token,
      user_id: req.user_id,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Could not load posts." });
  }
}

async function createPost(req, res) {
  const savedImages = [];
  let committed = false;
  try {
    const currentUser = await User.findById(req.user_id);
    if (!currentUser) {
      return res.status(401).json({ message: "User not found" });
    }

    const dailyEvent = req.dailyEvent;
    if (await Post.exists({ author: currentUser._id, dailyEvent: dailyEvent._id })) {
      return res.status(409).json({ message: DUPLICATE_POST_MESSAGE });
    }

    const body = req.body || {};
    // Accept the new caption field or the old content field, but not both.
    // Keep the existing response name (content).
    if (body.caption !== undefined && body.content !== undefined) {
      return res.status(400).json({ message: "Send caption or content, not both." });
    }
    const content = body.caption ?? body.content ?? "";
    if (typeof content !== "string" || content.length > 300) {
      return res.status(400).json({ message: "Caption must be a string of at most 300 characters." });
    }

    // Preserve existing poll behaviour until the feature-removal work lands.
    let poll = body.poll;
    if (typeof poll === "string") {
      try {
        poll = JSON.parse(poll);
      } catch {
        return res.status(400).json({ message: "Poll must be valid JSON" });
      }
    }

    // Validate and decode both before any write. Sequential decoding keeps
    // per-request peak memory lower than decoding both in parallel.
    const front = await imageStorage.preparePostImage(req.files.frontImage[0]);
    const back = await imageStorage.preparePostImage(req.files.backImage[0]);

    const post = new Post({
      content,
      author: currentUser._id,
      dailyEvent: dailyEvent._id,
      poll: poll || undefined,
    });
    post.frontImageUrl = imageStorage.newPostImageUrl(post.id, front.extension);
    post.backImageUrl = imageStorage.newPostImageUrl(post.id, back.extension);
    await post.validate();

    const newToken = generateToken(req.user_id, req.token_version);
    const author = withDefaultAvatar({
      _id: currentUser._id,
      username: currentUser.username,
      displayName: currentUser.displayName,
      avatarUrl: currentUser.avatarUrl,
    });

    await imageStorage.savePostImage(post.frontImageUrl, front.buffer);
    savedImages.push(post.frontImageUrl);
    await imageStorage.savePostImage(post.backImageUrl, back.buffer);
    savedImages.push(post.backImageUrl);

    post.isLate = isLateFor(dailyEvent);
    await post.save();
    committed = true;
    return res.status(201).json({
      message: "Post created",
      token: newToken,
      createdAt: post.createdAt,
      _id: post._id,
      content: post.content,
      author,
      frontImageUrl: post.frontImageUrl,
      backImageUrl: post.backImageUrl,
      dailyEvent: post.dailyEvent,
      isLate: post.isLate,
    });
  } catch (err) {
    if (!committed) {
      await Promise.all(savedImages.map(imageStorage.removePostImage));
    }
    if (err.code === 11000) {
      return res.status(409).json({ message: DUPLICATE_POST_MESSAGE });
    }
    if (err.status === 400 || err.name === "ValidationError") {
      return res.status(400).json({ message: err.message });
    }
    console.error(err);
    return res.status(500).json({ message: "Could not create post." });
  }
}

// Card 17: only the author may retrieve stored photos. Card 18 will extend
// this check to accepted friends with the unlocked current-event feed.
async function getPostImage(req, res, next) {
  try {
    const { postId, filename } = req.params;
    const url = `/posts/${postId}/images/${filename}`;
    const target = imageStorage.postImagePath(url);
    if (!mongoose.isValidObjectId(postId) || !target) {
      return res.status(404).json({ message: "Image not found" });
    }
    const post = await Post.findOne({
      _id: postId,
      author: req.user_id,
      $or: [{ frontImageUrl: url }, { backImageUrl: url }],
    }).select("_id");
    if (!post) return res.status(404).json({ message: "Image not found" });

    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.sendFile(path.basename(target), {
      root: imageStorage.privatePostsDir,
      cacheControl: false,
      acceptRanges: false,
    }, (err) => {
      if (!err) return;
      if (res.headersSent) return next(err);
      if (err.status === 404) return res.status(404).json({ message: "Image not found" });
      next(err);
    });
  } catch (err) {
    next(err);
  }
}

async function createVote(req, res) {
  try {
    const post = await Post.findById(req.params.postId);
    if (!post) {
      return res.status(404).json({ message: "Post not found" });
    }
    const poll = post.poll;
    if (!poll) {
      return res.status(404).json({ message: "Poll not found" });
    }
    
    if (poll.voters.some((vote) => String(vote.user) === String(req.user_id)))
      return res.status(400).json({ message: "User has already voted" });

    if (Date.now() > poll.closesAt) {
      return res.status(400).json({message: "The poll has closed"})
    }
    
    else {
      if ((req.body.option < 0 || req.body.option > poll.options.length -1))
          return res.status(400).json({ message: "Option to vote for not found" });
      else {
        poll.options[req.body.option].votes ++
        poll.voters.push({user: req.user_id, option: req.body.option}) 
      }
    ;
    }
    const newToken = generateToken(req.user_id, req.token_version)
    await post.save();
    res.status(201).json({ 
      message: "Vote sent",
      poll,
      token: newToken,
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: err.message });}
  }


  const PostsController = {
  getAllPosts: getAllPosts,
  createPost: createPost,
  getPostImage: getPostImage,
  createVote: createVote,
};



module.exports = PostsController;
