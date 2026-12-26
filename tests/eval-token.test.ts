import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { evalTokens, userProfiles, users } from "@/lib/db/schema";
import { hashToken } from "@/lib/auth/tokens";
import { POST as evalTokenRoute } from "@/app/api/eval/token/route";
import { GET as meRoute } from "@/app/api/auth/me/route";
import { loginUser } from "@/server/services/auth.service";
import { authenticateEvalToken } from "@/server/services/eval-token.service";
import { UnauthorizedError } from "@/server/errors";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

describe("POST /api/eval/token exact contract and token security", () => {
  let ctx: TestDbContext;

  beforeAll(async () => {
    ctx = await createTestDatabase();
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  it("creates a fresh user, stores only hashed token, and returns exact { token } contract", async () => {
    const req = new Request("http://localhost:3000/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: ["peanuts"],
        city: "Chennai",
        budget: 500,
      }),
    });

    const res = await evalTokenRoute(req);
    expect(res.status).toBe(201);
    const body = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(body)).toEqual(["token"]);
    expect(typeof body.token).toBe("string");
    const rawToken = body.token as string;
    expect(rawToken.length).toBeGreaterThan(20);

    // Raw token must NOT exist in DB; only SHA-256 hash is stored
    const expectedHash = hashToken(rawToken);
    const [storedToken] = await ctx.db
      .select()
      .from(evalTokens)
      .where(eq(evalTokens.tokenHash, expectedHash));
    expect(storedToken).toBeDefined();
    expect(storedToken?.tokenHash).not.toBe(rawToken);
    expect(storedToken?.expiresAt.getTime()).toBeGreaterThan(Date.now());

    // Verify stored user + normalized profile
    const [profile] = await ctx.db
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, storedToken!.userId));
    expect(profile?.diet).toBe("veg");
    expect(profile?.allergens).toEqual(["peanut"]);
    expect(profile?.city).toBe("Chennai");
    expect(profile?.defaultBudgetPaise).toBe(50000);

    // Token authenticates MCP/service calls and GET /api/auth/me via Bearer header
    const authUser = await authenticateEvalToken(rawToken, ctx.db);
    expect(authUser?.id).toBe(storedToken?.userId);
    expect(authUser?.isEvalUser).toBe(true);

    const meRes = await meRoute(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { Authorization: `Bearer ${rawToken}` },
      })
    );
    expect(meRes.status).toBe(200);
    const meJson = (await meRes.json()) as { user: { id: string; diet: string; city: string } };
    expect(meJson.user.id).toBe(storedToken?.userId);
    expect(meJson.user.diet).toBe("veg");
    expect(meJson.user.city).toBe("Chennai");

    // Eval users can never log in via password auth
    const [evalUserRow] = await ctx.db
      .select()
      .from(users)
      .where(eq(users.id, storedToken!.userId));
    await expect(
      loginUser({ email: evalUserRow!.email, password: "any-password" }, {}, ctx.db)
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("accepts all 4 required diets including eggetarian and creates a fresh user each request", async () => {
    const diets = ["veg", "jain", "eggetarian", "nonveg"] as const;
    const seenUserIds = new Set<string>();
    const seenTokens = new Set<string>();

    for (const diet of diets) {
      const res = await evalTokenRoute(
        new Request("http://localhost:3000/api/eval/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            diet,
            allergens: [],
            city: "Mumbai",
            budget: 350,
          }),
        })
      );
      expect(res.status).toBe(201);
      const { token } = (await res.json()) as { token: string };
      expect(seenTokens.has(token)).toBe(false);
      seenTokens.add(token);

      const user = await authenticateEvalToken(token, ctx.db);
      expect(user?.diet).toBe(diet);
      expect(seenUserIds.has(user!.id)).toBe(false);
      seenUserIds.add(user!.id);
    }
  });

  it("rejects invalid diet, missing fields, and invalid budget", async () => {
    // Invalid diet
    const badDiet = await evalTokenRoute(
      new Request("http://localhost:3000/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: "keto",
          allergens: [],
          city: "Pune",
          budget: 400,
        }),
      })
    );
    expect(badDiet.status).toBe(400);

    // Missing required fields
    const missingFields = await evalTokenRoute(
      new Request("http://localhost:3000/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: "veg",
        }),
      })
    );
    expect(missingFields.status).toBe(400);

    // Invalid budget (negative / zero)
    const badBudget = await evalTokenRoute(
      new Request("http://localhost:3000/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          diet: "jain",
          allergens: [],
          city: "Delhi",
          budget: -100,
        }),
      })
    );
    expect(badBudget.status).toBe(400);
  });

  it("rejects bogus bearer tokens on /api/auth/me", async () => {
    const res = await meRoute(
      new Request("http://localhost:3000/api/auth/me", {
        headers: { Authorization: "Bearer invalid_token_123" },
      })
    );
    expect(res.status).toBe(401);
  });
});
