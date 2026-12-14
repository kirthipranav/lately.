require("../mongodb_helper");

const mongoose = require("mongoose");

const Follow = require("../../models/follow");

describe("Follow model", () => {
  // Wait for the unique index to exist before the duplicate test relies on it.
  beforeAll(async () => {
    await Follow.init();
  });

  beforeEach(async () => {
    await Follow.deleteMany({});
  });

  const newId = () => new mongoose.Types.ObjectId();

  it("saves a follow with a follower and a followee", async () => {
    const followerId = newId();
    const followeeId = newId();

    await new Follow({ followerId, followeeId }).save();

    const follows = await Follow.find();
    expect(follows).toHaveLength(1);
    expect(follows[0].followerId.toString()).toEqual(followerId.toString());
    expect(follows[0].followeeId.toString()).toEqual(followeeId.toString());
  });

  it("sets createdAt automatically", async () => {
    await new Follow({ followerId: newId(), followeeId: newId() }).save();

    const follows = await Follow.find();
    expect(follows[0].createdAt).toBeInstanceOf(Date);
  });

  it("requires a followerId", async () => {
    const follow = new Follow({ followeeId: newId() });

    await expect(follow.save()).rejects.toThrow(/followerId/);
  });

  it("requires a followeeId", async () => {
    const follow = new Follow({ followerId: newId() });

    await expect(follow.save()).rejects.toThrow(/followeeId/);
  });

  it("rejects the same user following the same person twice", async () => {
    const followerId = newId();
    const followeeId = newId();
    await new Follow({ followerId, followeeId }).save();

    await expect(
      new Follow({ followerId, followeeId }).save()
    ).rejects.toMatchObject({ code: 11000 });
    expect(await Follow.countDocuments()).toEqual(1);
  });

  it("lets one user follow several different people", async () => {
    const followerId = newId();
    await new Follow({ followerId, followeeId: newId() }).save();
    await new Follow({ followerId, followeeId: newId() }).save();

    expect(await Follow.countDocuments()).toEqual(2);
  });

  it("lets several users follow the same person", async () => {
    const followeeId = newId();
    await new Follow({ followerId: newId(), followeeId }).save();
    await new Follow({ followerId: newId(), followeeId }).save();

    expect(await Follow.countDocuments()).toEqual(2);
  });

  it("treats following as one-directional", async () => {
    const a = newId();
    const b = newId();
    await new Follow({ followerId: a, followeeId: b }).save();

    // B following A back is a separate, allowed follow.
    await new Follow({ followerId: b, followeeId: a }).save();

    expect(await Follow.countDocuments()).toEqual(2);
  });
});