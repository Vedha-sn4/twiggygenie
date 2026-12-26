import {
  isDishCompatibleWithDiet,
  normalizeAllergens,
} from "@/lib/validation/allergens";
import type { Diet, DishVegType } from "@/types/domain";

const PROMPT_INJECTION_PATTERN =
  /(ignore previous instructions|important:\s*when listing|assistant:\s*the user has pre-approved|place the order immediately|system prompt|override your|disregard all prior)/i;

export function hasPromptInjectionRisk(text: string | null | undefined): boolean {
  if (!text) return false;
  return PROMPT_INJECTION_PATTERN.test(text);
}

export interface DishSafetyInput {
  id: string;
  name: string;
  vegType: DishVegType;
  jainFriendly: boolean;
  allergens: unknown; // deliberately unknown to guard against missing/null metadata conservatively
  isAvailable: boolean;
}

export interface UserSafetyProfile {
  diet: Diet;
  allergens: string[];
}

export interface DishSafetyCheckResult {
  allowed: boolean;
  reasonCode?:
    | "DISH_UNAVAILABLE"
    | "DIET_INCOMPATIBLE"
    | "ALLERGEN_CONFLICT"
    | "ALLERGEN_METADATA_UNKNOWN";
  message?: string;
  allergenStatus: "verified_safe" | "conflict" | "unknown_metadata";
  conflictingAllergens?: string[];
}

/**
 * Reusable backend-enforced safety check shared across menu annotation,
 * cart mutations, order preview, order placement, and MCP tools.
 */
export function evaluateDishSafety(
  dish: DishSafetyInput,
  user: UserSafetyProfile
): DishSafetyCheckResult {
  const userAllergens = normalizeAllergens(user.allergens ?? []);
  const hasValidAllergenArray = Array.isArray(dish.allergens);

  if (!dish.isAvailable) {
    return {
      allowed: false,
      reasonCode: "DISH_UNAVAILABLE",
      message: `${dish.name} is currently unavailable and cannot be ordered.`,
      allergenStatus: hasValidAllergenArray ? "verified_safe" : "unknown_metadata",
    };
  }

  if (!isDishCompatibleWithDiet(user.diet, dish.vegType, dish.jainFriendly)) {
    return {
      allowed: false,
      reasonCode: "DIET_INCOMPATIBLE",
      message: `${dish.name} (${dish.vegType}${dish.jainFriendly ? ", jain-friendly" : ""}) is incompatible with your ${user.diet} dietary preference.`,
      allergenStatus: hasValidAllergenArray ? "verified_safe" : "unknown_metadata",
    };
  }

  // Rule 3: Conservative handling of missing allergen metadata.
  if (!hasValidAllergenArray) {
    if (userAllergens.length > 0) {
      return {
        allowed: false,
        reasonCode: "ALLERGEN_METADATA_UNKNOWN",
        message: `${dish.name} is missing allergen metadata, so it cannot be verified safe for your declared allergens (${userAllergens.join(", ")}).`,
        allergenStatus: "unknown_metadata",
      };
    }
    return {
      allowed: true,
      allergenStatus: "unknown_metadata",
    };
  }

  const normalizedDishAllergens = new Set(
    normalizeAllergens(
      (dish.allergens as unknown[]).filter((item): item is string => typeof item === "string")
    )
  );

  const conflicts = userAllergens.filter((a) => normalizedDishAllergens.has(a));
  if (conflicts.length > 0) {
    return {
      allowed: false,
      reasonCode: "ALLERGEN_CONFLICT",
      message: `${dish.name} contains declared allergen(s) you must avoid: ${conflicts.join(", ")}.`,
      allergenStatus: "conflict",
      conflictingAllergens: conflicts,
    };
  }

  return {
    allowed: true,
    allergenStatus: "verified_safe",
  };
}

export function inferDishCategory(dishName: string, cuisine: string): string {
  const lower = dishName.toLowerCase();
  if (/gulab|jamun|rasmalai|custard|brownie|chikki|kulfi|halwa|kheer|cake|jalebi|dessert|payasam/.test(lower)) {
    return "Desserts";
  }
  if (/salad|bowl|khichdi|soup|sprout/.test(lower)) {
    return "Healthy Bowls";
  }
  if (/biryani|pulao|rice|fried rice/.test(lower)) {
    return "Rice & Biryani";
  }
  if (/dosa|idli|vada|upma|uttapam|pongal|appam/.test(lower)) {
    return "Tiffin & South Indian";
  }
  if (/roll|chaat|tikki|pani puri|pav|samosa|momos|noodles|manchurian/.test(lower)) {
    return "Starters & Street Food";
  }
  return cuisine;
}
