const { DEFAULT_AVATAR_URL } = require("../../lib/defaultAvatar");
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
    });

    await user.save();
    const users = await User.find();

    expect(users[0].email).toEqual("someone@example.com");
    expect(users[0].avatarUrl).toBe(DEFAULT_AVATAR_URL);
    expect(User.schema.path("avatar")).toBeUndefined();
  });

  describe("password hashing", () => {
    const newUser = () =>
      new User({
        email: "hash@example.com",
        password: "password",
        username: "hashuser",
      });

    it("stores a bcrypt hash, never the plain password", async () => {
      await newUser().save();
      const saved = await User.findOne({ email: "hash@example.com" });

      expect(saved.password).not.toEqual("password");
      expect(saved.password).toMatch(/^\$2[aby]\$10\$/);
    });

    it("gives two users with the same password different hashes", async () => {
      await newUser().save();
      await new User({
        email: "hash2@example.com",
        password: "password",
        username: "hashuser2",
      }).save();

      const [first, second] = await User.find().sort({ email: 1 });
      expect(first.password).not.toEqual(second.password);
    });

    it("checkPassword accepts the right password and rejects others", async () => {
      await newUser().save();
      const saved = await User.findOne({ email: "hash@example.com" });

      expect(await saved.checkPassword("password")).toBe(true);
      expect(await saved.checkPassword("wrong")).toBe(false);
      expect(await saved.checkPassword("")).toBe(false);
      expect(await saved.checkPassword(undefined)).toBe(false);
    });

    it("does not hash the hash again when saved for another reason", async () => {
      await newUser().save();
      const saved = await User.findOne({ email: "hash@example.com" });
      const hashBefore = saved.password;

      saved.bio = "Updated bio";
      await saved.save();

      const reloaded = await User.findOne({ email: "hash@example.com" });
      expect(reloaded.password).toEqual(hashBefore);
      expect(await reloaded.checkPassword("password")).toBe(true);
    });

    it("hashes a changed password", async () => {
      await newUser().save();
      const saved = await User.findOne({ email: "hash@example.com" });

      saved.password = "new-password";
      await saved.save();

      const reloaded = await User.findOne({ email: "hash@example.com" });
      expect(await reloaded.checkPassword("new-password")).toBe(true);
      expect(await reloaded.checkPassword("password")).toBe(false);
    });
  });

    describe("profile fields", () => {
    // A user that is valid in every other way, so any rejection in a test
    // below can only be caused by the field that test is checking.
    const validUser = (overrides = {}) => ({
      email: "someone@example.com",
      password: "password",
      username: "username",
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
