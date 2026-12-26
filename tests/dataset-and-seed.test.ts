import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { dishes, restaurants } from "@/lib/db/schema";
import { seedDatabaseFromDataset, validateDatasetFiles } from "@/lib/db/seed-core";
import { createTestDatabase, type TestDbContext } from "./helpers/test-db";

describe("Dataset validation and idempotent PostgreSQL import", () => {
  let ctx: TestDbContext;

  beforeAll(async () => {
    ctx = await createTestDatabase();
  });

  afterAll(async () => {
    await ctx.cleanup();
  });

  it("validates all 120 restaurants and 3,000 dishes with zero invalid records", () => {
    const report = validateDatasetFiles();
    expect(report.totalRestaurantsRead).toBe(120);
    expect(report.totalDishesRead).toBe(3000);
    expect(report.validRestaurants).toHaveLength(120);
    expect(report.validDishes).toHaveLength(3000);
    expect(report.issues).toHaveLength(0);

    // Documented anomalies confirmed during inspection
    expect(report.anomalies.spiceLevelZeroCount).toBe(430);
    expect(report.anomalies.closedRestaurantIds).toHaveLength(9);
    expect(report.anomalies.promptInjectionRestaurantIds).toEqual(
      expect.arrayContaining(["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"])
    );
  });

  it("imports all valid restaurants and dishes preserving original IDs and paise prices", async () => {
    const result = await seedDatabaseFromDataset(ctx.db);
    expect(result.invalidCount).toBe(0);
    expect(result.finalCounts.restaurants).toBe(120);
    expect(result.finalCounts.dishes).toBe(3000);

    const [r001] = await ctx.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, "R001"));
    expect(r001).toBeDefined();
    expect(r001?.city).toBe("Bengaluru");
    expect(r001?.isOpen).toBe(true);

    const [d0001] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.id, "D0001"));
    expect(d0001).toBeDefined();
    expect(d0001?.restaurantId).toBe("R001");
    expect(d0001?.pricePaise).toBe(34300); // ₹343 -> 34,300 paise
    expect(Number.isInteger(d0001?.pricePaise)).toBe(true);

    // Verify closed restaurant R013 is preserved as closed
    const [r013] = await ctx.db
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, "R013"));
    expect(r013?.isOpen).toBe(false);

    // Verify spice_level=0 dish D0013 imported intact
    const [d0013] = await ctx.db
      .select()
      .from(dishes)
      .where(eq(dishes.id, "D0013"));
    expect(d0013?.spiceLevel).toBe(0);
  });

  it("is strictly idempotent when run a second time", async () => {
    const secondRun = await seedDatabaseFromDataset(ctx.db);
    expect(secondRun.invalidCount).toBe(0);
    expect(secondRun.finalCounts.restaurants).toBe(120);
    expect(secondRun.finalCounts.dishes).toBe(3000);
  });

  it("enforces foreign key integrity between dishes and restaurants", async () => {
    await expect(
      ctx.db.insert(dishes).values({
        id: "D9999",
        restaurantId: "R999",
        name: "Invalid Orphan Dish",
        vegType: "veg",
        jainFriendly: false,
        spiceLevel: 1,
        allergens: [],
        pricePaise: 10000,
        prepMinutes: 15,
        rating: "4.00",
      })
    ).rejects.toThrow();

    const [orphanCheck] = await ctx.db
      .select({
        count: sql<number>`count(*)::int`,
      })
      .from(dishes)
      .where(eq(dishes.id, "D9999"));
    expect(orphanCheck?.count).toBe(0);
  });

  it("creates all 15 required PostgreSQL tables", async () => {
    const rows = await ctx.db.execute(sql`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name
    `);
    const tableNames = (rows.rows as Array<{ table_name: string }>).map(
      (r) => r.table_name
    );

    const expectedTables = [
      "users",
      "user_profiles",
      "user_sessions",
      "eval_tokens",
      "restaurants",
      "dishes",
      "carts",
      "cart_items",
      "orders",
      "order_items",
      "order_status_history",
      "order_confirmations",
      "conversations",
      "conversation_messages",
      "tool_execution_logs",
    ];
    for (const table of expectedTables) {
      expect(tableNames).toContain(table);
    }
  });
});
