const images = require("./imageBuffers");
const Post = require("../../models/post");
const { removePostImage } = require("../../lib/postImageStorage");

function attachPostImages(req) {
  return req
    .attach("frontImage", images.jpeg, { filename: "front.jpg", contentType: "image/jpeg" })
    .attach("backImage", images.png, { filename: "back.png", contentType: "image/png" });
}

// Remove only files belonging to the test records, never the whole directory.
async function cleanupPostImages() {
  const posts = await Post.find().select("frontImageUrl backImageUrl").lean();
  for (const post of posts) {
    await removePostImage(post.frontImageUrl);
    await removePostImage(post.backImageUrl);
  }
}

module.exports = { attachPostImages, cleanupPostImages };
