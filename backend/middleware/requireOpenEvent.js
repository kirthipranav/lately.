const { getCurrentEvent } = require("../lib/dailyEvent");

async function requireOpenEvent(req, res, next) {
  try {
    const { event } = await getCurrentEvent(new Date());
    if (!event) {
      return res.status(403).json({ message: "No event is open yet" });
    }
    req.dailyEvent = event;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = requireOpenEvent;
