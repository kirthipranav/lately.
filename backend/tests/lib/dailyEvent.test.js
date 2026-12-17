
const DailyEvent = require("../../models/dailyEvent");

jest.mock("../../models/dailyEvent", () => ({
  findOne: jest.fn(),
  create: jest.fn()
}));

const {
  pickOpensAt,
  ensureEvent,
  ensureUpcomingEvents,
  getCurrentEvent
} = require("../../lib/dailyEvent");

const {
  ukDateOf,
  ukTimeToUtc,
  addDays
} = require("../../lib/ukTime");

describe("DailyEvent", () => {

  const date = "2026-12-17";

  const makeDate = (hour, minute = 0) =>
    ukTimeToUtc(date, hour).getTime() + minute * 60000;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe("pickOpensAt", () => {

    test("returns a Date object", () => {
      const result = pickOpensAt(
        date,
        new Date(makeDate(9)),
        () => 0.5
      );

      expect(result).toBeInstanceOf(Date);
    });

    test("selects a time inside the daily window", () => {
      const result = pickOpensAt(
        date,
        new Date(makeDate(9)),
        () => 0.5
      );

      expect(result.getTime()).toBeGreaterThanOrEqual(makeDate(9));
      expect(result.getTime()).toBeLessThan(makeDate(21));
    });

    test("never selects a time before now", () => {
      const now = new Date(makeDate(15));

      const result = pickOpensAt(date, now, () => 0);

      expect(result.getTime()).toBe(now.getTime());
    });

    test("returns earliest possible time when random is zero", () => {
      const now = new Date(makeDate(9));

      const result = pickOpensAt(date, now, () => 0);

      expect(result.getTime()).toBe(now.getTime());
    });

    test("returns a time close to window end when random approaches one", () => {
      const now = new Date(makeDate(9));

      const result = pickOpensAt(date, now, () => 0.999999);

      expect(result.getTime()).toBeLessThan(makeDate(21));
      expect(result.getTime()).toBeGreaterThan(makeDate(20));
    });

    test("returns null when current time equals window end", () => {
      const now = new Date(makeDate(21));

      expect(pickOpensAt(date, now)).toBeNull();
    });

    test("returns null after window end", () => {
      const now = new Date(makeDate(22));

      expect(pickOpensAt(date, now)).toBeNull();
    });

    test("does not select a time before window start", () => {
      const now = new Date(makeDate(6));

      const result = pickOpensAt(date, now, () => 0);

      expect(result.getTime()).toBe(makeDate(9));
    });

    test("selects from current time when called during window", () => {
      const now = new Date(makeDate(14));

      const result = pickOpensAt(date, now, () => 0);

      expect(result.getTime()).toBe(now.getTime());
    });

    test("rounds opening time down to whole seconds", () => {
      const now = new Date(makeDate(10) + 456);

      const result = pickOpensAt(date, now, () => 0.5);

      expect(result.getMilliseconds()).toBe(0);
    });

    test("supports custom random values", () => {
      const now = new Date(makeDate(9));

      const early = pickOpensAt(date, now, () => 0.25);
      const late = pickOpensAt(date, now, () => 0.75);

      expect(late.getTime()).toBeGreaterThan(early.getTime());
    });

    test("does not mutate the supplied now Date", () => {
      const now = new Date(makeDate(12));
      const original = now.getTime();

      pickOpensAt(date, now, () => 0.5);

      expect(now.getTime()).toBe(original);
    });

  });

  
  describe("ensureEvent", () => {

    test("returns existing event if already created", async () => {
      const existing = { ukDate: date };

      DailyEvent.findOne.mockResolvedValue(existing);

      const result = await ensureEvent(date);

      expect(result).toBe(existing);
      expect(DailyEvent.create).not.toHaveBeenCalled();
    });

    test("checks database using ukDate", async () => {
      DailyEvent.findOne.mockResolvedValue(null);

      await ensureEvent(
        date,
        new Date(makeDate(10)),
        () => 0.5
      );

      expect(DailyEvent.findOne).toHaveBeenCalledWith({
        ukDate: date
      });
    });

    test("creates event when none exists", async () => {
      DailyEvent.findOne.mockResolvedValue(null);

      const created = { ukDate: date };

      DailyEvent.create.mockResolvedValue(created);

      const result = await ensureEvent(
        date,
        new Date(makeDate(10)),
        () => 0.5
      );

      expect(result).toBe(created);
      expect(DailyEvent.create).toHaveBeenCalledTimes(1);
    });

    test("creates event with correct ukDate", async () => {
      DailyEvent.findOne.mockResolvedValue(null);
      DailyEvent.create.mockResolvedValue({});

      await ensureEvent(
        date,
        new Date(makeDate(10)),
        () => 0.5
      );

      expect(DailyEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ukDate: date
        })
      );
    });

    test("creates deadline exactly DEADLINE_SECONDS after opening", async () => {
      DailyEvent.findOne.mockResolvedValue(null);
      DailyEvent.create.mockImplementation(async data => data);

      const result = await ensureEvent(
        date,
        new Date(makeDate(10)),
        () => 0.5
      );

      expect(
        result.deadlineAt.getTime() - result.opensAt.getTime()
      ).toBe(Number(process.env.EVENT_DEADLINE_SECONDS ?? 300) * 1000);
    });

    test("does not create event after daily window closes", async () => {
      DailyEvent.findOne.mockResolvedValue(null);

      const result = await ensureEvent(
        date,
        new Date(makeDate(22))
      );

      expect(result).toBeNull();
      expect(DailyEvent.create).not.toHaveBeenCalled();
    });

    test("does not create event at exactly 21:00", async () => {
      DailyEvent.findOne.mockResolvedValue(null);

      const result = await ensureEvent(
        date,
        new Date(makeDate(21))
      );

      expect(result).toBeNull();
      expect(DailyEvent.create).not.toHaveBeenCalled();
    });

    test("can create event before window starts", async () => {
      DailyEvent.findOne.mockResolvedValue(null);
      DailyEvent.create.mockImplementation(async data => data);

      const result = await ensureEvent(
        date,
        new Date(makeDate(6)),
        () => 0
      );

      expect(result.opensAt.getTime()).toBe(makeDate(9));
    });

    test("handles duplicate key error", async () => {
      const existing = { ukDate: date };

      DailyEvent.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(existing);

      DailyEvent.create.mockRejectedValue({
        code: 11000
      });

      const result = await ensureEvent(
        date,
        new Date(makeDate(10)),
        () => 0.5
      );

      expect(result).toBe(existing);
      expect(DailyEvent.findOne).toHaveBeenCalledTimes(2);
    });

    test("rethrows non-duplicate database errors", async () => {
      DailyEvent.findOne.mockResolvedValue(null);

      const error = new Error("Database unavailable");

      DailyEvent.create.mockRejectedValue(error);

      await expect(
        ensureEvent(
          date,
          new Date(makeDate(10)),
          () => 0.5
        )
      ).rejects.toThrow("Database unavailable");
    });

    test("propagates errors from initial database lookup", async () => {
      DailyEvent.findOne.mockRejectedValue(
        new Error("Lookup failed")
      );

      await expect(
        ensureEvent(date)
      ).rejects.toThrow("Lookup failed");

      expect(DailyEvent.create).not.toHaveBeenCalled();
    });

    test("returns null if duplicate recovery lookup finds nothing", async () => {
      DailyEvent.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null);

      DailyEvent.create.mockRejectedValue({
        code: 11000
      });

      const result = await ensureEvent(
        date,
        new Date(makeDate(10)),
        () => 0.5
      );

      expect(result).toBeNull();
    });

  });

  
  describe("ensureUpcomingEvents", () => {

    test("ensures today's event", async () => {
      DailyEvent.findOne.mockResolvedValue(null);
      DailyEvent.create.mockResolvedValue({});

      const now = new Date("2026-12-17T12:00:00Z");

      await ensureUpcomingEvents(now);

      const today = ukDateOf(now);

      expect(DailyEvent.findOne).toHaveBeenCalledWith({
        ukDate: today
      });
    });

    test("ensures tomorrow's event", async () => {
      DailyEvent.findOne.mockResolvedValue(null);
      DailyEvent.create.mockResolvedValue({});

      const now = new Date("2026-12-17T12:00:00Z");

      await ensureUpcomingEvents(now);

      const tomorrow = addDays(ukDateOf(now), 1);

      expect(DailyEvent.findOne).toHaveBeenCalledWith({
        ukDate: tomorrow
      });
    });

    test("checks exactly two dates", async () => {
      DailyEvent.findOne.mockResolvedValue(null);
      DailyEvent.create.mockResolvedValue({});

      await ensureUpcomingEvents(
        new Date("2026-12-17T12:00:00Z")
      );

      expect(DailyEvent.findOne).toHaveBeenCalledTimes(2);
    });

    test("does not recreate existing events", async () => {
      DailyEvent.findOne.mockResolvedValue({
        ukDate: date
      });

      await ensureUpcomingEvents(
        new Date("2026-12-17T12:00:00Z")
      );

      expect(DailyEvent.create).not.toHaveBeenCalled();
    });

    test("does not create today's event after window closes", async () => {
      DailyEvent.findOne.mockResolvedValue(null);
      DailyEvent.create.mockResolvedValue({});

      await ensureUpcomingEvents(
        ukTimeToUtc(date, 22)
      );

      // Today cannot be created, but tomorrow can.
      expect(DailyEvent.create).toHaveBeenCalledTimes(1);
    });

    test("propagates database errors", async () => {
      DailyEvent.findOne.mockRejectedValue(
        new Error("Database failure")
      );

      await expect(
        ensureUpcomingEvents(
          new Date("2026-12-17T12:00:00Z")
        )
      ).rejects.toThrow("Database failure");
    });

  });

  
  describe("getCurrentEvent", () => {

    function mockQueries(current, next) {
      DailyEvent.findOne
        .mockReturnValueOnce({
          sort: jest.fn().mockResolvedValue(current)
        })
        .mockReturnValueOnce({
          sort: jest.fn().mockResolvedValue(next)
        });
    }

    test("queries for latest event that has opened", async () => {
      mockQueries(null, null);

      const now = new Date("2026-12-17T12:00:00Z");

      await getCurrentEvent(now);

      expect(DailyEvent.findOne).toHaveBeenNthCalledWith(1, {
        opensAt: { $lte: now }
      });
    });

    test("sorts current event by latest opening time", async () => {
      mockQueries(null, null);

      await getCurrentEvent();

      expect(
        DailyEvent.findOne.mock.results[0].value.sort
      ).toHaveBeenCalledWith({ opensAt: -1 });
    });

    test("queries for next future event", async () => {
      mockQueries(null, null);

      const now = new Date("2026-12-17T12:00:00Z");

      await getCurrentEvent(now);

      expect(DailyEvent.findOne).toHaveBeenNthCalledWith(2, {
        opensAt: { $gt: now }
      });
    });

    test("sorts next event by earliest opening time", async () => {
      mockQueries(null, null);

      await getCurrentEvent();

      expect(
        DailyEvent.findOne.mock.results[1].value.sort
      ).toHaveBeenCalledWith({ opensAt: 1 });
    });

    test("returns waiting when no event has opened", async () => {
      mockQueries(null, null);

      const result = await getCurrentEvent();

      expect(result.state).toBe("waiting");
      expect(result.event).toBeNull();
    });

    test("returns waiting when only a future event exists", async () => {
      const next = {
        opensAt: new Date("2026-12-18T12:00:00Z")
      };

      mockQueries(null, next);

      const result = await getCurrentEvent();

      expect(result.state).toBe("waiting");
      expect(result.event).toBeNull();
    });

    test("returns active before deadline", async () => {
      const event = {
        opensAt: new Date("2026-12-17T12:00:00Z"),
        deadlineAt: new Date("2026-12-17T12:05:00Z")
      };

      mockQueries(event, null);

      const result = await getCurrentEvent(
        new Date("2026-12-17T12:02:00Z")
      );

      expect(result.state).toBe("active");
      expect(result.event).toBe(event);
    });

    test("returns active at exact opening time", async () => {
      const event = {
        opensAt: new Date("2026-12-17T12:00:00Z"),
        deadlineAt: new Date("2026-12-17T12:05:00Z")
      };

      mockQueries(event, null);

      const result = await getCurrentEvent(
        new Date("2026-12-17T12:00:00Z")
      );

      expect(result.state).toBe("active");
    });

    test("returns active at exact deadline", async () => {
      const deadline = new Date("2026-12-17T12:05:00Z");

      const event = {
        opensAt: new Date("2026-12-17T12:00:00Z"),
        deadlineAt: deadline
      };

      mockQueries(event, null);

      const result = await getCurrentEvent(deadline);

      expect(result.state).toBe("active");
    });

    test("returns late one millisecond after deadline", async () => {
      const deadline = new Date("2026-12-17T12:05:00Z");

      const event = {
        opensAt: new Date("2026-12-17T12:00:00Z"),
        deadlineAt: deadline
      };

      mockQueries(event, null);

      const result = await getCurrentEvent(
        new Date(deadline.getTime() + 1)
      );

      expect(result.state).toBe("late");
    });

    test("returns late several minutes after deadline", async () => {
      const event = {
        opensAt: new Date("2026-12-17T12:00:00Z"),
        deadlineAt: new Date("2026-12-17T12:05:00Z")
      };

      mockQueries(event, null);

      const result = await getCurrentEvent(
        new Date("2026-12-17T12:20:00Z")
      );

      expect(result.state).toBe("late");
    });

    test("returns current event in response", async () => {
      const event = {
        opensAt: new Date("2026-12-17T12:00:00Z"),
        deadlineAt: new Date("2026-12-17T12:05:00Z")
      };

      mockQueries(event, null);

      const result = await getCurrentEvent(
        new Date("2026-12-17T12:02:00Z")
      );

      expect(result.event).toBe(event);
    });

    test("returns null closesAt when no next event exists", async () => {
      mockQueries(null, null);

      const result = await getCurrentEvent();

      expect(result.closesAt).toBeNull();
    });

    test("returns null nextOpensAt when no next event exists", async () => {
      mockQueries(null, null);

      const result = await getCurrentEvent();

      expect(result.nextOpensAt).toBeNull();
    });

    test("returns next event opening time", async () => {
      const next = {
        opensAt: new Date("2026-12-18T15:00:00Z")
      };

      mockQueries(null, next);

      const result = await getCurrentEvent();

      expect(result.closesAt).toBe(next.opensAt);
      expect(result.nextOpensAt).toBe(next.opensAt);
    });

    test("returns correct response structure", async () => {
      mockQueries(null, null);

      const result = await getCurrentEvent();

      expect(result).toHaveProperty("state");
      expect(result).toHaveProperty("event");
      expect(result).toHaveProperty("closesAt");
      expect(result).toHaveProperty("nextOpensAt");
    });

    test("propagates current event query errors", async () => {
      DailyEvent.findOne.mockReturnValueOnce({
        sort: jest.fn().mockRejectedValue(
          new Error("Current lookup failed")
        )
      });

      await expect(
        getCurrentEvent()
      ).rejects.toThrow("Current lookup failed");
    });

    test("propagates next event query errors", async () => {
      DailyEvent.findOne
        .mockReturnValueOnce({
          sort: jest.fn().mockResolvedValue(null)
        })
        .mockReturnValueOnce({
          sort: jest.fn().mockRejectedValue(
            new Error("Next lookup failed")
          )
        });

      await expect(
        getCurrentEvent()
      ).rejects.toThrow("Next lookup failed");
    });

  });

  // =====================================================
  // UK DATE / TIME INTEGRATION
  // =====================================================

  describe("UK timezone integration", () => {

    test("identifies UK date correctly during winter", () => {
      const now = new Date("2026-12-17T01:00:00Z");

      expect(ukDateOf(now)).toBe("2026-12-17");
    });

    test("identifies UK date correctly during summer", () => {
      const now = new Date("2026-07-17T23:30:00Z");

      expect(ukDateOf(now)).toBe("2026-07-18");
    });

    test("converts UK opening time correctly during winter", () => {
      const result = ukTimeToUtc("2026-12-17", 9);

      expect(result.toISOString()).toBe(
        "2026-12-17T09:00:00.000Z"
      );
    });

    test("converts UK opening time correctly during summer", () => {
      const result = ukTimeToUtc("2026-07-17", 9);

      expect(result.toISOString()).toBe(
        "2026-07-17T08:00:00.000Z"
      );
    });

    test("handles UK date crossing midnight", () => {
      const now = new Date("2026-12-17T23:30:00Z");

      expect(ukDateOf(now)).toBe("2026-12-17");
    });

    test("handles daylight saving transition in spring", () => {
      const result = ukTimeToUtc("2026-03-30", 9);

      expect(result.toISOString()).toBe(
        "2026-03-30T08:00:00.000Z"
      );
    });

    test("handles daylight saving transition in autumn", () => {
      const result = ukTimeToUtc("2026-10-26", 9);

      expect(result.toISOString()).toBe(
        "2026-10-26T09:00:00.000Z"
      );
    });

    test("addDays moves to the next calendar date", () => {
      expect(addDays("2026-12-17", 1)).toBe("2026-12-18");
    });

    test("addDays handles month boundaries", () => {
      expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    });

    test("addDays handles leap years", () => {
      expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    });

  });

});
