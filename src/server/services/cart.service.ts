import { eq } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/lib/db";
import { cartItems, carts } from "@/lib/db/schema";
import { estimateDeliveryEta } from "@/lib/commerce/eta";
import { calculatePricingBreakdown } from "@/lib/commerce/pricing";
import { evaluateDishSafety } from "@/lib/commerce/safety";
import { calculateLineTotalPaise, paiseToRupees } from "@/lib/utils/money";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/server/errors";
import {
  clearCartItems,
  ensureCartForUser,
  findCartByUserId,
  findCartItemByDish,
  findCartItemByIdForUser,
  findDishWithRestaurant,
  getCartWithDetails,
} from "@/server/repositories/cart.repository";
import type { CartItemView, CartView, SafeUserProfile } from "@/types/domain";

function buildEmptyCartView(user: SafeUserProfile): CartView {
  return {
    id: null,
    restaurant: null,
    items: [],
    itemCount: 0,
    totalQuantity: 0,
    eta: null,
    pricing: calculatePricingBreakdown({
      lines: [],
      budgetPaise: user.defaultBudgetPaise,
    }),
    warnings: [],
    updatedAt: null,
  };
}

export async function getUserCart(
  user: SafeUserProfile,
  db: AppDatabase = getDb()
): Promise<CartView> {
  const data = await getCartWithDetails(user.id, db);
  if (!data || data.items.length === 0) {
    return buildEmptyCartView(user);
  }

  const warnings: Array<{ code: string; message: string; dishId?: string }> = [];
  if (data.restaurant && !data.restaurant.isOpen) {
    warnings.push({
      code: "RESTAURANT_CLOSED",
      message: `${data.restaurant.name} is currently closed and cannot accept orders.`,
    });
  }

  let maxPrepMinutes = 0;
  let totalQuantity = 0;

  const items: CartItemView[] = data.items.map((row) => {
    const safety = evaluateDishSafety(
      {
        id: row.dishId,
        name: row.dishName,
        vegType: row.vegType,
        jainFriendly: row.jainFriendly,
        allergens: row.allergens,
        isAvailable: row.isAvailable,
      },
      { diet: user.diet, allergens: user.allergens }
    );

    if (!safety.allowed) {
      warnings.push({
        code: safety.reasonCode ?? "SAFETY_VIOLATION",
        message: safety.message ?? `${row.dishName} cannot be ordered.`,
        dishId: row.dishId,
      });
    }

    const priceChangedFromCart = row.storedUnitPricePaise !== row.currentPricePaise;
    if (priceChangedFromCart) {
      warnings.push({
        code: "PRICE_UPDATED",
        message: `Price for ${row.dishName} changed from ₹${paiseToRupees(row.storedUnitPricePaise)} to ₹${paiseToRupees(row.currentPricePaise)}.`,
        dishId: row.dishId,
      });
    }

    maxPrepMinutes = Math.max(maxPrepMinutes, row.prepMinutes);
    totalQuantity += row.quantity;

    // Always price from live DB price, never stale stored price or frontend input
    const lineTotalPaise = calculateLineTotalPaise(row.currentPricePaise, row.quantity);

    return {
      id: row.cartItemId,
      dishId: row.dishId,
      dishName: row.dishName,
      vegType: row.vegType,
      jainFriendly: row.jainFriendly,
      spiceLevel: row.spiceLevel,
      allergens: Array.isArray(row.allergens) ? row.allergens : [],
      prepMinutes: row.prepMinutes,
      isAvailable: row.isAvailable,
      quantity: row.quantity,
      unitPricePaise: row.currentPricePaise,
      unitPriceInr: paiseToRupees(row.currentPricePaise),
      lineTotalPaise,
      lineTotalInr: paiseToRupees(lineTotalPaise),
      priceChangedFromCart,
      safety: {
        allowed: safety.allowed,
        reasonCode: safety.reasonCode,
        message: safety.message,
        allergenStatus: safety.allergenStatus,
      },
    };
  });

  const pricing = calculatePricingBreakdown({
    lines: items.map((i) => ({ unitPricePaise: i.unitPricePaise, quantity: i.quantity })),
    budgetPaise: user.defaultBudgetPaise,
  });

  if (!pricing.budget.withinBudget) {
    warnings.push({
      code: "OVER_BUDGET",
      message: `Cart total (${pricing.totalFormatted}) exceeds your budget of ₹${pricing.budget.budgetInr} by ₹${pricing.budget.overBudgetByInr}.`,
    });
  }

  const eta = data.restaurant
    ? estimateDeliveryEta({
        prepMinutes: maxPrepMinutes || 15,
        restaurantLat: data.restaurant.lat,
        restaurantLng: data.restaurant.lng,
        restaurantCity: data.restaurant.city,
      })
    : null;

  return {
    id: data.cart.id,
    restaurant: data.restaurant
      ? {
          id: data.restaurant.id,
          name: data.restaurant.name,
          city: data.restaurant.city,
          cuisine: data.restaurant.cuisine,
          isOpen: data.restaurant.isOpen,
          openHours: data.restaurant.openHours,
        }
      : null,
    items,
    itemCount: items.length,
    totalQuantity,
    eta,
    pricing,
    warnings,
    updatedAt: data.cart.updatedAt.toISOString(),
  };
}

