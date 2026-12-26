import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { getDb, type AppDatabase } from "@/lib/db";
import { dishes, restaurants } from "@/lib/db/schema";
import type { Diet, DishVegType, RestaurantSummary } from "@/types/domain";

export interface RestaurantFilterCriteria {
  city?: string;
  cuisine?: string;
  vegOnly?: boolean;
  jainOnly?: boolean;
  diet?: Diet;
  minRating?: number;
  maxPricePaise?: number;
  isOpen?: boolean;
  search?: string;
}

export interface RestaurantAggregatedRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: string;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  dishCount: number;
  matchingDishCount: number;
  minPricePaise: number | null;
  avgPrepMinutes: number | null;
  hasVegOptions: boolean;
  hasJainOptions: boolean;
}

export async function listFeaturedRestaurants(
  options: {
    city?: string;
    openOnly?: boolean;
    limit?: number;
  } = {},
  db: AppDatabase = getDb()
): Promise<RestaurantSummary[]> {
  const limit = Math.min(Math.max(options.limit ?? 6, 1), 24);
  const conditions: SQL[] = [];

  if (options.city) {
    conditions.push(ilike(restaurants.city, options.city));
  }
  if (options.openOnly !== false) {
    conditions.push(eq(restaurants.isOpen, true));
  }

  const rows = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      description: restaurants.description,
      lat: restaurants.lat,
      lng: restaurants.lng,
      rating: restaurants.rating,
      openHours: restaurants.openHours,
      isOpen: restaurants.isOpen,
      priceBand: restaurants.priceBand,
      dishCount: sql<number>`count(${dishes.id})::int`,
    })
    .from(restaurants)
    .leftJoin(dishes, eq(restaurants.id, dishes.restaurantId))
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(restaurants.id)
    .orderBy(desc(restaurants.rating), asc(restaurants.id))
    .limit(limit);

  return rows.map((row) => ({
    ...row,
    rating: Number(row.rating),
  }));
}

export async function queryRestaurantsWithDishStats(
  filters: RestaurantFilterCriteria,
  db: AppDatabase = getDb()
): Promise<RestaurantAggregatedRow[]> {
  const restConditions: SQL[] = [];
  if (filters.city) {
    restConditions.push(ilike(restaurants.city, filters.city));
  }
  if (filters.cuisine) {
    restConditions.push(ilike(restaurants.cuisine, filters.cuisine));
  }
  if (filters.minRating !== undefined) {
    restConditions.push(gte(restaurants.rating, filters.minRating.toFixed(2)));
  }
  if (filters.isOpen !== undefined) {
    restConditions.push(eq(restaurants.isOpen, filters.isOpen));
  }
  if (filters.search) {
    const term = `%${filters.search}%`;
    restConditions.push(
      or(
        ilike(restaurants.name, term),
        ilike(restaurants.cuisine, term),
        sql`exists (
          select 1 from ${dishes}
          where ${dishes.restaurantId} = ${restaurants.id}
            and ${dishes.name} ilike ${term}
        )`
      )!
    );
  }

  // Build SQL condition for matching dishes so DB-level aggregation handles veg/jain/diet/maxPrice
  const dishMatchParts: SQL[] = [sql`${dishes.isAvailable} = true`];
  if (filters.jainOnly || filters.diet === "jain") {
    dishMatchParts.push(sql`${dishes.vegType} = 'veg' AND ${dishes.jainFriendly} = true`);
  } else if (filters.vegOnly || filters.diet === "veg") {
    dishMatchParts.push(sql`${dishes.vegType} = 'veg'`);
  } else if (filters.diet === "eggetarian") {
    dishMatchParts.push(sql`${dishes.vegType} IN ('veg', 'egg')`);
  } else if (filters.diet === "nonveg") {
    dishMatchParts.push(sql`${dishes.vegType} = 'nonveg'`);
  }

  if (filters.maxPricePaise !== undefined) {
    dishMatchParts.push(sql`${dishes.pricePaise} <= ${filters.maxPricePaise}`);
  }

  const dishMatchSql = sql.join(dishMatchParts, sql` AND `);
  const needsDishMatch =
    Boolean(filters.vegOnly) ||
    Boolean(filters.jainOnly) ||
    Boolean(filters.diet) ||
    filters.maxPricePaise !== undefined;

  const matchingCountExpr = sql<number>`count(*) filter (where ${dishes.id} is not null and ${dishMatchSql})::int`;

  const rows = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      description: restaurants.description,
      lat: restaurants.lat,
      lng: restaurants.lng,
      rating: restaurants.rating,
      openHours: restaurants.openHours,
      isOpen: restaurants.isOpen,
      priceBand: restaurants.priceBand,
      dishCount: sql<number>`count(${dishes.id})::int`,
      matchingDishCount: matchingCountExpr,
      minPricePaise: sql<number | null>`min(${dishes.pricePaise}) filter (where ${dishes.id} is not null and ${dishMatchSql})::int`,
      avgPrepMinutes: sql<number | null>`round(avg(${dishes.prepMinutes}) filter (where ${dishes.id} is not null and ${dishMatchSql}))::int`,
      hasVegOptions: sql<boolean>`coalesce(bool_or(${dishes.vegType} = 'veg' and ${dishes.isAvailable} = true), false)`,
      hasJainOptions: sql<boolean>`coalesce(bool_or(${dishes.vegType} = 'veg' and ${dishes.jainFriendly} = true and ${dishes.isAvailable} = true), false)`,
    })
    .from(restaurants)
    .leftJoin(dishes, eq(restaurants.id, dishes.restaurantId))
    .where(restConditions.length > 0 ? and(...restConditions) : undefined)
    .groupBy(restaurants.id)
    .having(needsDishMatch ? sql`${matchingCountExpr} > 0` : undefined)
    .orderBy(desc(restaurants.isOpen), desc(restaurants.rating), asc(restaurants.id));

  return rows;
}

