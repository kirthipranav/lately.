const mongoose = require("mongoose");
const PollSchema = require("./poll")

// A Schema defines the "shape" of entries in a collection. This is similar to
// defining the columns of an SQL Database.
const PostSchema = new mongoose.Schema(
  {
    content: {type: String, required: function () {return !this.resharedPostId;}, maxLength: 300}, //so content is required on a normal post, but not required on a reshared post.
    tags:{type: [String], default: [], index: true, required: false},
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    resharedPostId: {type: mongoose.Schema.Types.ObjectId, ref: "Post", default: null},
    imageUrl: { type: String, default: null },

    // defining the poll object in the postObject
    poll: {type: PollSchema},
    likeCount: { type: Number, default: 0 },
    dislikeCount: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

PostSchema.virtual("comments", {
  ref: "Comment",
  localField: "_id",
  foreignField: "post",
  options: { sort: { createdAt: 1 } },
});

PostSchema.virtual("resharedPost", {
  ref: "Post",
  localField: "resharedPostId",
  foreignField: "_id",
  justOne: true
});

// We use the Schema to create the Post model. Models are classes which we can
// use to construct entries in our Database.
const Post = mongoose.model("Post", PostSchema);

module.exports = Post;
