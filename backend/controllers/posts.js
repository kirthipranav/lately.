const Post = require("../models/post");
const { generateToken } = require("../lib/token");
const User = require("../models/user");
const Vote = require("../models/votes");
const Like = require("../models/likeButton");
const Dislike = require("../models/dislikeButton");

async function getAllPosts(req, res) {
  const { tag } = req.query

  const filter = tag ? {tags: tag} : {}
  
  try {
    const posts = await Post.find(filter)
    .sort({ createdAt: -1 })
    .populate("author", "username displayName avatar avatarUrl")
    .populate({
        path: "comments",
        populate: { path: "author", select: "username displayName avatar avatarUrl" },
      })
    .populate({ path: "resharedPost", populate: {path: "author", select: "username displayName avatar avatarUrl"}})
    .lean();

  // Attach likedByMe and dislikedByMe to each post
      const postIds = posts.map((post) => post._id);

      const [userLikes, userDislikes] = await Promise.all([
        Like.find({ userId: req.user_id, postId: { $in: postIds } }).select("postId"),
        Dislike.find({ userId: req.user_id, postId: { $in: postIds } }).select("postId"),
      ]);

      const likedPostIds = new Set(userLikes.map((like) => like.postId.toString()));
      const dislikedPostIds = new Set(userDislikes.map((dislike) => dislike.postId.toString()));

      const postsWithReactions = posts.map((post) => ({
        ...post,
        likeCount: post.likeCount || 0,
        dislikeCount: post.dislikeCount || 0,
        likedByMe: likedPostIds.has(post._id.toString()),
        dislikedByMe: dislikedPostIds.has(post._id.toString()),
      }));

      const token = generateToken(req.user_id);
      res.status(200).json({ posts: postsWithReactions, token: token, user_id: req.user_id });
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

    let resharedPostId = req.body.resharedPostId || null;
    if (resharedPostId){
      const resharedPost = await Post.findById(resharedPostId);
      if (!resharedPost){
        return res.status(404).json(({messsage: "Post to be reshared cannot be found"}));
      }

      resharedPostId = resharedPost.resharedPostId || resharedPost._id; // Points reshared posts to the root post, rather than a reshared post being able to point to another reshared post causing a loop.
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
      tags: req.body.tags,
      author: currentUser._id,
      resharedPostId: resharedPostId,
      imageUrl: imageUrl,
      // assigns the poll data from the body to the mongoose poll object in newly created Post object
      poll: poll || undefined,
    });

    await post.save();
    await post.populate("author", "username displayName avatar avatarUrl");
    await post.populate({path: "resharedPost", populate: {path: "author", select: "username displayName avatar avatarUrl"}});
    const createdAt = post.createdAt;
    const newToken = generateToken(req.user_id);
    res.status(201).json(
      {
        message: "Post created",
        token: newToken,
        createdAt: createdAt,
        _id: post._id,
        content: post.content,
        author: post.author,
        resharedPostId: post.resharedPostId,
        resharedPost: post.resharedPost,
        imageUrl: post.imageUrl,
        likeCount: 0,
        dislikeCount: 0,
        likedByMe: false,
        dislikedByMe: false,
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
    const newToken = generateToken(req.user_id)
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

// POST /posts/:id/likes
async function likePost(req, res) {
  try {
    const postId = req.params.id;
    const userId = req.user_id;

    // Create Like document (throws code 11000 if already liked)
    await Like.create({ userId, postId });

    // If user previously disliked this post, remove the dislike atomically
    const removedDislike = await Dislike.findOneAndDelete({ userId, postId });

    const incUpdate = { likeCount: 1 };
    if (removedDislike) {
      incUpdate.dislikeCount = -1;
    }

    const updatedPost = await Post.findByIdAndUpdate(
      postId,
      { $inc: incUpdate },
      { new: true }
    );

    if (!updatedPost) {
      return res.status(404).json({ message: "Post not found" });
    }

    const token = generateToken(userId);
    res.status(201).json({
      likeCount: updatedPost.likeCount,
      dislikeCount: updatedPost.dislikeCount,
      likedByMe: true,
      dislikedByMe: false,
      token,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Post already liked" });
    }
    console.error(err);
    res.status(400).json({ message: err.message });
  }
}

// DELETE /posts/:id/likes
async function unlikePost(req, res) {
  try {
    const postId = req.params.id;
    const userId = req.user_id;

    const deletedLike = await Like.findOneAndDelete({ userId, postId });
    if (!deletedLike) {
      return res.status(404).json({ message: "Like not found" });
    }

    const updatedPost = await Post.findByIdAndUpdate(
      postId,
      { $inc: { likeCount: -1 } },
      { new: true }
    );

    const token = generateToken(userId);
    res.status(200).json({
      likeCount: updatedPost ? updatedPost.likeCount : 0,
      dislikeCount: updatedPost ? updatedPost.dislikeCount : 0,
      likedByMe: false,
      dislikedByMe: false,
      token,
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: err.message });
  }
}

// POST /posts/:id/dislikes
async function dislikePost(req, res) {
  try {
    const postId = req.params.id;
    const userId = req.user_id;

    await Dislike.create({ userId, postId });

    // If user previously liked this post, remove the like atomically
    const removedLike = await Like.findOneAndDelete({ userId, postId });

    const incUpdate = { dislikeCount: 1 };
    if (removedLike) {
      incUpdate.likeCount = -1;
    }

    const updatedPost = await Post.findByIdAndUpdate(
      postId,
      { $inc: incUpdate },
      { new: true }
    );

    if (!updatedPost) {
      return res.status(404).json({ message: "Post not found" });
    }

    const token = generateToken(userId);
    res.status(201).json({
      likeCount: updatedPost.likeCount,
      dislikeCount: updatedPost.dislikeCount,
      likedByMe: false,
      dislikedByMe: true,
      token,
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ message: "Post already disliked" });
    }
    console.error(err);
    res.status(400).json({ message: err.message });
  }
}

// DELETE /posts/:id/dislikes
async function undislikePost(req, res) {
  try {
    const postId = req.params.id;
    const userId = req.user_id;

    const deletedDislike = await Dislike.findOneAndDelete({ userId, postId });
    if (!deletedDislike) {
      return res.status(404).json({ message: "Dislike not found" });
    }

    const updatedPost = await Post.findByIdAndUpdate(
      postId,
      { $inc: { dislikeCount: -1 } },
      { new: true }
    );

    const token = generateToken(userId);
    res.status(200).json({
      likeCount: updatedPost ? updatedPost.likeCount : 0,
      dislikeCount: updatedPost ? updatedPost.dislikeCount : 0,
      likedByMe: false,
      dislikedByMe: false,
      token,
    });
  } catch (err) {
    console.error(err);
    res.status(400).json({ message: err.message });
  }
}


  const PostsController = {
  getAllPosts: getAllPosts,
  createPost: createPost,
  createVote: createVote,
  likePost: likePost,
  unlikePost: unlikePost,
  dislikePost: dislikePost,
  undislikePost: undislikePost,
};



module.exports = PostsController;
