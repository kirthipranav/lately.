const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");

const usersRouter = require("./routes/users");
const friendshipsRouter = require("./routes/friendships");
const postsRouter = require("./routes/posts");
const authenticationRouter = require("./routes/authentication");
const tokenChecker = require("./middleware/tokenChecker");
const ReactionsController = require("./controllers/reactions");
const eventsRouter = require("./routes/dailyEvents");

const path = require('path');
const User = require('./models/user');

const app = express();

// Allow requests from any client
// docs: https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS
// docs: https://expressjs.com/en/resources/middleware/cors.html
app.use(cors());

// Parse JSON request bodies, made available on `req.body`
app.use(bodyParser.json());

// API Routes
app.use("/events", tokenChecker, eventsRouter);
app.use("/users", usersRouter);
app.use("/friendships", tokenChecker, friendshipsRouter);
app.use("/posts", tokenChecker, postsRouter);
app.get("/reactions/options", tokenChecker, ReactionsController.getReactionOptions);
app.use("/tokens", authenticationRouter);
// Serve the bundled placeholder separately from user-uploaded files.
app.get("/assets/default-avatar.png", (_req, res) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.sendFile(path.join(__dirname, "assets", "default-avatar.png"));
});
// Only registered avatar filenames are public. The uploads volume also
// contains private-posts/; never expose it through express.static.
app.get("/uploads/:filename", async (req, res, next) => {
  try {
    const { filename } = req.params;
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename) ||
        !await User.exists({ avatarUrl: `/uploads/${filename}` })) {
      return res.status(404).json({ message: "Image not found" });
    }
    res.set("X-Content-Type-Options", "nosniff");
    res.sendFile(filename, { root: path.join(__dirname, "uploads") }, (err) => {
      if (!err) return;
      if (res.headersSent) return next(err);
      if (err.status === 404) return res.status(404).json({ message: "Image not found" });
      next(err);
    });
  } catch (err) {
    next(err);
  }
});

// 404 Handler
app.use((_req, res) => {
  res.status(404).json({ err: "Error 404: Not Found" });
});

// Error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  if (process.env.NODE_ENV === "development") {
    res.status(500).send(err.message);
  } else {
    res.status(500).json({ err: "Something went wrong" });
  }
});

module.exports = app;
