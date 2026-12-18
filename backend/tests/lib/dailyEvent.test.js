// Pin the test settings so local development overrides cannot change assertions.
process.env.EVENT_WINDOW_START_HOUR = "9";
process.env.EVENT_WINDOW_END_HOUR = "21";
process.env.EVENT_DEADLINE_SECONDS = "120";

const DailyEvent = require("../../models/dailyEvent");

jest.mock("../../models/dailyEvent", () => ({
  findOne: jest.fn(),
  create: jest.fn(),
}));

const { pickOpensAt, ensureEvent, ensureUpcomingEvents, getCurrentEvent, isLateFor, readEventConfig } = require("../../lib/dailyEvent");
const { ukDateOf, ukTimeToUtc, addDays } = require("../../lib/ukTime");

const date = "2026-12-17";
const at = (hour) => ukTimeToUtc(date, hour); // that hour, UK time, as a Date

beforeEach(() => {
  jest.resetAllMocks();
});

describe("pickOpensAt", () => {
  test("starts at the window start when random is 0", () => {
    expect(pickOpensAt(date, at(6), () => 0)).toEqual(at(9));
  });

  test("stays inside the window", () => {
    const result = pickOpensAt(date, at(9), () => 0.999999);
    expect(result.getTime()).toBeLessThan(at(21).getTime());
  });

  test("never picks a time before now", () => {
    expect(pickOpensAt(date, at(15), () => 0)).toEqual(at(15));
  });

  test("does not round an opening back before the current millisecond", () => {
    const now = new Date(at(15).getTime() + 789);
    expect(pickOpensAt(date, now, () => 0)).toEqual(now);
  });

  test("returns null once the window is over", () => {
    expect(pickOpensAt(date, at(21))).toBeNull();
  });

  test("the window follows UK clock time in summer", () => {
    const summer = "2026-07-17";
    expect(pickOpensAt(summer, ukTimeToUtc(summer, 6), () => 0).toISOString())
      .toBe("2026-07-17T08:00:00.000Z");
  });
});

describe("createEvent", () => {
  test("returns the existing event without creating another", async () => {
    const existing = { ukDate: date };
    DailyEvent.findOne.mockResolvedValue(existing);

    expect(await ensureEvent(date)).toBe(existing);
    expect(DailyEvent.create).not.toHaveBeenCalled();
  });

  test("creates an event with a 120 second deadline", async () => {
    DailyEvent.findOne.mockResolvedValue(null);
    DailyEvent.create.mockImplementation(async (data) => data);

    const result = await ensureEvent(date, at(10), () => 0.5);

    expect(result.ukDate).toBe(date);
    expect(result.deadlineAt.getTime() - result.opensAt.getTime()).toBe(120 * 1000);
  });

  test("creates nothing once the window is over", async () => {
    DailyEvent.findOne.mockResolvedValue(null);

    expect(await ensureEvent(date, at(22))).toBeNull();
    expect(DailyEvent.create).not.toHaveBeenCalled();
  });

  test("returns the winner when two creates race (duplicate key)", async () => {
    const winner = { ukDate: date };
    DailyEvent.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce(winner);
    DailyEvent.create.mockRejectedValue({ code: 11000 });

    expect(await ensureEvent(date, at(10), () => 0.5)).toBe(winner);
  });

  test("rethrows any other database error", async () => {
    DailyEvent.findOne.mockResolvedValue(null);
    DailyEvent.create.mockRejectedValue(new Error("Database unavailable"));

    await expect(ensureEvent(date, at(10), () => 0.5)).rejects.toThrow("Database unavailable");
  });
});
describe("ensureUpcomingEvents", () => {
  test("creates today's and tomorrow's events", async () => {
    DailyEvent.findOne.mockResolvedValue(null);
    DailyEvent.create.mockResolvedValue({});

    await ensureUpcomingEvents(new Date("2026-12-17T12:00:00Z"));

    expect(DailyEvent.create).toHaveBeenCalledWith(expect.objectContaining({ ukDate: "2026-12-17" }));
    expect(DailyEvent.create).toHaveBeenCalledWith(expect.objectContaining({ ukDate: "2026-12-18" }));
  });

  test("only creates tomorrow's once today's window has closed", async () => {
    DailyEvent.findOne.mockResolvedValue(null);
    DailyEvent.create.mockResolvedValue({});

    await ensureUpcomingEvents(at(22));

    expect(DailyEvent.create).toHaveBeenCalledTimes(1);
    expect(DailyEvent.create).toHaveBeenCalledWith(expect.objectContaining({ ukDate: "2026-12-18" }));
  });

  test("does not recreate events that already exist (restart)", async () => {
    DailyEvent.findOne.mockResolvedValue({ ukDate: date });

    await ensureUpcomingEvents(new Date("2026-12-17T12:00:00Z"));

    expect(DailyEvent.create).not.toHaveBeenCalled();
  });
});

