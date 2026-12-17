const { withDefaultAvatar, withPostAvatars } = require("../lib/defaultAvatar");
const Post = require("../models/post");
const { generateToken } = require("../lib/token");
const User = require("../models/user");
const Vote = require("../models/votes");


async function getAllPosts(req, res) {
  
  try {
    const posts = await Post.find()
    .sort({ createdAt: -1 })
    .populate("author", "username displayName avatarUrl")
    .populate({
        path: "comments",
        populate: { path: "author", select: "username displayName avatarUrl" },
      })
    .lean();

      const postIds = posts.map((post) => post._id);

      

      const token = generateToken(req.user_id, req.token_version);
      res.status(200).json({ posts: posts.map(withPostAvatars), token: token, user_id: req.user_id });
  }catch (err) {
      console.error(err);
      res.status(500).json({ message: err.message });
  }
}

async function createPost(req, res) {
  try {
    const currentUser = await User.findById(req.user_id);
    if (!currentUser) {
      return res.status(401).json({ message: "User not found" });
    }

    if (typeof req.body.content !== "string") {
        return res.status(400).json({message: "Content must be a string"})
    }


    // If Multer processed an image, build its public URL path; otherwise null
    const imageUrl = req.file ? `/uploads/${req.file.filename}` : null;
    let poll = req.body.poll;
    if (typeof poll === "string") {
      try {
      poll = JSON.parse(poll);
      } catch {
      return res.status(400).json({ message: "Poll must be valid JSON" });
    }
  }

    const post = new Post({
      content: req.body.content,
      author: currentUser._id,
      imageUrl: imageUrl,
      // assigns the poll data from the body to the mongoose poll object in newly created Post object
      poll: poll || undefined,
    });

    await post.save();
    await post.populate("author", "username displayName avatarUrl");
    const createdAt = post.createdAt;
    const newToken = generateToken(req.user_id, req.token_version);
    res.status(201).json(
      {
        message: "Post created",
        token: newToken,
        createdAt: createdAt,
        _id: post._id,
        content: post.content,
        author: withDefaultAvatar(post.author),
        imageUrl: post.imageUrl,
        token: newToken
      }
    );
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: err.message });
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
  createVote: createVote,
};



module.exports = PostsController;
