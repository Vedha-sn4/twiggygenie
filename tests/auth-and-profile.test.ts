import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { users } from "@/lib/db/schema";
import { hashToken } from "@/lib/auth/tokens";
import { signupSchema, loginSchema, updateProfileSchema } from "@/lib/validation/auth";
import {
  loginUser,
  logoutSession,
  signupUser,
  validateSessionToken,
} from "@/server/services/auth.service";
import { getUserProfile, updateUserProfile } from "@/server/services/profile.service";
import { ConflictError, ForbiddenError, UnauthorizedError } from "@/server/errors";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";
import { isDishCompatibleWithDiet, hasAllergenConflict } from "@/lib/validation/allergens";

describe("Authentication, sessions, profiles, and cross-user isolation", () => {
  let ctx: TestDbContext;
  let userAId = "";
  let userASession = "";
  let userBId = "";

  beforeAll(async () => {
    ctx = await createTestDatabase();
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  it("signs up a new user with eggetarian diet and never returns password hash", async () => {
    const parsed = signupSchema.parse({
      name: "Meera Nair",
      email: "MEERA@example.com",
      password: "StrongPassword123!",
      confirmPassword: "StrongPassword123!",
      city: "Bengaluru",
      address: "100 Feet Road, Indiranagar",
      diet: "eggetarian",
      allergens: ["peanuts", "Dairy"],
      defaultBudget: 450,
    });

    const result = await signupUser(parsed, { userAgent: "vitest" }, ctx.db);
    userAId = result.user.id;
    userASession = result.sessionToken;

    expect(result.user.email).toBe("meera@example.com");
    expect(result.user.diet).toBe("eggetarian");
    expect(result.user.allergens).toEqual(["peanut", "dairy"]);
    expect(result.user.defaultBudgetPaise).toBe(45000);
    expect(result.user.defaultBudgetInr).toBe(450);
    expect("passwordHash" in result.user).toBe(false);
    expect("password_hash" in result.user).toBe(false);

    // Stored hash must be Argon2id
    const [stored] = await ctx.db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, userAId));
    expect(stored?.passwordHash.startsWith("$argon2id$")).toBe(true);
    expect(stored?.passwordHash).not.toContain("StrongPassword123!");
  });

  it("rejects duplicate email signup", async () => {
    const parsed = signupSchema.parse({
      name: "Duplicate Meera",
      email: "meera@example.com",
      password: "AnotherPassword123!",
      confirmPassword: "AnotherPassword123!",
      city: "Mumbai",
      address: "Bandra West, Mumbai",
      diet: "veg",
      allergens: [],
      defaultBudget: 300,
    });

    await expect(signupUser(parsed, {}, ctx.db)).rejects.toBeInstanceOf(ConflictError);
  });

  it("logs in with correct password and rejects incorrect password", async () => {
    const validLogin = loginSchema.parse({
      email: "meera@example.com",
      password: "StrongPassword123!",
    });
    const session = await loginUser(validLogin, {}, ctx.db);
    expect(session.user.id).toBe(userAId);
    expect("passwordHash" in session.user).toBe(false);

    await expect(
      loginUser(
        loginSchema.parse({ email: "meera@example.com", password: "WrongPassword!" }),
        {},
        ctx.db
      )
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("validates active session and invalidates on logout", async () => {
    const active = await validateSessionToken(userASession, ctx.db);
    expect(active?.id).toBe(userAId);

    // Ensure raw session token is NOT what's stored in DB
    expect(hashToken(userASession)).not.toBe(userASession);

    await logoutSession(userASession, ctx.db);
    const afterLogout = await validateSessionToken(userASession, ctx.db);
    expect(afterLogout).toBeNull();
  });

  it("allows owner profile updates and blocks cross-user reads/edits", async () => {
    const userB = await signupUser(
      signupSchema.parse({
        name: "Kabir Verma",
        email: "kabir@example.com",
        password: "KabirPassword123!",
        confirmPassword: "KabirPassword123!",
        city: "Delhi",
        address: "Hauz Khas, New Delhi",
        diet: "jain",
        allergens: ["gluten"],
        defaultBudget: 600,
      }),
      {},
      ctx.db
    );
    userBId = userB.user.id;

    // Owner update succeeds
    const updated = await updateUserProfile(
      userAId,
      userAId,
      updateProfileSchema.parse({
        city: "Chennai",
        diet: "veg",
        defaultBudget: 550,
      }),
      ctx.db
    );
    expect(updated.city).toBe("Chennai");
    expect(updated.diet).toBe("veg");
    expect(updated.defaultBudgetPaise).toBe(55000);

    // Cross-user read & edit must throw ForbiddenError
    await expect(getUserProfile(userAId, userBId, ctx.db)).rejects.toBeInstanceOf(
      ForbiddenError
    );
    await expect(
      updateUserProfile(
        userAId,
        userBId,
        updateProfileSchema.parse({ city: "Pune" }),
        ctx.db
      )
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("bridges eggetarian diet and plural allergen matching correctly", () => {
    expect(isDishCompatibleWithDiet("eggetarian", "veg", false)).toBe(true);
    expect(isDishCompatibleWithDiet("eggetarian", "egg", false)).toBe(true);
    expect(isDishCompatibleWithDiet("eggetarian", "nonveg", false)).toBe(false);
    expect(isDishCompatibleWithDiet("jain", "veg", true)).toBe(true);
    expect(isDishCompatibleWithDiet("jain", "veg", false)).toBe(false);
    expect(hasAllergenConflict(["peanuts"], ["peanut"])).toBe(true);
    expect(hasAllergenConflict(["tree nuts"], ["tree_nut"])).toBe(true);
    expect(hasAllergenConflict(["soy"], ["dairy"])).toBe(false);
  });
});
