const request = require("supertest");
const JWT = require("jsonwebtoken");

const app = require("../../app");
const User = require("../../models/user");
const DailyEvent = require("../../models/dailyEvent");
require("../mongodb_helper");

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

    test("responds with 500 when the event lookup fails", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      jest.spyOn(DailyEvent, "findOne").mockImplementation(() => {
        throw new Error("database down");
      });

      const response = await getCurrent();

      expect(response.statusCode).toBe(500);
      expect(response.body.message).toEqual("Unable to retrieve current event");
    });
  });
});