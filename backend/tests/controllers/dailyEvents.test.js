const request = require("supertest");
const JWT = require("jsonwebtoken");

const app = require("../../app");
const User = require("../../models/user");
const DailyEvent = require("../../models/dailyEvent");
require("../mongodb_helper");
const { ukDateOf } = require("../../lib/ukTime");
const { ensureEvent } = require("../../lib/dailyEvent");

const secret = process.env.JWT_SECRET;

// A token issued five minutes ago, so a refreshed token is clearly newer.
function createToken(userId) {
  return JWT.sign(
    {
      sub: userId,
      iat: Math.floor(Date.now() / 1000) - 5 * 60,
      exp: Math.floor(Date.now() / 1000) + 10 * 60,
    },
    secret
  );
}

describe("/events/current", () => {
  let alice;
  let aliceToken;

  beforeAll(async () => {
    // Wait for the unique index so duplicate dates are really rejected.
    await DailyEvent.init();
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await DailyEvent.deleteMany({});

    alice = await new User({
      email: "alice@email.com",
      password: "alice-password",
      username: "alice",
    }).save();

    aliceToken = createToken(alice.id);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function getCurrent(token = aliceToken) {
    return request(app)
      .get("/events/current")
      .set("Authorization", `Bearer ${token}`);
  }

  // Sets up an event directly, so the state tests stand alone.
  // offsetSeconds is when it opens, relative to now (negative = already open).
  // The deadline is 120 seconds after it opens.
  async function createEvent(ukDate, offsetSeconds) {
    const opensAt = new Date(Date.now() + offsetSeconds * 1000);
    const deadlineAt = new Date(opensAt.getTime() + 120 * 1000);
    return DailyEvent.create({ ukDate, opensAt, deadlineAt });
  }

  describe("GET", () => {
    test("responds with 200, the state and the current event", async () => {
      await createEvent("2030-01-01", -30);

      const response = await getCurrent();

      expect(response.statusCode).toBe(200);
      expect(response.body.state).toBe("active");
      expect(response.body.event.ukDate).toBe("2030-01-01");
    });

    test("is waiting when there are no events at all", async () => {
      const response = await getCurrent();

      expect(response.statusCode).toBe(200);
      expect(response.body.state).toBe("waiting");
      expect(response.body.event).toBeNull();
      expect(response.body.closesAt).toBeNull();
    });

    test("is waiting when no event has opened yet", async () => {
      await createEvent("2030-01-01", 3600);

      const response = await getCurrent();

      expect(response.body.state).toBe("waiting");
      expect(response.body.event).toBeNull();
      expect(response.body.nextOpensAt).not.toBeNull();
    });

    test("is active inside the on-time window", async () => {
      await createEvent("2030-01-01", -30);

      const response = await getCurrent();

      expect(response.body.state).toBe("active");
    });

    test("is late after the deadline", async () => {
      await createEvent("2030-01-01", -300);

      const response = await getCurrent();

      expect(response.body.state).toBe("late");
    });

    test("closesAt is when the next event opens", async () => {
      await createEvent("2030-01-01", -300);
      const next = await createEvent("2030-01-02", 3600);

      const response = await getCurrent();

      expect(response.body.state).toBe("late");
      expect(new Date(response.body.closesAt).getTime()).toBe(next.opensAt.getTime());
      expect(response.body.nextOpensAt).toEqual(response.body.closesAt);
    });

    test("closesAt is null when no later event exists", async () => {
      await createEvent("2030-01-01", -300);

      const response = await getCurrent();

      expect(response.body.closesAt).toBeNull();
    });

    test("uses the most recently opened event", async () => {
      await createEvent("2030-01-01", -7200);
      await createEvent("2030-01-02", -30);

      const response = await getCurrent();

      expect(response.body.event.ukDate).toBe("2030-01-02");
      expect(response.body.state).toBe("active");
    });

    test("does not create or change any events", async () => {
      const event = await createEvent("2030-01-01", -30);

      await getCurrent();

      expect(await DailyEvent.countDocuments()).toBe(1);
      const saved = await DailyEvent.findById(event._id);
      expect(saved.opensAt.getTime()).toBe(event.opensAt.getTime());
    });

    test("returns a refreshed token", async () => {
      const response = await getCurrent();

      const newTokenDecoded = JWT.decode(response.body.token, secret);
      const oldTokenDecoded = JWT.decode(aliceToken, secret);
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app).get("/events/current");

      expect(response.statusCode).toBe(401);
    });

  });
    describe("POST /dev/trigger", () => {
    function trigger(headers = { "x-dev-secret": "test-dev-secret" }) {
      return request(app)
        .post("/events/dev/trigger")
        .set("Authorization", `Bearer ${aliceToken}`)
        .set(headers);
    }

    test("opens today's event now, with a 300 second deadline", async () => {
      const before = Date.now();

      const response = await trigger();

      expect(response.statusCode).toBe(200);
      const { opensAt, deadlineAt } = response.body.event;
      expect(new Date(opensAt).getTime()).toBeGreaterThanOrEqual(before);
      expect(new Date(opensAt).getTime()).toBeLessThanOrEqual(Date.now());
      expect(new Date(deadlineAt) - new Date(opensAt)).toBe(300 * 1000);
    });

    test("moves today's existing event instead of adding another", async () => {
      const today = ukDateOf(new Date());
      await ensureEvent(
        today,
        new Date(Date.now() - 3600 * 1000)
      );
      const response = await trigger();

      expect(response.body.event.ukDate).toBe(today);
      expect(await DailyEvent.countDocuments()).toBe(1);
      expect((await getCurrent()).body.state).toBe("active");
    });

    test("creates today's event when there isn't one", async () => {
      await trigger();

      expect(await DailyEvent.countDocuments()).toBe(1);
    });

    test("returns a refreshed token", async () => {
      const response = await trigger();

      const newTokenDecoded = JWT.decode(response.body.token, secret);
      const oldTokenDecoded = JWT.decode(aliceToken, secret);
      expect(newTokenDecoded.iat > oldTokenDecoded.iat).toEqual(true);
    });

    test("responds with 404 without the secret header, and changes nothing", async () => {
      const response = await trigger({});

      expect(response.statusCode).toBe(404);
      expect(await DailyEvent.countDocuments()).toBe(0);
    });

    test("responds with 404 with the wrong secret", async () => {
      const response = await trigger({ "x-dev-secret": "wrong" });

      expect(response.statusCode).toBe(404);
      expect(await DailyEvent.countDocuments()).toBe(0);
    });

    test("responds with 404 in production, even with the right secret", async () => {
      const original = process.env.NODE_ENV;
      process.env.NODE_ENV = "production";
      try {
        const response = await trigger();
        expect(response.statusCode).toBe(404);
        expect(await DailyEvent.countDocuments()).toBe(0);
      } finally {
        process.env.NODE_ENV = original;
      }
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app)
        .post("/events/dev/trigger")
        .set("x-dev-secret", "test-dev-secret");

      expect(response.statusCode).toBe(401);
    });
  });
});