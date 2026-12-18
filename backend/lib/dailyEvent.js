//Create random daily event 
const DailyEvent = require("../models/dailyEvent");
const { ukDateOf, ukTimeToUtc, addDays } = require("./ukTime");

//Configurable windows
const WINDOW_START_HOUR = Number(process.env.EVENT_WINDOW_START_HOUR ?? 9);
const WINDOW_END_HOUR = Number(process.env.EVENT_WINDOW_END_HOUR ?? 21);
const DEADLINE_SECONDS = Number(process.env.EVENT_DEADLINE_SECONDS ?? 300);


//Picking random moment to open at inside the daily window
function pickOpensAt(ukDate, now = new Date(), random = Math.random) {

    const windowStart = ukTimeToUtc(ukDate, WINDOW_START_HOUR);
    const windowEnd = ukTimeToUtc(ukDate, WINDOW_END_HOUR);

    //compares to prevent picking a time that has passed
    const from = Math.max(windowStart.getTime(), now.getTime()); 

    if (from >= windowEnd.getTime()) 
        return null;      

    //randomise time in ms from current time
    const ms = from + random() * (windowEnd.getTime() - from);
    return new Date(Math.floor(ms / 1000) * 1000);       
}

//Create the event given it does not exist
async function ensureEvent(ukDate, now = new Date(), random = Math.random) {

    //Return existing if event already created
    const existing = await DailyEvent.findOne({ ukDate })
    if (existing) 
        return existing;

    const opensAt = pickOpensAt(ukDate, now, random);
    if (!opensAt) return null;
    const deadlineAt = new Date(opensAt.getTime() + DEADLINE_SECONDS * 1000)

    try {
        return await DailyEvent.create({ukDate, opensAt, deadlineAt})
    } catch(err) {
        //Duplicate handling
        if (err.code === 11000) return DailyEvent.findOne({ ukDate }); 
        throw err;
    }
}


// Call on startup and on a timer to make sure today and tomorrow exist
async function ensureUpcomingEvents(now = new Date()) {
  const today = ukDateOf(now);
  await ensureEvent(today, now);
  await ensureEvent(addDays(today, 1), now);
}


async function getCurrentEvent(now = new Date()) {
  const current = await DailyEvent.findOne({ opensAt: { $lte: now } }).sort({ opensAt: -1 });
  const next = await DailyEvent.findOne({ opensAt: { $gt: now } }).sort({ opensAt: 1 });

  let state = "waiting"; // nothing has opened yet
  if (current) state = now <= current.deadlineAt ? "active" : "late";

  return {
    state,
    event: current,
    closesAt: next ? next.opensAt : null, 
    nextOpensAt: next ? next.opensAt : null,
  };
}

//Dev trigger: for testing event immediately
async function triggerEvent(now = new Date()) {
    return DailyEvent.findOneAndUpdate(
    { ukDate: ukDateOf(now) },
    { opensAt: now, deadlineAt: new Date(now.getTime() + DEADLINE_SECONDS * 1000) },
    { upsert: true, new: true } //
  );
}

module.exports = { pickOpensAt, ensureEvent , ensureUpcomingEvents, getCurrentEvent, triggerEvent }