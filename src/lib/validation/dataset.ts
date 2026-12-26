import { z } from "zod";
import { DISH_VEG_TYPES } from "@/types/domain";
import { normalizeAllergens } from "@/lib/validation/allergens";

export const rawRestaurantSchema = z.object({
  id: z.string().trim().regex(/^R\d{3,}$/, "Restaurant ID must match R### format"),
  name: z.string().trim().min(1).max(200),
  city: z.string().trim().min(1).max(80),
  cuisine: z.string().trim().min(1).max(80),
  description: z.string().max(2000),
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
  rating: z.number().finite().min(0).max(5),
  open_hours: z.string().trim().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/, "Expected HH:MM-HH:MM"),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

export const rawDishSchema = z.object({
  id: z.string().trim().regex(/^D\d{4,}$/, "Dish ID must match D#### format"),
  restaurant_id: z.string().trim().regex(/^R\d{3,}$/, "Invalid restaurant_id format"),
  name: z.string().trim().min(1).max(200),
  veg_type: z.enum(DISH_VEG_TYPES),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string().trim().min(1)).transform((list) => normalizeAllergens(list)),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive().max(240),
  rating: z.number().finite().min(0).max(5),
});

export type RawRestaurant = z.infer<typeof rawRestaurantSchema>;
export type RawDish = z.infer<typeof rawDishSchema>;
