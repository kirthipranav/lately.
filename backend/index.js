// docs: https://github.com/motdotla/dotenv#%EF%B8%8F-usage
require("dotenv").config();

const app = require("./app.js");
const Friendship = require("./models/friendship");
const DailyEvent = require("./models/dailyEvent");
const { ensureUpcomingEvents } = require("./lib/dailyEvent");
const Reaction = require("./models/reaction");
const Post = require("./models/post");
const { connectToDatabase } = require("./db/db.js");

function listenForRequests() {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log("Now listening on port", port);
  });
}

connectToDatabase().then(async () => {
  // Initialize unique indexes before scheduling or serving requests.
  await Promise.all([Friendship.init(), DailyEvent.init(), Reaction.init(), Post.init()]);
  await ensureUpcomingEvents();
  listenForRequests();

  setInterval(() => ensureUpcomingEvents().catch(console.error), 10 * 60 * 1000);

}).catch((error) => {
  console.error("Backend startup failed", error);
  process.exit(1);
});


//Hello world123