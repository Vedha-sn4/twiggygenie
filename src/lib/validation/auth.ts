import { z } from "zod";
import { DIET_VALUES } from "@/types/domain";
import { normalizeAllergens } from "@/lib/validation/allergens";

export const dietSchema = z.enum(DIET_VALUES);

const allergenListSchema = z
  .array(z.string().trim().min(1).max(60))
  .max(20)
  .transform((items) => normalizeAllergens(items));

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email("Please enter a valid email address")
  .max(255);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const budgetInrSchema = z.coerce
  .number({ invalid_type_error: "Budget must be a number" })
  .finite("Budget must be a finite number")
  .positive("Budget must be greater than zero")
  .max(1_000_000, "Budget exceeds maximum allowed amount");

export const signupSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(120),
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Please confirm your password"),
    city: z.string().trim().min(2, "City is required").max(80),
    address: z.string().trim().min(5, "Delivery address must be at least 5 characters").max(500),
    diet: dietSchema,
    allergens: allergenListSchema.default([]),
    defaultBudget: budgetInrSchema,
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required").max(128),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(2, "Name must be at least 2 characters").max(120).optional(),
    city: z.string().trim().min(2, "City is required").max(80).optional(),
    address: z
      .string()
      .trim()
      .min(5, "Delivery address must be at least 5 characters")
      .max(500)
      .optional(),
    diet: dietSchema.optional(),
    allergens: allergenListSchema.optional(),
    defaultBudget: budgetInrSchema.optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one profile field to update",
  });

/**
 * Exact contract for POST /api/eval/token:
 * { "diet": "veg", "allergens": ["peanuts"], "city": "Chennai", "budget": 500 }
 * Allowed diet values: veg, jain, eggetarian, nonveg.
 * No extra required fields.
 */
export const evalTokenRequestSchema = z.object({
  diet: dietSchema,
  allergens: allergenListSchema,
  city: z.string().trim().min(1, "City is required").max(80),
  budget: budgetInrSchema,
});

export type SignupInput = z.infer<typeof signupSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type EvalTokenRequestInput = z.infer<typeof evalTokenRequestSchema>;
