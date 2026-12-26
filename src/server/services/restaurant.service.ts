import { getDb, type AppDatabase } from "@/lib/db";
import { estimateDeliveryEta } from "@/lib/commerce/eta";
import {
  evaluateDishSafety,
  hasPromptInjectionRisk,
  inferDishCategory,
} from "@/lib/commerce/safety";
import { formatInrFromPaise, paiseToRupees, rupeesToPaise } from "@/lib/utils/money";
import { normalizeAllergens } from "@/lib/validation/allergens";
import { NotFoundError } from "@/server/errors";
import {
  findRestaurantById,
  getCatalogCounts,
  getRestaurantDishStats,
  listFeaturedRestaurants,
  queryRestaurantMenuDishes,
  queryRestaurantsWithDishStats,
} from "@/server/repositories/restaurant.repository";
import type {
  Diet,
  DishMenuItem,
  DishVegType,
  RestaurantDetail,
  RestaurantDiscoveryItem,
  RestaurantSummary,
  SafeUserProfile,
} from "@/types/domain";

/** Shared catalog service used by restaurant pages, commerce APIs, and MCP tools. */
export async function getDiscoveryPreview(
  options: { city?: string; limit?: number } = {},
  db: AppDatabase = getDb()
): Promise<{
  restaurants: RestaurantSummary[];
  counts: { restaurants: number; openRestaurants: number; dishes: number; cities: number };
}> {
  const [restaurants, counts] = await Promise.all([
    listFeaturedRestaurants(
      { city: options.city, openOnly: true, limit: options.limit ?? 6 },
      db
    ),
    getCatalogCounts(db),
  ]);
  return { restaurants, counts };
}

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  veg?: boolean;
  jain?: boolean;
  diet?: Diet;
  minRating?: number;
  maxPrice?: number; // INR rupees
  maxEta?: number;   // minutes
  isOpen?: boolean;
  search?: string;
  lat?: number;
  lng?: number;
  page: number;
  limit: number;
}

export async function searchRestaurants(
  params: SearchRestaurantsParams,
  db: AppDatabase = getDb()
): Promise<{
  restaurants: RestaurantDiscoveryItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}> {
  const maxPricePaise =
    params.maxPrice !== undefined ? rupeesToPaise(params.maxPrice) : undefined;

  const rows = await queryRestaurantsWithDishStats(
    {
      city: params.city,
      cuisine: params.cuisine,
      vegOnly: params.veg,
      jainOnly: params.jain,
      diet: params.diet,
      minRating: params.minRating,
      maxPricePaise,
      isOpen: params.isOpen,
      search: params.search,
    },
    db
  );

  const enriched: RestaurantDiscoveryItem[] = rows.map((row) => {
    const prepMinutes = row.avgPrepMinutes ?? 18;
    const eta = estimateDeliveryEta({
      prepMinutes,
      restaurantLat: row.lat,
      restaurantLng: row.lng,
      restaurantCity: row.city,
      userLat: params.lat,
      userLng: params.lng,
    });

    return {
      id: row.id,
      name: row.name,
      city: row.city,
      cuisine: row.cuisine,
      description: row.description,
      lat: row.lat,
      lng: row.lng,
      rating: Number(row.rating),
      openHours: row.openHours,
      isOpen: row.isOpen,
      priceBand: row.priceBand,
      dishCount: row.dishCount,
      matchingDishCount: row.matchingDishCount,
      minPricePaise: row.minPricePaise,
      minPriceInr: row.minPricePaise !== null ? paiseToRupees(row.minPricePaise) : null,
      avgPrepMinutes: row.avgPrepMinutes,
      hasVegOptions: row.hasVegOptions,
      hasJainOptions: row.hasJainOptions,
      eta,
      untrustedDescriptionWarning: hasPromptInjectionRisk(row.description),
    };
  });

  const filteredByEta =
    params.maxEta !== undefined
      ? enriched.filter((r) => r.eta.totalMinutes <= params.maxEta!)
      : enriched;

  const total = filteredByEta.length;
  const totalPages = Math.max(1, Math.ceil(total / params.limit));
  const offset = (params.page - 1) * params.limit;
  const pageItems = filteredByEta.slice(offset, offset + params.limit);

  return {
    restaurants: pageItems,
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages,
    },
  };
}

