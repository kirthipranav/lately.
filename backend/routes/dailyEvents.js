const express = require("express");
const router = express.Router();

const { getCurrentDailyEvent } = require("../controllers/dailyEvents");
// GET /events/current - retrieve the current daily event.
router.get("/current", getCurrentDailyEvent);

module.exports = router;