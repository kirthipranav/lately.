const { getCurrentEvent, getPostingStatus, triggerEvent } = require("../lib/dailyEvent");
const { generateToken } = require("../lib/token");

// Return only currently visible event data. The next opening and late-post
// closing time are internal scheduling details, not public countdowns.
async function getCurrentDailyEvent(req, res) {
    try {
        const now = new Date();
        const { state, event } = await getCurrentEvent(now);
        return res.status(200).json({
            state,
            event,
            postingStatus: await getPostingStatus(req.user_id, event),
            serverTime: now,
            token: generateToken(req.user_id, req.token_version),
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ message: "Unable to retrieve current event" });
    }
}

// Development trigger (route is also guarded by authentication and devOnly).
async function triggerDailyEvent(req, res) {
    try {
        const now = new Date();
        const event = await triggerEvent(now);
        return res.status(200).json({
            event,
            serverTime: now,
            token: generateToken(req.user_id, req.token_version),
        });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ message: "Unable to trigger event" });
    }
}

module.exports = { getCurrentDailyEvent, triggerDailyEvent };