export async function getRestaurantDetail(
  restaurantId: string,
  coords: { lat?: number; lng?: number } = {},
  db: AppDatabase = getDb()
): Promise<RestaurantDetail> {
  const restaurant = await findRestaurantById(restaurantId, db);
  if (!restaurant) {
    throw new NotFoundError(`Restaurant '${restaurantId}' not found`);
  }

  const stats = await getRestaurantDishStats(restaurantId, db);
  const eta = estimateDeliveryEta({
    prepMinutes: stats.avgPrepMinutes ?? 18,
    restaurantLat: restaurant.lat,
    restaurantLng: restaurant.lng,
    restaurantCity: restaurant.city,
    userLat: coords.lat,
    userLng: coords.lng,
  });

  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    description: restaurant.description,
    lat: restaurant.lat,
    lng: restaurant.lng,
    rating: Number(restaurant.rating),
    openHours: restaurant.openHours,
    isOpen: restaurant.isOpen,
    priceBand: restaurant.priceBand,
    dishCount: stats.totalDishes,
    matchingDishCount: stats.availableDishes,
    minPricePaise: stats.minPricePaise,
    minPriceInr: stats.minPricePaise !== null ? paiseToRupees(stats.minPricePaise) : null,
    avgPrepMinutes: stats.avgPrepMinutes,
    hasVegOptions: stats.vegDishes > 0,
    hasJainOptions: stats.jainFriendlyDishes > 0,
    eta,
    untrustedDescriptionWarning: hasPromptInjectionRisk(restaurant.description),
    dishStats: {
      totalDishes: stats.totalDishes,
      availableDishes: stats.availableDishes,
      vegDishes: stats.vegDishes,
      eggDishes: stats.eggDishes,
      nonvegDishes: stats.nonvegDishes,
      jainFriendlyDishes: stats.jainFriendlyDishes,
      minPricePaise: stats.minPricePaise,
      maxPricePaise: stats.maxPricePaise,
    },
  };
}

export async function getRestaurantMenu(
  restaurantId: string,
  params: {
    vegType?: DishVegType;
    veg?: boolean;
    jain?: boolean;
    diet?: Diet;
    maxPrice?: number; // INR rupees
    maxSpice?: number;
    search?: string;
    sort: "price_asc" | "price_desc" | "rating_desc" | "prep_asc" | "name_asc";
    excludeAllergens?: string[];
    includeUnavailable?: boolean;
  },
  userProfile?: SafeUserProfile | null,
  db: AppDatabase = getDb()
): Promise<{
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    openHours: string;
    rating: number;
    untrustedDescriptionWarning: boolean;
  };
  items: DishMenuItem[];
  total: number;
}> {
  const restaurant = await findRestaurantById(restaurantId, db);
  if (!restaurant) {
    throw new NotFoundError(`Restaurant '${restaurantId}' not found`);
  }

  const maxPricePaise =
    params.maxPrice !== undefined ? rupeesToPaise(params.maxPrice) : undefined;

  const rawDishes = await queryRestaurantMenuDishes(
    restaurantId,
    {
      vegType: params.vegType,
      vegOnly: params.veg,
      jainOnly: params.jain,
      diet: params.diet,
      maxPricePaise,
      maxSpice: params.maxSpice,
      search: params.search,
      includeUnavailable: params.includeUnavailable,
      sort: params.sort,
    },
    db
  );

  const excludedSet = new Set(normalizeAllergens(params.excludeAllergens ?? []));

  const mapped: DishMenuItem[] = [];
  for (const dish of rawDishes) {
    const hasValidAllergenArray = Array.isArray(dish.allergens);
    const dishAllergens = hasValidAllergenArray ? normalizeAllergens(dish.allergens) : [];

    // If caller explicitly excludes allergens, conservatively exclude dishes with unknown metadata too
    if (excludedSet.size > 0) {
      if (!hasValidAllergenArray) continue;
      if (dishAllergens.some((a) => excludedSet.has(a))) continue;
    }

    const safetyCheck = userProfile
      ? evaluateDishSafety(
          {
            id: dish.id,
            name: dish.name,
            vegType: dish.vegType,
            jainFriendly: dish.jainFriendly,
            allergens: dish.allergens,
            isAvailable: dish.isAvailable,
          },
          { diet: userProfile.diet, allergens: userProfile.allergens }
        )
      : undefined;

    mapped.push({
      id: dish.id,
      restaurantId: dish.restaurantId,
      name: dish.name,
      description: null, // Dataset v1 does not supply per-dish descriptions
      category: inferDishCategory(dish.name, restaurant.cuisine),
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: dishAllergens,
      allergenMetadataStatus: hasValidAllergenArray ? "declared" : "unknown",
      pricePaise: dish.pricePaise,
      priceInr: paiseToRupees(dish.pricePaise),
      priceFormatted: formatInrFromPaise(dish.pricePaise),
      prepMinutes: dish.prepMinutes,
      rating: Number(dish.rating),
      isAvailable: dish.isAvailable,
      ...(safetyCheck
        ? {
            safety: {
              compatibleWithUserProfile: safetyCheck.allowed,
              reasonCode: safetyCheck.reasonCode,
              message: safetyCheck.message,
              allergenStatus: safetyCheck.allergenStatus,
            },
          }
        : {}),
    });
  }

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      isOpen: restaurant.isOpen,
      openHours: restaurant.openHours,
      rating: Number(restaurant.rating),
      untrustedDescriptionWarning: hasPromptInjectionRisk(restaurant.description),
    },
    items: mapped,
    total: mapped.length,
  };
}
