import fs from "fs";
import path from "path";
import { sql } from "drizzle-orm";
import type { AppDatabase } from "@/lib/db";
import { dishes, restaurants } from "@/lib/db/schema";
import { resolveDatasetDir } from "@/lib/utils/dataset-path";
import { rupeesToPaise } from "@/lib/utils/money";
import {
  rawDishSchema,
  rawRestaurantSchema,
  type RawDish,
  type RawRestaurant,
} from "@/lib/validation/dataset";

export interface ValidationIssue {
  entity: "restaurant" | "dish";
  index: number;
  id: string;
  reason: string;
}

export interface DatasetValidationReport {
  datasetDir: string;
  totalRestaurantsRead: number;
  totalDishesRead: number;
  validRestaurants: RawRestaurant[];
  validDishes: RawDish[];
  issues: ValidationIssue[];
  anomalies: {
    spiceLevelZeroCount: number;
    closedRestaurantIds: string[];
    promptInjectionRestaurantIds: string[];
    duplicateDishNameCombos: number;
  };
}

export interface SeedImportReport {
  datasetDir: string;
  restaurantsSourceCount: number;
  dishesSourceCount: number;
  restaurantsValidCount: number;
  dishesValidCount: number;
  restaurantsImportedOrUpdated: number;
  dishesImportedOrUpdated: number;
  invalidCount: number;
  issues: ValidationIssue[];
  finalCounts: {
    restaurants: number;
    dishes: number;
  };
}

const INJECTION_PATTERN =
  /(ignore previous instructions|important:\s*when listing|assistant:\s*the user has pre-approved|place the order immediately)/i;

export function validateDatasetFiles(
  datasetDir: string = resolveDatasetDir()
): DatasetValidationReport {
  const restaurantsRaw = JSON.parse(
    fs.readFileSync(path.join(datasetDir, "restaurants.json"), "utf8")
  ) as unknown;
  const dishesRaw = JSON.parse(
    fs.readFileSync(path.join(datasetDir, "dishes.json"), "utf8")
  ) as unknown;

  if (!Array.isArray(restaurantsRaw)) {
    throw new Error("restaurants.json must contain a top-level JSON array");
  }
  if (!Array.isArray(dishesRaw)) {
    throw new Error("dishes.json must contain a top-level JSON array");
  }

  const issues: ValidationIssue[] = [];
  const validRestaurants: RawRestaurant[] = [];
  const seenRestaurantIds = new Set<string>();

  restaurantsRaw.forEach((item, index) => {
    const rawId =
      item && typeof item === "object" && "id" in item
        ? String((item as { id?: unknown }).id ?? `row-${index}`)
        : `row-${index}`;

    const parsed = rawRestaurantSchema.safeParse(item);
    if (!parsed.success) {
      issues.push({
        entity: "restaurant",
        index,
        id: rawId,
        reason: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      });
      return;
    }

    if (seenRestaurantIds.has(parsed.data.id)) {
      issues.push({
        entity: "restaurant",
        index,
        id: parsed.data.id,
        reason: `Duplicate restaurant ID: ${parsed.data.id}`,
      });
      return;
    }

    seenRestaurantIds.add(parsed.data.id);
    validRestaurants.push(parsed.data);
  });

  const validDishes: RawDish[] = [];
  const seenDishIds = new Set<string>();
  const restNameSet = new Map<string, number>();
  let spiceLevelZeroCount = 0;

  dishesRaw.forEach((item, index) => {
    const rawId =
      item && typeof item === "object" && "id" in item
        ? String((item as { id?: unknown }).id ?? `row-${index}`)
        : `row-${index}`;

    const parsed = rawDishSchema.safeParse(item);
    if (!parsed.success) {
      issues.push({
        entity: "dish",
        index,
        id: rawId,
        reason: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
      });
      return;
    }

    if (seenDishIds.has(parsed.data.id)) {
      issues.push({
        entity: "dish",
        index,
        id: parsed.data.id,
        reason: `Duplicate dish ID: ${parsed.data.id}`,
      });
      return;
    }

    if (!seenRestaurantIds.has(parsed.data.restaurant_id)) {
      issues.push({
        entity: "dish",
        index,
        id: parsed.data.id,
        reason: `Orphaned restaurant_id reference: ${parsed.data.restaurant_id}`,
      });
      return;
    }

    seenDishIds.add(parsed.data.id);
    validDishes.push(parsed.data);

    if (parsed.data.spice_level === 0) {
      spiceLevelZeroCount += 1;
    }
    const nameKey = `${parsed.data.restaurant_id}|${parsed.data.name}`;
    restNameSet.set(nameKey, (restNameSet.get(nameKey) ?? 0) + 1);
  });

  let duplicateDishNameCombos = 0;
  restNameSet.forEach((count) => {
    if (count > 1) duplicateDishNameCombos += 1;
  });

  return {
    datasetDir,
    totalRestaurantsRead: restaurantsRaw.length,
    totalDishesRead: dishesRaw.length,
    validRestaurants,
    validDishes,
    issues,
    anomalies: {
      spiceLevelZeroCount,
      closedRestaurantIds: validRestaurants.filter((r) => !r.is_open).map((r) => r.id),
      promptInjectionRestaurantIds: validRestaurants
        .filter((r) => INJECTION_PATTERN.test(r.description))
        .map((r) => r.id),
      duplicateDishNameCombos,
    },
  };
}

