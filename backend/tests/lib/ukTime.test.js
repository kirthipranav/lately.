const { ukDateOf, ukTimeToUtc, addDays } = require("../../lib/ukTime");


//Testing for criteria relating to Daylight Saving

test("ukDateOf is already tomorrow at 23:30 UTC in summer", () => {
  expect(ukDateOf(new Date("2026-06-15T23:30:00Z"))).toBe("2026-06-16");
});

test("ukDateOf is still today at 23:30 UTC in winter", () => {
  expect(ukDateOf(new Date("2026-12-15T23:30:00Z"))).toBe("2026-12-15");
});

test("ukTimeToUtc follows the clock changes", () => {
  expect(ukTimeToUtc("2026-03-28", 9).toISOString()).toBe("2026-03-28T09:00:00.000Z");
  expect(ukTimeToUtc("2026-03-29", 9).toISOString()).toBe("2026-03-29T08:00:00.000Z");
  expect(ukTimeToUtc("2026-10-25", 9).toISOString()).toBe("2026-10-25T09:00:00.000Z");
});

test("addDays crosses month and year ends", () => {
  expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
});