require("../mongodb_helper");

const mongoose = require("mongoose");

const Post = require("../../models/post");


describe("Poll Model" , () => {
  beforeEach(async () => {
    await Post.deleteMany({});
  });

  it("post has no poll", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),

    });

    expect(post.poll).toBeUndefined();
  })

  it("post has a poll", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [{text: "Yes", votes: 0}, {text: "No", votes: 0}],
        voters: []
      }
    });
    expect(post.poll).toBeDefined();
  });

  it("post has a question", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [{text: "Yes", votes: 0}, {text: "No", votes: 0}],
        voters: []
      }
    });
    expect(post.poll.question).toEqual("a question");
  });

  it("post has no question and throws an error", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        options: [{text: "Yes", votes: 0}, {text: "No", votes: 0}],
        voters: []
      }
    });
    await expect(post.save()).rejects.toThrow(/question/);
  });

  it("post doesnt have enough options and throws an error", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [{text: "Yes", votes: 0}],
        voters: []
      }
    });
    const error = post.poll.validateSync() ;
    expect(error).toBeDefined();
    expect(error.errors.options.message).toBe("There must be between 2 to 4 options");
  });
  
  it("poll does have enough options", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [{text: "Yes", votes: 0}, {text: "No", votes: 0}],
        voters: []
      }
    });
    const error = post.poll.validateSync() ;
    expect(error).toBeUndefined();
  });

it("poll 3 has options", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [{text: "Yes", votes: 0}, {text: "No", votes: 0}, {text: "Maybe", votes: 0}],
        voters: []
      }
    });
    const error = post.poll.validateSync() ;
    expect(error).toBeUndefined();
  });

  it("poll 4 has options", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [{text: "Yes", votes: 0}, {text: "No", votes: 0}, {text: "Maybe", votes: 0}, {text: "I'm not sure", votes: 0}],
        voters: []
      }
    });
    const error = post.poll.validateSync() ;
    expect(error).toBeUndefined();
  });

  it("poll has 5 options and throws an error", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [{text: "Yes", votes: 0}, {text: "No", votes: 0}, {text: "Maybe", votes: 0}, {text: "I'm not sure", votes: 0}, {text: "??????", votes: 0}],
        voters: []
      }
    });
    const error = post.poll.validateSync() ;
    expect(error).toBeDefined();
    expect(error.errors.options.message).toBe("There must be between 2 to 4 options")
  });

it("poll has a close time", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [
          { text: "Yes", votes: 0 },
          { text: "No", votes: 0 },
        ],
        closesAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        voters: []
      }
    });
    expect(post.poll.closesAt).toBeDefined();
  });

it("poll has a voter", async () => {
    const post = new Post({
      content: "some content",
      author: new mongoose.Types.ObjectId(),
      poll: {
        question: "a question",
        options: [
          { text: "Yes", votes: 0 },
          { text: "No", votes: 0 },
        ],
        voters: []
      }
    });
  });
});
