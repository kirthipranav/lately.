require("../mongodb_helper");

const mongoose = require("mongoose");

const Post = require("../../models/post");

describe("Post model", () => {
  beforeEach(async () => {
    await Post.deleteMany({});
  });

  it("has content", () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
    });
    expect(post.content).toEqual("some content");
  });

  
  });

  it("requires an author", async () => {
    const post = new Post({ content: "some content"});
    await expect(post.save()).rejects.toThrow(/author/);
  });

  it("defaults optional content to an empty string", async () => {
    const post = new Post({
      author: new mongoose.Types.ObjectId()
    })
    expect(post.content).toEqual("");
    await expect(post.validate()).resolves.toBeUndefined();
  });

  it("can list all posts", async () => {
    const posts = await Post.find();
    expect(posts).toEqual([]);
  });

  it("can save a post", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
    });

    await post.save();
    const posts = await Post.find();
    expect(posts[0].content).toEqual("some content");
  });

  