export async function addItemToCart(
  user: SafeUserProfile,
  input: { dishId: string; quantity: number; expectedRestaurantId?: string },
  db: AppDatabase = getDb()
): Promise<CartView> {
  const found = await findDishWithRestaurant(input.dishId, db);
  if (!found) {
    throw new NotFoundError(`Dish '${input.dishId}' not found`);
  }

  const { dish, restaurant } = found;

  if (input.expectedRestaurantId && dish.restaurantId !== input.expectedRestaurantId) {
    throw new AppError(
      `Dish '${dish.id}' does not belong to restaurant '${input.expectedRestaurantId}'. It belongs to '${dish.restaurantId}'.`,
      400,
      "DISH_RESTAURANT_MISMATCH"
    );
  }

  // Rule 6: Reject closed restaurants
  if (!restaurant.isOpen) {
    throw new AppError(
      `${restaurant.name} is currently closed and cannot accept new items.`,
      409,
      "RESTAURANT_CLOSED"
    );
  }

  // Rules 1, 2, 3, 5: Diet, allergens, conservative missing allergen metadata, availability
  const safety = evaluateDishSafety(
    {
      id: dish.id,
      name: dish.name,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
      isAvailable: dish.isAvailable,
    },
    { diet: user.diet, allergens: user.allergens }
  );
  if (!safety.allowed) {
    const statusCode = safety.reasonCode === "DISH_UNAVAILABLE" ? 409 : 422;
    throw new AppError(
      safety.message ?? "Dish is not allowed for your profile",
      statusCode,
      safety.reasonCode ?? "SAFETY_VIOLATION",
      safety.conflictingAllergens
        ? { conflictingAllergens: safety.conflictingAllergens }
        : undefined
    );
  }

  await db.transaction(async (tx) => {
    const cart = await ensureCartForUser(user.id, restaurant.id, tx as unknown as AppDatabase);
    const existingItem = await findCartItemByDish(
      cart.id,
      dish.id,
      tx as unknown as AppDatabase
    );

    if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
      throw new ConflictError(
        `Your cart already contains items from another restaurant (${cart.restaurantId}). Clear your cart before adding dishes from ${restaurant.name} (${restaurant.id}).`
      );
    }

    const nextQuantity = (existingItem?.quantity ?? 0) + input.quantity;
    if (nextQuantity > 50) {
      throw new AppError(
        "Quantity cannot exceed 50 for a single dish in the cart.",
        400,
        "QUANTITY_LIMIT_EXCEEDED"
      );
    }

    const now = new Date();
    if (!cart.restaurantId) {
      await tx
        .update(carts)
        .set({ restaurantId: restaurant.id, updatedAt: now })
        .where(eq(carts.id, cart.id));
    } else {
      await tx.update(carts).set({ updatedAt: now }).where(eq(carts.id, cart.id));
    }

    if (existingItem) {
      await tx
        .update(cartItems)
        .set({
          quantity: nextQuantity,
          unitPricePaise: dish.pricePaise,
          updatedAt: now,
        })
        .where(eq(cartItems.id, existingItem.id));
    } else {
      await tx.insert(cartItems).values({
        cartId: cart.id,
        dishId: dish.id,
        quantity: input.quantity,
        unitPricePaise: dish.pricePaise,
      });
    }
  });

  return getUserCart(user, db);
}

export async function updateCartItemQuantity(
  user: SafeUserProfile,
  cartItemId: string,
  quantity: number,
  db: AppDatabase = getDb()
): Promise<CartView> {
  const found = await findCartItemByIdForUser(cartItemId, db);
  if (!found) {
    throw new NotFoundError("Cart item not found");
  }
  if (found.cart.userId !== user.id) {
    throw new ForbiddenError("You cannot modify another user's cart");
  }

  if (!found.restaurant.isOpen) {
    throw new AppError(
      `${found.restaurant.name} is currently closed and cannot accept updates.`,
      409,
      "RESTAURANT_CLOSED"
    );
  }

  const safety = evaluateDishSafety(
    {
      id: found.dish.id,
      name: found.dish.name,
      vegType: found.dish.vegType,
      jainFriendly: found.dish.jainFriendly,
      allergens: found.dish.allergens,
      isAvailable: found.dish.isAvailable,
    },
    { diet: user.diet, allergens: user.allergens }
  );
  if (!safety.allowed) {
    throw new AppError(
      safety.message ?? "Dish is not allowed for your profile",
      safety.reasonCode === "DISH_UNAVAILABLE" ? 409 : 422,
      safety.reasonCode ?? "SAFETY_VIOLATION"
    );
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(cartItems)
      .set({
        quantity,
        unitPricePaise: found.dish.pricePaise,
        updatedAt: now,
      })
      .where(eq(cartItems.id, cartItemId));

    await tx
      .update(carts)
      .set({ updatedAt: now })
      .where(eq(carts.id, found.cart.id));
  });

  return getUserCart(user, db);
}

export async function removeCartItem(
  user: SafeUserProfile,
  cartItemId: string,
  db: AppDatabase = getDb()
): Promise<CartView> {
  const found = await findCartItemByIdForUser(cartItemId, db);
  if (!found) {
    throw new NotFoundError("Cart item not found");
  }
  if (found.cart.userId !== user.id) {
    throw new ForbiddenError("You cannot modify another user's cart");
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.delete(cartItems).where(eq(cartItems.id, cartItemId));

    const remaining = await tx
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, found.cart.id))
      .limit(1);

    await tx
      .update(carts)
      .set({
        restaurantId: remaining.length === 0 ? null : found.cart.restaurantId,
        updatedAt: now,
      })
      .where(eq(carts.id, found.cart.id));
  });

  return getUserCart(user, db);
}

export async function clearUserCart(
  user: SafeUserProfile,
  db: AppDatabase = getDb()
): Promise<CartView> {
  const cart = await findCartByUserId(user.id, db);
  if (cart) {
    await clearCartItems(cart.id, db);
  }
  return buildEmptyCartView(user);
}
