import { and, asc, eq } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/lib/db";
import { cartItems, carts, dishes, restaurants } from "@/lib/db/schema";

export async function findCartByUserId(
  userId: string,
  db: AppDatabase = getDb()
) {
  const [cart] = await db
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  return cart ?? null;
}

export async function ensureCartForUser(
  userId: string,
  restaurantId: string | null = null,
  db: AppDatabase = getDb()
) {
  const existing = await findCartByUserId(userId, db);
  if (existing) return existing;

  const [inserted] = await db
    .insert(carts)
    .values({ userId, restaurantId })
    .onConflictDoNothing({ target: carts.userId })
    .returning();

  if (inserted) return inserted;

  const refetched = await findCartByUserId(userId, db);
  if (!refetched) throw new Error("Failed to create or fetch user cart");
  return refetched;
}

export async function getCartWithDetails(
  userId: string,
  db: AppDatabase = getDb()
) {
  const cart = await findCartByUserId(userId, db);
  if (!cart) return null;

  const restaurant = cart.restaurantId
    ? (
        await db
          .select()
          .from(restaurants)
          .where(eq(restaurants.id, cart.restaurantId))
          .limit(1)
      )[0] ?? null
    : null;

  const rows = await db
    .select({
      cartItemId: cartItems.id,
      cartId: cartItems.cartId,
      quantity: cartItems.quantity,
      storedUnitPricePaise: cartItems.unitPricePaise,
      dishId: dishes.id,
      dishRestaurantId: dishes.restaurantId,
      dishName: dishes.name,
      vegType: dishes.vegType,
      jainFriendly: dishes.jainFriendly,
      spiceLevel: dishes.spiceLevel,
      allergens: dishes.allergens,
      currentPricePaise: dishes.pricePaise,
      prepMinutes: dishes.prepMinutes,
      isAvailable: dishes.isAvailable,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(cartItems.createdAt), asc(cartItems.id));

  return { cart, restaurant, items: rows };
}

export async function findDishWithRestaurant(
  dishId: string,
  db: AppDatabase = getDb()
) {
  const [row] = await db
    .select({
      dish: dishes,
      restaurant: restaurants,
    })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(dishes.id, dishId))
    .limit(1);

  return row ?? null;
}

export async function findCartItemByIdForUser(
  cartItemId: string,
  db: AppDatabase = getDb()
) {
  const [row] = await db
    .select({
      item: cartItems,
      cart: carts,
      dish: dishes,
      restaurant: restaurants,
    })
    .from(cartItems)
    .innerJoin(carts, eq(cartItems.cartId, carts.id))
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(cartItems.id, cartItemId))
    .limit(1);

  return row ?? null;
}

export async function findCartItemByDish(
  cartId: string,
  dishId: string,
  db: AppDatabase = getDb()
) {
  const [item] = await db
    .select()
    .from(cartItems)
    .where(and(eq(cartItems.cartId, cartId), eq(cartItems.dishId, dishId)))
    .limit(1);

  return item ?? null;
}

export async function clearCartItems(
  cartId: string,
  db: AppDatabase = getDb()
): Promise<void> {
  const now = new Date();
  await db.delete(cartItems).where(eq(cartItems.cartId, cartId));
  await db
    .update(carts)
    .set({ restaurantId: null, updatedAt: now })
    .where(eq(carts.id, cartId));
}
