const express = require("express");
const router = express.Router();

const { getCurrentDailyEvent, triggerDailyEvent } = require("../controllers/dailyEvents");

//ensures request doesn't go through in production
function devOnly(req, res, next) {
  const secret = process.env.DEV_SECRET;

  const allowedEnvironment = ["development", "test"].includes(process.env.NODE_ENV);

  if (!allowedEnvironment || !secret || req.get("x-dev-secret") !== secret) {
    return res.status(404).json({ message: "Not found" });
  }

  next();
}



// GET /events/current - retrieve the current daily event.
router.get("/current", getCurrentDailyEvent);
router.post("/dev/trigger", devOnly, triggerDailyEvent);

module.exports = router;