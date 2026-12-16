require("../mongodb_helper");
const mongoose = require("mongoose");
const Friendship = require("../../models/friendship");

const newId = () => new mongoose.Types.ObjectId();

describe("Friendship model", () => {
  beforeAll(async () => { await Friendship.init(); });
  beforeEach(async () => { await Friendship.deleteMany({}); });
  afterEach(async () => { await Friendship.deleteMany({}); });

  test("preserves direction and defaults to pending with timestamps", async () => {
    const requester = newId();
    const recipient = newId();
    const saved = await Friendship.create({ requester, recipient });
    expect(saved.requester.equals(requester)).toBe(true);
    expect(saved.recipient.equals(recipient)).toBe(true);
    expect(saved.status).toBe("pending");
    expect(saved.createdAt).toBeInstanceOf(Date);
    expect(saved.updatedAt).toBeInstanceOf(Date);
    expect(saved.pairKey).toBe(Friendship.pairKeyFor(requester, recipient));
  });

  test("acceptance updates the single relationship", async () => {
    const saved = await Friendship.create({ requester: newId(), recipient: newId() });
    const loaded = await Friendship.findById(saved._id);
    loaded.status = "accepted";
    await loaded.save();
    expect((await Friendship.findById(saved._id)).status).toBe("accepted");
    expect(await Friendship.countDocuments()).toBe(1);
  });

  test.each(["requester", "recipient"])("requires %s", async (field) => {
    const data = { requester: newId(), recipient: newId() };
    delete data[field];
    await expect(Friendship.create(data)).rejects.toThrow(new RegExp(field));
  });

  test("rejects a self request", async () => {
    const id = newId();
    await expect(Friendship.create({ requester: id, recipient: id }))
      .rejects.toThrow(/yourself/);
    expect(await Friendship.countDocuments()).toBe(0);
  });

  test("rejects invalid status", async () => {
    await expect(Friendship.create({ requester: newId(), recipient: newId(), status: "unknown" }))
      .rejects.toThrow(/status/);
  });

  test.each([false, true])("rejects duplicate pair (reverse: %s)", async (reverse) => {
    const requester = newId();
    const recipient = newId();
    await Friendship.create({ requester, recipient });
    await expect(Friendship.create({
      requester: reverse ? recipient : requester,
      recipient: reverse ? requester : recipient,
      pairKey: "attempt-to-bypass-index",
    })).rejects.toMatchObject({ code: 11000 });
    expect(await Friendship.countDocuments()).toBe(1);
  });

  test("concurrent opposite requests cannot create two records", async () => {
    const a = newId();
    const b = newId();
    const results = await Promise.allSettled([
      Friendship.create({ requester: a, recipient: b }),
      Friendship.create({ requester: b, recipient: a }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected").reason.code).toBe(11000);
    expect(await Friendship.countDocuments()).toBe(1);
  });

  test("allows different user pairs", async () => {
    const a = newId();
    await Friendship.create({ requester: a, recipient: newId() });
    await Friendship.create({ requester: newId(), recipient: a });
    expect(await Friendship.countDocuments()).toBe(2);
  });
});