export async function findRestaurantById(
  restaurantId: string,
  db: AppDatabase = getDb()
) {
  const [row] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  return row ?? null;
}

export async function getRestaurantDishStats(
  restaurantId: string,
  db: AppDatabase = getDb()
) {
  const [row] = await db
    .select({
      totalDishes: sql<number>`count(*)::int`,
      availableDishes: sql<number>`count(*) filter (where ${dishes.isAvailable} = true)::int`,
      vegDishes: sql<number>`count(*) filter (where ${dishes.vegType} = 'veg')::int`,
      eggDishes: sql<number>`count(*) filter (where ${dishes.vegType} = 'egg')::int`,
      nonvegDishes: sql<number>`count(*) filter (where ${dishes.vegType} = 'nonveg')::int`,
      jainFriendlyDishes: sql<number>`count(*) filter (where ${dishes.jainFriendly} = true and ${dishes.vegType} = 'veg')::int`,
      minPricePaise: sql<number | null>`min(${dishes.pricePaise})::int`,
      maxPricePaise: sql<number | null>`max(${dishes.pricePaise})::int`,
      avgPrepMinutes: sql<number | null>`round(avg(${dishes.prepMinutes}))::int`,
    })
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId));

  return {
    totalDishes: row?.totalDishes ?? 0,
    availableDishes: row?.availableDishes ?? 0,
    vegDishes: row?.vegDishes ?? 0,
    eggDishes: row?.eggDishes ?? 0,
    nonvegDishes: row?.nonvegDishes ?? 0,
    jainFriendlyDishes: row?.jainFriendlyDishes ?? 0,
    minPricePaise: row?.minPricePaise ?? null,
    maxPricePaise: row?.maxPricePaise ?? null,
    avgPrepMinutes: row?.avgPrepMinutes ?? null,
  };
}

export async function queryRestaurantMenuDishes(
  restaurantId: string,
  filters: {
    vegType?: DishVegType;
    vegOnly?: boolean;
    jainOnly?: boolean;
    diet?: Diet;
    maxPricePaise?: number;
    maxSpice?: number;
    search?: string;
    includeUnavailable?: boolean;
    sort: "price_asc" | "price_desc" | "rating_desc" | "prep_asc" | "name_asc";
  },
  db: AppDatabase = getDb()
) {
  const conditions: SQL[] = [eq(dishes.restaurantId, restaurantId)];

  if (filters.includeUnavailable === false) {
    conditions.push(eq(dishes.isAvailable, true));
  }
  if (filters.vegType) {
    conditions.push(eq(dishes.vegType, filters.vegType));
  }
  if (filters.jainOnly || filters.diet === "jain") {
    conditions.push(eq(dishes.vegType, "veg"));
    conditions.push(eq(dishes.jainFriendly, true));
  } else if (filters.vegOnly || filters.diet === "veg") {
    conditions.push(eq(dishes.vegType, "veg"));
  } else if (filters.diet === "eggetarian") {
    conditions.push(inArray(dishes.vegType, ["veg", "egg"]));
  } else if (filters.diet === "nonveg") {
    conditions.push(eq(dishes.vegType, "nonveg"));
  }

  if (filters.maxPricePaise !== undefined) {
    conditions.push(lte(dishes.pricePaise, filters.maxPricePaise));
  }
  if (filters.maxSpice !== undefined) {
    conditions.push(lte(dishes.spiceLevel, filters.maxSpice));
  }
  if (filters.search) {
    conditions.push(ilike(dishes.name, `%${filters.search}%`));
  }

  const orderBy = (() => {
    switch (filters.sort) {
      case "price_asc":
        return [asc(dishes.pricePaise), asc(dishes.id)];
      case "price_desc":
        return [desc(dishes.pricePaise), asc(dishes.id)];
      case "prep_asc":
        return [asc(dishes.prepMinutes), asc(dishes.id)];
      case "name_asc":
        return [asc(dishes.name), asc(dishes.id)];
      case "rating_desc":
      default:
        return [desc(dishes.rating), asc(dishes.id)];
    }
  })();

  return db
    .select()
    .from(dishes)
    .where(and(...conditions))
    .orderBy(...orderBy);
}

export async function getCatalogCounts(db: AppDatabase = getDb()): Promise<{
  restaurants: number;
  openRestaurants: number;
  dishes: number;
  cities: number;
}> {
  const [restRow] = await db
    .select({
      total: sql<number>`count(*)::int`,
      openCount: sql<number>`count(*) filter (where ${restaurants.isOpen} = true)::int`,
      cityCount: sql<number>`count(distinct ${restaurants.city})::int`,
    })
    .from(restaurants);

  const [dishRow] = await db
    .select({
      total: sql<number>`count(*)::int`,
    })
    .from(dishes);

  return {
    restaurants: restRow?.total ?? 0,
    openRestaurants: restRow?.openCount ?? 0,
    dishes: dishRow?.total ?? 0,
    cities: restRow?.cityCount ?? 0,
  };
}