describe("getCurrentEvent", () => {
  const event = {
    opensAt: new Date("2026-12-17T12:00:00Z"),
    deadlineAt: new Date("2026-12-17T12:02:00Z"),
  };

  // First lookup = latest event that has opened, second = next event to open
  function mockQueries(current, next) {
    DailyEvent.findOne
      .mockReturnValueOnce({ sort: jest.fn().mockResolvedValue(current) })
      .mockReturnValueOnce({ sort: jest.fn().mockResolvedValue(next) });
  }

  test("waiting when no event has opened yet", async () => {
    mockQueries(null, { opensAt: new Date("2026-12-18T12:00:00Z") });

    const result = await getCurrentEvent(new Date("2026-12-17T08:00:00Z"));

    expect(result.state).toBe("waiting");
    expect(result.event).toBeNull();
  });

  test("active from the opening time up to and including the deadline", async () => {
    mockQueries(event, null);
    expect((await getCurrentEvent(event.opensAt)).state).toBe("active");

    mockQueries(event, null);
    expect((await getCurrentEvent(event.deadlineAt)).state).toBe("active");
  });

  test("late one millisecond after the deadline", async () => {
    mockQueries(event, null);

    const result = await getCurrentEvent(new Date(event.deadlineAt.getTime() + 1));

    expect(result.state).toBe("late");
  });

  test("closesAt is when the next event opens, or null if there is none", async () => {
    const next = { opensAt: new Date("2026-12-18T15:00:00Z") };

    mockQueries(event, next);
    expect((await getCurrentEvent(event.opensAt)).closesAt).toBe(next.opensAt);

    mockQueries(event, null);
    expect((await getCurrentEvent(event.opensAt)).closesAt).toBeNull();
  });
});

describe("UK time helpers", () => {
  test("the UK date changes at 23:00 UTC in summer but 00:00 UTC in winter", () => {
    expect(ukDateOf(new Date("2026-07-17T22:59:59Z"))).toBe("2026-07-17");
    expect(ukDateOf(new Date("2026-07-17T23:00:00Z"))).toBe("2026-07-18");
    expect(ukDateOf(new Date("2026-12-17T23:59:59Z"))).toBe("2026-12-17");
    expect(ukDateOf(new Date("2026-12-18T00:00:00Z"))).toBe("2026-12-18");
  });

  test("9am UK follows the clock changes", () => {
    expect(ukTimeToUtc("2026-03-28", 9).toISOString()).toBe("2026-03-28T09:00:00.000Z");
    expect(ukTimeToUtc("2026-03-29", 9).toISOString()).toBe("2026-03-29T08:00:00.000Z");
    expect(ukTimeToUtc("2026-10-24", 9).toISOString()).toBe("2026-10-24T08:00:00.000Z");
    expect(ukTimeToUtc("2026-10-25", 9).toISOString()).toBe("2026-10-25T09:00:00.000Z");
  });

  test("addDays crosses month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});


describe("readEventConfig", () => {
  test("defaults to 9am–9pm UK time and a two-minute deadline", () => {
    expect(readEventConfig({})).toEqual({
      windowStartHour: 9, windowEndHour: 21, deadlineSeconds: 120,
    });
  });

  test("allows valid whole-number settings", () => {
    expect(readEventConfig({
      EVENT_WINDOW_START_HOUR: "10",
      EVENT_WINDOW_END_HOUR: "20",
      EVENT_DEADLINE_SECONDS: "90",
    })).toEqual({ windowStartHour: 10, windowEndHour: 20, deadlineSeconds: 90 });
  });

  test.each([
    { EVENT_WINDOW_START_HOUR: "-1" },
    { EVENT_WINDOW_START_HOUR: "21" },
    { EVENT_WINDOW_START_HOUR: "9.5" },
    { EVENT_WINDOW_START_HOUR: "" },
    { EVENT_WINDOW_END_HOUR: "24" },
    { EVENT_WINDOW_END_HOUR: "8" },
    { EVENT_DEADLINE_SECONDS: "0" },
    { EVENT_DEADLINE_SECONDS: "-1" },
    { EVENT_DEADLINE_SECONDS: "NaN" },
    { EVENT_DEADLINE_SECONDS: "Infinity" },
    { EVENT_DEADLINE_SECONDS: "86401" },
  ])("rejects invalid configuration %j", env => {
    expect(() => readEventConfig(env)).toThrow();
  });
});

describe("isLateFor", () => {
  const event = { deadlineAt: new Date("2026-12-17T12:02:00Z") };

  test("is not late before the deadline", () => {
    expect(isLateFor(event, new Date("2026-12-17T12:01:00Z"))).toBe(false);
  });

  test("is not late exactly at the deadline", () => {
    expect(isLateFor(event, event.deadlineAt)).toBe(false);
  });

  test("is late one millisecond after the deadline", () => {
    expect(isLateFor(event, new Date(event.deadlineAt.getTime() + 1))).toBe(true);
  });
});
