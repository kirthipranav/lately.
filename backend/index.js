// docs: https://github.com/motdotla/dotenv#%EF%B8%8F-usage
require("dotenv").config();

const app = require("./app.js");
const Friendship = require("./models/friendship");
const { connectToDatabase } = require("./db/db.js");

function listenForRequests() {
  const port = process.env.PORT || 3000;
  app.listen(port, () => {
    console.log("Now listening on port", port);
  });
}

connectToDatabase().then(async () => {
  // Do not serve requests until the unique pair index is ready.
  await Friendship.init();
  listenForRequests();
}).catch((error) => {
  console.error("Backend startup failed", error);
  process.exit(1);
});


//Hello world123