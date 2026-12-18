//Create random daily event 
const DailyEvent = require("../models/dailyEvent");
const Post = require("../models/post");
const { ukDateOf, ukTimeToUtc, addDays } = require("./ukTime");

// Read configuration once when starting the server; invalid settings fail fast.
function readEventConfig(env = process.env) {
    function integer(name, fallback) {
        const raw = env[name] ?? fallback;
        const value = Number(raw);
        if (String(raw).trim() === "" || !Number.isSafeInteger(value)) {
            throw new Error(`${name} must be an integer`);
        }
        return value;
    }

    const windowStartHour = integer("EVENT_WINDOW_START_HOUR", 9);
    const windowEndHour = integer("EVENT_WINDOW_END_HOUR", 21);
    const deadlineSeconds = integer("EVENT_DEADLINE_SECONDS", 120);

    if (windowStartHour < 0 || windowEndHour > 23 ||
        windowStartHour >= windowEndHour) {
        throw new Error("Event window must satisfy 0 <= start < end <= 23 (UK hours)");
    }
    if (deadlineSeconds < 1 || deadlineSeconds > 86400) {
        throw new Error("EVENT_DEADLINE_SECONDS must be between 1 and 86400");
    }
    return { windowStartHour, windowEndHour, deadlineSeconds };
}

const {
    windowStartHour: WINDOW_START_HOUR,
    windowEndHour: WINDOW_END_HOUR,
    deadlineSeconds: DEADLINE_SECONDS,
} = readEventConfig();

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
    // Preserve milliseconds so a freshly scheduled event never opens before now.
    return new Date(Math.min(windowEnd.getTime() - 1, Math.floor(ms)));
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

function isLateFor(event, now = new Date()) {
  return now.getTime() > event.deadlineAt.getTime();
}

async function getPostingStatus(userId, event) {
  if (!event) return "not_posted";
  const post = await Post.findOne({ author: userId, dailyEvent: event._id })
    .select("isLate")
    .lean();
  if (!post) return "not_posted";
  return post.isLate ? "late" : "on_time";
}

module.exports = { pickOpensAt, ensureEvent, ensureUpcomingEvents, getCurrentEvent, getPostingStatus, isLateFor, triggerEvent, readEventConfig };