import { z } from "zod";
import { DIET_VALUES, DISH_VEG_TYPES } from "@/types/domain";
import { normalizeAllergens } from "@/lib/validation/allergens";

const optionalBooleanParam = z
  .enum(["true", "false", "1", "0"])
  .transform((val) => val === "true" || val === "1")
  .optional();

const optionalPositiveInt = z
  .string()
  .trim()
  .min(1)
  .transform((v) => Number(v))
  .refine((n) => Number.isInteger(n) && n > 0, "Must be a positive integer")
  .optional();

const optionalNonNegativeFloat = z
  .string()
  .trim()
  .min(1)
  .transform((v) => Number(v))
  .refine((n) => Number.isFinite(n) && n >= 0, "Must be a non-negative number")
  .optional();

export const restaurantQuerySchema = z.object({
  city: z.string().trim().min(1).max(80).optional(),
  cuisine: z.string().trim().min(1).max(80).optional(),
  veg: optionalBooleanParam,
  jain: optionalBooleanParam,
  diet: z.enum(DIET_VALUES).optional(),
  minRating: optionalNonNegativeFloat.refine(
    (n) => n === undefined || (n >= 0 && n <= 5),
    "minRating must be between 0 and 5"
  ),
  maxPrice: optionalPositiveInt.refine(
    (n) => n === undefined || n <= 100_000,
    "maxPrice exceeds maximum allowed"
  ),
  maxEta: optionalPositiveInt.refine(
    (n) => n === undefined || n <= 240,
    "maxEta must be <= 240 minutes"
  ),
  isOpen: optionalBooleanParam,
  search: z.string().trim().min(1).max(120).optional(),
  lat: z
    .string()
    .trim()
    .transform((v) => Number(v))
    .refine((n) => Number.isFinite(n) && n >= -90 && n <= 90, "Invalid latitude")
    .optional(),
  lng: z
    .string()
    .trim()
    .transform((v) => Number(v))
    .refine((n) => Number.isFinite(n) && n >= -180 && n <= 180, "Invalid longitude")
    .optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const menuQuerySchema = z.object({
  vegType: z.enum(DISH_VEG_TYPES).optional(),
  veg: optionalBooleanParam,
  jain: optionalBooleanParam,
  diet: z.enum(DIET_VALUES).optional(),
  maxPrice: optionalPositiveInt,
  maxSpice: z
    .string()
    .trim()
    .transform((v) => Number(v))
    .refine((n) => Number.isInteger(n) && n >= 0 && n <= 5, "maxSpice must be 0..5")
    .optional(),
  sort: z
    .enum(["price_asc", "price_desc", "rating_desc", "prep_asc", "name_asc"])
    .default("rating_desc"),
  excludeAllergens: z
    .string()
    .trim()
    .transform((s) =>
      normalizeAllergens(
        s
          .split(",")
          .map((x) => x.trim())
          .filter(Boolean)
      )
    )
    .optional(),
  includeUnavailable: z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((val) => (val === undefined ? true : val === "true" || val === "1")),
});

export const addCartItemSchema = z.object({
  dishId: z.string().trim().min(1, "dishId is required").max(40),
  quantity: z
    .number({ invalid_type_error: "quantity must be an integer" })
    .int("quantity must be an integer")
    .min(1, "quantity must be at least 1")
    .max(50, "quantity cannot exceed 50 per item"),
});

export const updateCartItemSchema = z.object({
  quantity: z
    .number({ invalid_type_error: "quantity must be an integer" })
    .int("quantity must be an integer")
    .min(1, "quantity must be at least 1")
    .max(50, "quantity cannot exceed 50 per item"),
});

export const orderPreviewSchema = z.object({
  deliveryAddress: z.string().trim().min(5).max(500).optional(),
  city: z.string().trim().min(2).max(80).optional(),
  notes: z.string().trim().max(500).optional(),
  allowOverBudget: z.boolean().optional().default(false),
});

export const placeOrderSchema = z.object({
  confirmationId: z.string().trim().min(10, "A valid confirmationId is required").max(200),
  placedVia: z.enum(["web", "mcp", "genie"]).optional().default("web"),
  highValueConfirmed: z.boolean().optional().default(false),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(2).max(300).optional(),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const uuidParamSchema = z.string().uuid("Invalid identifier format");
