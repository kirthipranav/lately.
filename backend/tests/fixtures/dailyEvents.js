const DailyEvent = require("../../models/dailyEvent");

async function openTestEvent() {
  await DailyEvent.deleteMany({});
  const opensAt = new Date(Date.now() - 60 * 1000);
  return DailyEvent.create({
    ukDate: "2030-01-01",
    opensAt,
    deadlineAt: new Date(opensAt.getTime() + 60 * 60 * 1000),
  });
}

module.exports = { openTestEvent };
