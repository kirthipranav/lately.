const mongoose = require("mongoose");
const PollSchema = require("./poll")

// A Schema defines the "shape" of entries in a collection. This is similar to
// defining the columns of an SQL Database.
const PostSchema = new mongoose.Schema(
  {
    content: { type: String, default: "", maxLength: 300 },
    author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // Nullable for legacy records; POST /posts always supplies both.
    frontImageUrl: { type: String, default: null },
    backImageUrl: { type: String, default: null },
    dailyEvent: { type: mongoose.Schema.Types.ObjectId, ref: "DailyEvent", default: null },
    isLate: { type: Boolean, default: false },

    // defining the poll object in the postObject
    poll: {type: PollSchema},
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

PostSchema.index(
  { author: 1, dailyEvent: 1 },
  { unique: true, partialFilterExpression: { dailyEvent: { $type: "objectId" } } }
);



// We use the Schema to create the Post model. Models are classes which we can
// use to construct entries in our Database.
const Post = mongoose.model("Post", PostSchema);

module.exports = Post;
