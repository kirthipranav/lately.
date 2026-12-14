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

  it("has resharedPostId defaults to null on a normal post", async() => { //normal post meaning NOT a reshared post
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
    });
    expect(post.resharedPostId).toEqual(null);
  });

  it("requires an author", async () => {
    const post = new Post({ content: "some content"});
    await expect(post.save()).rejects.toThrow(/author/);
  });

  it("requires content on a normal post", async() => { //as on reshared posts, content is optional, so need to check didn't accidently make content optional on a normal post
    const post = new Post({
      author: new mongoose.Types.ObjectId()
    })
    await expect(post.save()).rejects.toThrow(/content/);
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

  it("can save a reshared post with content", async() => { //so can add a quote/caption on the reshared post
    const mockOriginalPostId = new mongoose.Types.ObjectId();

    const post = new Post({
      content: "my quote/caption",
      author: new mongoose.Types.ObjectId(),
      resharedPostId: mockOriginalPostId
    });

    await post.save();
    const posts = await Post.find();
    expect(posts[0].content).toEqual("my quote/caption");
    expect(posts[0].resharedPostId).toEqual(mockOriginalPostId);
  });

  it("can save a reshared post without content", async() => { //or can reshare a post without a quote/caption
    const mockOriginalPostId = new mongoose.Types.ObjectId();

    const post = new Post({
      author: new mongoose.Types.ObjectId(),
      resharedPostId: mockOriginalPostId
    });

    await post.save();
    const posts = await Post.find();
    expect(posts[0].content).toBeUndefined();
    expect(posts[0].resharedPostId).toEqual(mockOriginalPostId);
  });

  it("can see all posts related to the tag", async() => {
      const post1 = new Post({
        content: "I love #javascript #react",
        author: new mongoose.Types.ObjectId(),
        tags: ['javascript', 'react']
      })
      const post2 = new Post({
        content: "I love #javascript",
        author: new mongoose.Types.ObjectId(),
        tags: ["javascript"],
      })

      const post3 = new Post({
        content: "I love javascript",
        author: new mongoose.Types.ObjectId(),
        tags: []
      });

      await post1.save()
      await post2.save()
      await post3.save()

      const taggedPost = await Post.find({tags: "javascript"})
      const taggedPost2 = await Post.find({tags: "react"})

      expect(taggedPost).toHaveLength(2);
      expect (taggedPost2).toHaveLength(1)

      expect(taggedPost[0].tags).toContain("javascript");
      expect(taggedPost[1].tags).toContain("javascript");
      expect(taggedPost2[0].tags).toContain("react")
  });
});

