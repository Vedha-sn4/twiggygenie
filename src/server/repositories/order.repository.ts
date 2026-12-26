import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/lib/db";
import {
  orderConfirmations,
  orderItems,
  orderStatusHistory,
  orders,
  restaurants,
} from "@/lib/db/schema";

export async function findConfirmationByTokenHash(
  tokenHash: string,
  db: AppDatabase = getDb()
) {
  const [row] = await db
    .select()
    .from(orderConfirmations)
    .where(eq(orderConfirmations.tokenHash, tokenHash))
    .limit(1);

  return row ?? null;
}

export async function listOrdersForUser(
  userId: string,
  page: number,
  limit: number,
  db: AppDatabase = getDb()
) {
  const offset = (page - 1) * limit;

  const [countRow] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(orders)
    .where(eq(orders.userId, userId));

  const rows = await db
    .select({
      order: orders,
      restaurantName: restaurants.name,
      itemCount: sql<number>`count(${orderItems.id})::int`,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .leftJoin(orderItems, eq(orders.id, orderItems.orderId))
    .where(eq(orders.userId, userId))
    .groupBy(orders.id, restaurants.name)
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(limit)
    .offset(offset);

  return {
    rows,
    total: countRow?.total ?? 0,
  };
}

export async function findOrderDetailById(
  orderId: string,
  db: AppDatabase = getDb()
) {
  const [orderRow] = await db
    .select({
      order: orders,
      restaurantName: restaurants.name,
    })
    .from(orders)
    .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!orderRow) return null;

  const [items, history] = await Promise.all([
    db
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(orderItems.createdAt), asc(orderItems.id)),
    db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, orderId))
      .orderBy(asc(orderStatusHistory.createdAt), asc(orderStatusHistory.id)),
  ]);

  return {
    order: orderRow.order,
    restaurantName: orderRow.restaurantName,
    items,
    history,
  };
}

export async function findOrderByIdAndUser(
  orderId: string,
  userId: string,
  db: AppDatabase = getDb()
) {
  const [row] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
    .limit(1);

  return row ?? null;
}
