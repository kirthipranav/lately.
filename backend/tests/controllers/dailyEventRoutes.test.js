// Use real Express routes, JWT verification and event logic, mocking only the
// MongoDB operations. dailyEvents.test.js covers the live database.
process.env.EVENT_WINDOW_START_HOUR = "9";
process.env.EVENT_WINDOW_END_HOUR = "21";
process.env.EVENT_DEADLINE_SECONDS = "120";

const request = require("supertest");
const JWT = require("jsonwebtoken");
const mongoose = require("mongoose");
const app = require("../../app");
const User = require("../../models/user");
const DailyEvent = require("../../models/dailyEvent");
const Post = require("../../models/post");
const { generateToken } = require("../../lib/token");
const { ukDateOf } = require("../../lib/ukTime");

const userId = new mongoose.Types.ObjectId().toString();
const auth = () => generateToken(userId, 2);
let originalSecret;
let originalEnvironment;

beforeEach(() => {
  originalSecret = process.env.DEV_SECRET;
  originalEnvironment = process.env.NODE_ENV;
  process.env.DEV_SECRET = "unit-test-secret";
  process.env.NODE_ENV = "test";
  jest.spyOn(User, "findById").mockReturnValue({
    select: () => ({ lean: async () => ({ tokenVersion: 2 }) }),
  });
  jest.spyOn(console, "log").mockImplementation(() => {});
  jest.spyOn(Post, "findOne").mockReturnValue({
    sort: () => ({ select: () => ({ lean: async () => null }) }),
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  if (originalSecret === undefined) delete process.env.DEV_SECRET;
  else process.env.DEV_SECRET = originalSecret;
  if (originalEnvironment === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalEnvironment;
});

function queryEvents(current, next) {
  return jest.spyOn(DailyEvent, "findOne")
    .mockReturnValueOnce({ sort: async () => current })
    .mockReturnValueOnce({ sort: async () => next });
}

function getCurrent(token = auth()) {
  return request(app).get("/events/current").set("Authorization", `Bearer ${token}`);
}

function trigger(secret = "unit-test-secret", token = auth()) {
  return request(app).post("/events/dev/trigger")
    .set("Authorization", `Bearer ${token}`).set("x-dev-secret", secret);
}

test("waiting response reveals no future event or opening timestamp", async () => {
  const next = { opensAt: new Date(Date.now() + 3600000) };
  queryEvents(null, next);
  const before = Date.now();
  const res = await getCurrent();

  expect(res.statusCode).toBe(200);
  expect(Object.keys(res.body).sort()).toEqual(["event", "postingStatus", "serverTime", "state", "token"]);
  expect(res.body).toMatchObject({ state: "waiting", event: null, postingStatus: "not_posted" });
  expect(JSON.stringify(res.body)).not.toContain(next.opensAt.toISOString());
  expect(Date.parse(res.body.serverTime)).toBeGreaterThanOrEqual(before);
  expect(Date.parse(res.body.serverTime)).toBeLessThanOrEqual(Date.now());
  expect(JWT.verify(res.body.token, process.env.JWT_SECRET)).toMatchObject({ sub: userId, ver: 2 });
});

test.each([["active", -30], ["late", -300]])(
  "returns a visible %s event without revealing when the next event opens",
  async (state, offset) => {
    const opensAt = new Date(Date.now() + offset * 1000);
    const current = { _id: "event123", ukDate: ukDateOf(opensAt), opensAt,
      deadlineAt: new Date(opensAt.getTime() + 120000) };
    const next = { opensAt: new Date(Date.now() + 3600000) };
    queryEvents(current, next);
    const res = await getCurrent();
    expect(res.statusCode).toBe(200);
    expect(res.body.state).toBe(state);
    expect(res.body.event).toMatchObject({
      _id: current._id, opensAt: opensAt.toISOString(), deadlineAt: current.deadlineAt.toISOString(),
    });
    expect(res.body).not.toHaveProperty("nextOpensAt");
    expect(res.body).not.toHaveProperty("closesAt");
    expect(JSON.stringify(res.body)).not.toContain(next.opensAt.toISOString());
  }
);

test("does not query events using missing or revoked authentication", async () => {
  const find = jest.spyOn(DailyEvent, "findOne");
  expect((await request(app).get("/events/current")).statusCode).toBe(401);
  expect((await getCurrent(generateToken(userId, 0))).statusCode).toBe(401);
  expect(find).not.toHaveBeenCalled();
});

test("authorized dev trigger opens immediately for 120 seconds and refreshes token version", async () => {
  const update = jest.spyOn(DailyEvent, "findOneAndUpdate")
    .mockImplementation(async (filter, changes) => ({ ...filter, ...changes, _id: "event123" }));
  const res = await trigger();
  expect(res.statusCode).toBe(200);
  const { opensAt, deadlineAt } = res.body.event;
  expect(Date.parse(deadlineAt) - Date.parse(opensAt)).toBe(120000);
  expect(res.body.serverTime).toEqual(opensAt);
  expect(update).toHaveBeenCalledWith(
    { ukDate: ukDateOf(new Date(opensAt)) },
    { opensAt: new Date(opensAt), deadlineAt: new Date(deadlineAt) },
    expect.objectContaining({ upsert: true })
  );
  expect(JWT.verify(res.body.token, process.env.JWT_SECRET).ver).toBe(2);
});

test.each(["production", "staging", undefined])(
  "dev trigger is disabled in environment %s", async environment => {
    if (environment === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = environment;
    const update = jest.spyOn(DailyEvent, "findOneAndUpdate");
    expect((await trigger()).statusCode).toBe(404);
    expect(update).not.toHaveBeenCalled();
  }
);

test("dev trigger refuses missing, wrong and unconfigured secrets", async () => {
  const update = jest.spyOn(DailyEvent, "findOneAndUpdate");
  expect((await request(app).post("/events/dev/trigger")
    .set("Authorization", `Bearer ${auth()}`)).statusCode).toBe(404);
  expect((await trigger("wrong")).statusCode).toBe(404);
  delete process.env.DEV_SECRET;
  expect((await trigger()).statusCode).toBe(404);
  expect(update).not.toHaveBeenCalled();
});
