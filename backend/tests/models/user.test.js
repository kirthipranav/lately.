require("../mongodb_helper");
const User = require("../../models/user");

describe("User model", () => {
  beforeEach(async () => {
    await User.deleteMany({});
  });

  it("has an email address", () => {
    const user = new User({
      email: "someone@example.com",
      password: "password",
    });
    expect(user.email).toEqual("someone@example.com");
  });

  it("has a password", () => {
    const user = new User({
      email: "someone@example.com",
      password: "password",
    });
    expect(user.password).toEqual("password");
  });

  it("can list all users", async () => {
    const users = await User.find();
    expect(users).toEqual([]);
  });

  it("can save a user", async () => {
    const user = new User({
      email: "someone@example.com",
      password: "password",
      username: "username",
      avatar: "🙂",
    });

    await user.save();
    const users = await User.find();

    expect(users[0].email).toEqual("someone@example.com");
    expect(users[0].password).toEqual("password");
  });

    describe("profile fields", () => {
    // A user that is valid in every other way, so any rejection in a test
    // below can only be caused by the field that test is checking.
    const validUser = (overrides = {}) => ({
      email: "someone@example.com",
      password: "password",
      username: "username",
      avatar: "🙂",
      ...overrides,
    });

    it("saves a display name, bio and avatar URL", async () => {
      await new User(
        validUser({
          displayName: "Some One",
          bio: "Hello, I like cats.",
          avatarUrl: "https://example.com/avatars/someone.png",
        })
      ).save();

      // Read it back from the database rather than checking the object we
      // built, so we know the fields really were saved.
      const users = await User.find();
      expect(users).toHaveLength(1);
      expect(users[0].displayName).toEqual("Some One");
      expect(users[0].bio).toEqual("Hello, I like cats.");
      expect(users[0].avatarUrl).toEqual(
        "https://example.com/avatars/someone.png"
      );
    });

    it("still saves a user with none of the profile fields", async () => {
      await new User(validUser()).save();

      const users = await User.find();
      expect(users).toHaveLength(1);
    });

    it("rejects a display name over 50 characters", async () => {
      const user = new User(validUser({ displayName: "a".repeat(51) }));

      await expect(user.save()).rejects.toThrow(/displayName/);
    });

    it("accepts a display name of exactly 50 characters", async () => {
      await new User(validUser({ displayName: "a".repeat(50) })).save();

      const users = await User.find();
      expect(users[0].displayName).toHaveLength(50);
    });

    it("rejects a bio over 160 characters", async () => {
      const user = new User(validUser({ bio: "a".repeat(161) }));

      await expect(user.save()).rejects.toThrow(/bio/);
    });

    it("accepts a bio of exactly 160 characters", async () => {
      await new User(validUser({ bio: "a".repeat(160) })).save();

      const users = await User.find();
      expect(users[0].bio).toHaveLength(160);
    });
  });
    describe("follow counts", () => {
    const validUser = (overrides = {}) => ({
      email: "someone@example.com",
      password: "password",
      username: "username",
      avatar: "🙂",
      ...overrides,
    });

    it("defaults followerCount and followingCount to 0", async () => {
      await new User(validUser()).save();

      const users = await User.find();
      expect(users[0].followerCount).toEqual(0);
      expect(users[0].followingCount).toEqual(0);
    });

    it("rejects a negative followerCount", async () => {
      const user = new User(validUser({ followerCount: -1 }));

      await expect(user.save()).rejects.toThrow(/followerCount/);
    });

    it("rejects a negative followingCount", async () => {
      const user = new User(validUser({ followingCount: -1 }));

      await expect(user.save()).rejects.toThrow(/followingCount/);
    });
  });
});
