// Pin scheduler test settings independently of developer overrides.
process.env.EVENT_WINDOW_START_HOUR = "9";
process.env.EVENT_WINDOW_END_HOUR = "21";
process.env.EVENT_DEADLINE_SECONDS = "120";

const request = require("supertest");
const JWT = require("jsonwebtoken");

const app = require("../../app");
const User = require("../../models/user");
const DailyEvent = require("../../models/dailyEvent");
const Post = require("../../models/post");
const { attachPostImages, cleanupPostImages } = require("../fixtures/postImages");
const fs = require("node:fs/promises");
const { privatePostsDir } = require("../../lib/postImageStorage");
require("../mongodb_helper");
const { ukDateOf } = require("../../lib/ukTime");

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

      const before = Date.now();
      const response = await getCurrent();

      expect(response.statusCode).toBe(200);
      expect(response.body.state).toBe("active");
      expect(response.body.event.ukDate).toBe("2030-01-01");
      expect(new Date(response.body.serverTime).getTime()).toBeGreaterThanOrEqual(before);
      expect(new Date(response.body.serverTime).getTime()).toBeLessThanOrEqual(Date.now());
    });

    test("is waiting when there are no events at all", async () => {
      const response = await getCurrent();

      expect(response.statusCode).toBe(200);
      expect(response.body.state).toBe("waiting");
      expect(response.body.event).toBeNull();
      expect(response.body).not.toHaveProperty("closesAt");
      expect(response.body).not.toHaveProperty("nextOpensAt");
    });

    test("is waiting when no event has opened yet", async () => {
      await createEvent("2030-01-01", 3600);

      const response = await getCurrent();

      expect(response.body.state).toBe("waiting");
      expect(response.body.event).toBeNull();
      expect(response.body).not.toHaveProperty("nextOpensAt");
      expect(response.body).not.toHaveProperty("closesAt");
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

    test("does not reveal the next opening while the previous event is late", async () => {
      await createEvent("2030-01-01", -300);
      const next = await createEvent("2030-01-02", 3600);

      const response = await getCurrent();

      expect(response.body.state).toBe("late");
      expect(response.body).not.toHaveProperty("closesAt");
      expect(response.body).not.toHaveProperty("nextOpensAt");
      expect(JSON.stringify(response.body)).not.toContain(next.opensAt.toISOString());
    });

    test("does not expose a closing time when no later event exists", async () => {
      await createEvent("2030-01-01", -300);

      const response = await getCurrent();

      expect(response.body).not.toHaveProperty("closesAt");
      expect(response.body).not.toHaveProperty("nextOpensAt");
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

    test("preserves the logout token version when refreshing", async () => {
      await User.updateOne({ _id: alice._id }, { tokenVersion: 2 });
      expect((await getCurrent()).statusCode).toBe(401);
      const token = JWT.sign({ sub: alice.id, ver: 2 }, secret, { expiresIn: "10m" });
      const response = await getCurrent(token);
      expect(response.statusCode).toBe(200);
      expect(JWT.verify(response.body.token, secret)).toMatchObject({ ver: 2 });
      expect((await getCurrent(response.body.token)).statusCode).toBe(200);
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app).get("/events/current");

      expect(response.statusCode).toBe(401);
    });

  });
    describe("POST /dev/trigger", () => {
    let originalSecret;
    let originalEnvironment;
    beforeEach(() => {
      originalSecret = process.env.DEV_SECRET;
      originalEnvironment = process.env.NODE_ENV;
      process.env.DEV_SECRET = "test-dev-secret";
      process.env.NODE_ENV = "test";
    });
    afterEach(() => {
      if (originalSecret === undefined) delete process.env.DEV_SECRET;
      else process.env.DEV_SECRET = originalSecret;
      if (originalEnvironment === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalEnvironment;
    });

    function trigger(headers = { "x-dev-secret": "test-dev-secret" }) {
      return request(app)
        .post("/events/dev/trigger")
        .set("Authorization", `Bearer ${aliceToken}`)
        .set(headers);
    }

    test("opens today's event now, with a 120 second deadline", async () => {
      const before = Date.now();

      const response = await trigger();

      expect(response.statusCode).toBe(200);
      const { opensAt, deadlineAt } = response.body.event;
      expect(new Date(opensAt).getTime()).toBeGreaterThanOrEqual(before);
      expect(new Date(opensAt).getTime()).toBeLessThanOrEqual(Date.now());
      expect(new Date(deadlineAt) - new Date(opensAt)).toBe(120 * 1000);
    });

    test("moves today's existing event instead of adding another", async () => {
      const today = ukDateOf(new Date());
      // Direct fixture works even when the test is run after 21:00 UK time.
      const existing = await createEvent(today, 3600);
      const response = await trigger();

      expect(response.statusCode).toBe(200);
      expect(response.body.event.ukDate).toBe(today);
      expect(response.body.event._id).toBe(existing.id);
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

    test.each(["production", "staging", undefined])(
      "responds with 404 outside development/test, even with the right secret (%s)", async environment => {
        if (environment === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = environment;
        const response = await trigger();
        expect(response.statusCode).toBe(404);
        expect(await DailyEvent.countDocuments()).toBe(0);
      }
    );

    test("rejects triggers when no secret is configured", async () => {
      delete process.env.DEV_SECRET;
      expect((await trigger()).statusCode).toBe(404);
      expect(await DailyEvent.countDocuments()).toBe(0);
    });

    test("preserves the current token version when triggering an event", async () => {
      await User.updateOne({ _id: alice._id }, { tokenVersion: 2 });
      aliceToken = JWT.sign({ sub: alice.id, ver: 2 }, secret, { expiresIn: "10m" });
      const response = await trigger();
      expect(response.statusCode).toBe(200);
      expect(JWT.verify(response.body.token, secret)).toMatchObject({ ver: 2 });
    });

    test("responds with 401 when there is no token", async () => {
      const response = await request(app)
        .post("/events/dev/trigger")
        .set("x-dev-secret", "test-dev-secret");

      expect(response.statusCode).toBe(401);
    });
  });
});

describe("posting during daily events", () => {
  let alice;
  let bob;
  let aliceToken;

  beforeAll(async () => {
    await DailyEvent.init();
    await Post.init();
  });

  beforeEach(async () => {
    await User.deleteMany({});
    await Post.deleteMany({});
    await DailyEvent.deleteMany({});

    alice = await new User({
      email: "alice@email.com",
      password: "alice-password",
      username: "alice",
    }).save();
    bob = await new User({
      email: "bob@email.com",
      password: "bob-password",
      username: "bob",
    }).save();

    aliceToken = createToken(alice.id);
  });

  afterEach(async () => {
    await cleanupPostImages();
    await Post.deleteMany({});
    await DailyEvent.deleteMany({});
  });

  async function createEvent(ukDate, offsetSeconds) {
    const opensAt = new Date(Date.now() + offsetSeconds * 1000);
    const deadlineAt = new Date(opensAt.getTime() + 120 * 1000);
    return DailyEvent.create({ ukDate, opensAt, deadlineAt });
  }

  function insertPost(author, event, isLate) {
    return Post.create({ author: author._id, dailyEvent: event._id, isLate });
  }

  async function storedImageCount() {
    try {
      return (await fs.readdir(privatePostsDir)).length;
    } catch (err) {
      if (err.code === "ENOENT") return 0;
      throw err;
    }
  }

  function getCurrent() {
    return request(app)
      .get("/events/current")
      .set("Authorization", `Bearer ${aliceToken}`);
  }

  function createPost() {
    return attachPostImages(request(app)
      .post("/posts")
      .set("Authorization", `Bearer ${aliceToken}`)
      .field("caption", "hello"));
  }

  describe("GET /events/current postingStatus", () => {
    test("is not_posted when no event has opened", async () => {
      const response = await getCurrent();

      expect(response.body.postingStatus).toBe("not_posted");
    });

    test("is not_posted when the user has not posted for the current event", async () => {
      await createEvent("2030-01-01", -30);

      const response = await getCurrent();

      expect(response.body.postingStatus).toBe("not_posted");
    });

    test("is on_time when the user's post for the event was on time", async () => {
      const event = await createEvent("2030-01-01", -300);
      await insertPost(alice, event, false);

      const response = await getCurrent();

      expect(response.body.state).toBe("late");
      expect(response.body.postingStatus).toBe("on_time");
    });

    test("is late when the user's post for the event was late", async () => {
      const event = await createEvent("2030-01-01", -300);
      await insertPost(alice, event, true);

      const response = await getCurrent();

      expect(response.body.postingStatus).toBe("late");
    });

    test("ignores posts for the previous event", async () => {
      const previous = await createEvent("2030-01-01", -7200);
      await createEvent("2030-01-02", -30);
      await insertPost(alice, previous, false);

      const response = await getCurrent();

      expect(response.body.postingStatus).toBe("not_posted");
    });

    test("ignores other users' posts", async () => {
      const event = await createEvent("2030-01-01", -30);
      await insertPost(bob, event, false);

      const response = await getCurrent();

      expect(response.body.postingStatus).toBe("not_posted");
    });
  });

  describe("POST /posts", () => {
    test("responds with 403 and saves nothing when no event has opened", async () => {
      await createEvent("2030-01-01", 3600);

      const response = await createPost();

      expect(response.statusCode).toBe(403);
      expect(response.body.message).toBe("No event is open yet");
      expect(await Post.countDocuments()).toBe(0);
    });

    test("responds with 403 when there are no events at all", async () => {
      const response = await createPost();

      expect(response.statusCode).toBe(403);
      expect(await Post.countDocuments()).toBe(0);
    });

    test("accepts a post while the event is active and reports it as on_time", async () => {
      await createEvent("2030-01-01", -30);

      const response = await createPost();

      expect(response.statusCode).toBe(201);
      expect((await getCurrent()).body.postingStatus).toBe("on_time");
    });

    test("accepts a late post after the deadline and reports it as late", async () => {
      await createEvent("2030-01-01", -300);

      const response = await createPost();

      expect(response.statusCode).toBe(201);
      expect((await getCurrent()).body.postingStatus).toBe("late");
    });

    test("still accepts late posts when the next event has been scheduled but not opened", async () => {
      await createEvent("2030-01-01", -300);
      await createEvent("2030-01-02", 3600);

      const response = await createPost();

      expect(response.statusCode).toBe(201);
    });

    test("stops counting posts as late for the previous event once the next event opens", async () => {
      await createEvent("2030-01-01", -7200);
      await createEvent("2030-01-02", -30);

      const response = await createPost();
      const current = await getCurrent();

      expect(response.statusCode).toBe(201);
      expect(current.body.event.ukDate).toBe("2030-01-02");
      expect(current.body.state).toBe("active");
      expect(current.body.postingStatus).toBe("on_time");
    });

    test("links the post to the current event and marks it on time", async () => {
      const event = await createEvent("2030-01-01", -30);

      const response = await createPost();

      expect(response.statusCode).toBe(201);
      expect(response.body.dailyEvent).toBe(event.id);
      expect(response.body.isLate).toBe(false);
      const saved = await Post.findById(response.body._id);
      expect(String(saved.dailyEvent)).toBe(event.id);
      expect(saved.isLate).toBe(false);
    });

    test("marks a post after the deadline as late", async () => {
      await createEvent("2030-01-01", -300);

      const response = await createPost();

      expect(response.body.isLate).toBe(true);
      expect((await Post.findById(response.body._id)).isLate).toBe(true);
    });

    test("responds with 409 and stores no images for a second post to the same event", async () => {
      await createEvent("2030-01-01", -30);
      await createPost();
      const imagesBefore = await storedImageCount();

      const response = await createPost();

      expect(response.statusCode).toBe(409);
      expect(response.body.message).toBe("You have already posted for this event.");
      expect(await Post.countDocuments({ author: alice._id })).toBe(1);
      expect(await storedImageCount()).toBe(imagesBefore);
    });

    test("allows one post per event when two requests arrive at once", async () => {
      await createEvent("2030-01-01", -30);
      const imagesBefore = await storedImageCount();

      const responses = await Promise.all([createPost(), createPost()]);

      expect(responses.map(response => response.statusCode).sort()).toEqual([201, 409]);
      expect(await Post.countDocuments({ author: alice._id })).toBe(1);
      expect(await storedImageCount()).toBe(imagesBefore + 2);
    });

    test("allows a new post once the next event opens", async () => {
      const previous = await createEvent("2030-01-01", -7200);
      await insertPost(alice, previous, false);
      const current = await createEvent("2030-01-02", -30);

      const response = await createPost();

      expect(response.statusCode).toBe(201);
      expect(response.body.dailyEvent).toBe(current.id);
    });

    test("lets different users post to the same event", async () => {
      const event = await createEvent("2030-01-01", -30);
      await insertPost(bob, event, false);

      const response = await createPost();

      expect(response.statusCode).toBe(201);
    });
  });
});
