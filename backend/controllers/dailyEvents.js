const { getCurrentEvent } = require("../lib/dailyEvent")
const { generateToken } = require("../lib/token");


//Sends event as Json to client
async function getCurrentDailyEvent(req, res) {
    try {
        const event = await getCurrentEvent();
        return res.status(200).json({
            ...event,
             token: generateToken(req.user_id)});
    } catch (error){
        return res.status(500).json({error: "Unable to retrieve current event"})
    }
}

module.exports = { getCurrentDailyEvent }