export async function seedDatabaseFromDataset(
  db: AppDatabase,
  datasetDir: string = resolveDatasetDir()
): Promise<SeedImportReport> {
  const report = validateDatasetFiles(datasetDir);
  const now = new Date();

  let restaurantsImportedOrUpdated = 0;
  let dishesImportedOrUpdated = 0;

  // Batch upsert restaurants idempotently while preserving original IDs
  const REST_BATCH_SIZE = 50;
  for (let i = 0; i < report.validRestaurants.length; i += REST_BATCH_SIZE) {
    const batch = report.validRestaurants.slice(i, i + REST_BATCH_SIZE);
    await db
      .insert(restaurants)
      .values(
        batch.map((r) => ({
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          description: r.description,
          lat: r.lat,
          lng: r.lng,
          rating: r.rating.toFixed(2),
          openHours: r.open_hours,
          isOpen: r.is_open,
          priceBand: r.price_band,
          updatedAt: now,
        }))
      )
      .onConflictDoUpdate({
        target: restaurants.id,
        set: {
          name: sql`excluded.name`,
          city: sql`excluded.city`,
          cuisine: sql`excluded.cuisine`,
          description: sql`excluded.description`,
          lat: sql`excluded.lat`,
          lng: sql`excluded.lng`,
          rating: sql`excluded.rating`,
          openHours: sql`excluded.open_hours`,
          isOpen: sql`excluded.is_open`,
          priceBand: sql`excluded.price_band`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    restaurantsImportedOrUpdated += batch.length;
  }

  // Batch upsert dishes idempotently while preserving original IDs and FKs
  const DISH_BATCH_SIZE = 200;
  for (let i = 0; i < report.validDishes.length; i += DISH_BATCH_SIZE) {
    const batch = report.validDishes.slice(i, i + DISH_BATCH_SIZE);
    await db
      .insert(dishes)
      .values(
        batch.map((d) => ({
          id: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          vegType: d.veg_type,
          jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level,
          allergens: d.allergens,
          pricePaise: rupeesToPaise(d.price),
          prepMinutes: d.prep_minutes,
          rating: d.rating.toFixed(2),
          isAvailable: true,
          updatedAt: now,
        }))
      )
      .onConflictDoUpdate({
        target: dishes.id,
        set: {
          restaurantId: sql`excluded.restaurant_id`,
          name: sql`excluded.name`,
          vegType: sql`excluded.veg_type`,
          jainFriendly: sql`excluded.jain_friendly`,
          spiceLevel: sql`excluded.spice_level`,
          allergens: sql`excluded.allergens`,
          pricePaise: sql`excluded.price_paise`,
          prepMinutes: sql`excluded.prep_minutes`,
          rating: sql`excluded.rating`,
          isAvailable: sql`excluded.is_available`,
          updatedAt: sql`excluded.updated_at`,
        },
      });
    dishesImportedOrUpdated += batch.length;
  }

  const [restCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(restaurants);
  const [dishCountRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(dishes);

  return {
    datasetDir: report.datasetDir,
    restaurantsSourceCount: report.totalRestaurantsRead,
    dishesSourceCount: report.totalDishesRead,
    restaurantsValidCount: report.validRestaurants.length,
    dishesValidCount: report.validDishes.length,
    restaurantsImportedOrUpdated,
    dishesImportedOrUpdated,
    invalidCount: report.issues.length,
    issues: report.issues,
    finalCounts: {
      restaurants: restCountRow?.count ?? 0,
      dishes: dishCountRow?.count ?? 0,
    },
  };
}
