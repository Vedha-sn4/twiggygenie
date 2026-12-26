import type { Diet, DishVegType } from "@/types/domain";

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: "peanut",
  peanuts: "peanut",
  groundnut: "peanut",
  groundnuts: "peanut",
  tree_nut: "tree_nut",
  "tree nut": "tree_nut",
  "tree nuts": "tree_nut",
  treenut: "tree_nut",
  treenuts: "tree_nut",
  tree_nuts: "tree_nut",
  nuts: "tree_nut",
  nut: "tree_nut",
  dairy: "dairy",
  milk: "dairy",
  lactose: "dairy",
  gluten: "gluten",
  wheat: "gluten",
  soy: "soy",
  soya: "soy",
  soybean: "soy",
  soybeans: "soy",
  egg: "egg",
  eggs: "egg",
  shellfish: "shellfish",
  shellfishes: "shellfish",
  prawn: "shellfish",
  prawns: "shellfish",
  shrimp: "shellfish",
  crab: "shellfish",
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, " ");
  return ALLERGEN_ALIASES[cleaned] ?? cleaned.replace(/\s+/g, "_");
}

export function normalizeAllergens(rawList: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of rawList) {
    const normalized = normalizeAllergen(item);
    if (normalized.length > 0 && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
  }
  return result;
}

/**
 * Shared diet compatibility check for future restaurant/menu/cart/MCP services.
 * Bridges user profile diet enum ("eggetarian") with dataset veg_type ("egg").
 */
export function isDishCompatibleWithDiet(
  diet: Diet,
  vegType: DishVegType,
  jainFriendly: boolean
): boolean {
  switch (diet) {
    case "jain":
      return vegType === "veg" && jainFriendly;
    case "veg":
      return vegType === "veg";
    case "eggetarian":
      return vegType === "veg" || vegType === "egg";
    case "nonveg":
      return true;
  }
}

export function hasAllergenConflict(
  userAllergens: string[],
  dishAllergens: string[]
): boolean {
  if (userAllergens.length === 0 || dishAllergens.length === 0) {
    return false;
  }
  const normalizedDish = new Set(normalizeAllergens(dishAllergens));
  return normalizeAllergens(userAllergens).some((a) => normalizedDish.has(a));
}
