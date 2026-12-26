import crypto from "crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/lib/db";
import {
  cartItems,
  carts,
  orderConfirmations,
  orderItems,
  orderStatusHistory,
  orders,
} from "@/lib/db/schema";
import { hashToken } from "@/lib/auth/tokens";
import { estimateDeliveryEta } from "@/lib/commerce/eta";
import {
  canCancelOrder,
  canTransitionOrderStatus,
  getNextOrderStatus,
} from "@/lib/commerce/order-lifecycle";
import { calculatePricingBreakdown } from "@/lib/commerce/pricing";
import { evaluateDishSafety } from "@/lib/commerce/safety";
import {
  calculateLineTotalPaise,
  formatInrFromPaise,
  paiseToRupees,
} from "@/lib/utils/money";
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/server/errors";
import { getCartWithDetails } from "@/server/repositories/cart.repository";
import {
  findConfirmationByTokenHash,
  findOrderByIdAndUser,
  findOrderDetailById,
  listOrdersForUser,
} from "@/server/repositories/order.repository";
import type {
  OrderDetailView,
  OrderPreviewResult,
  OrderStatus,
  OrderSummaryView,
  SafeUserProfile,
} from "@/types/domain";

const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes

interface SnapshotLine {
  dishId: string;
  quantity: number;
  unitPricePaise: number;
}

function computeCartHash(
  restaurantId: string,
  lines: SnapshotLine[],
  totalPaise: number
): string {
  const canonical = JSON.stringify({
    restaurantId,
    totalPaise,
    lines: [...lines]
      .sort((a, b) => a.dishId.localeCompare(b.dishId))
      .map((l) => ({
        dishId: l.dishId,
        quantity: l.quantity,
        unitPricePaise: l.unitPricePaise,
      })),
  });
  return hashToken(canonical);
}

function generateOrderNumber(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `TG-${stamp}-${suffix}`;
}

function mapOrderDetail(
  detail: NonNullable<Awaited<ReturnType<typeof findOrderDetailById>>>
): OrderDetailView {
  const { order, restaurantName, items, history } = detail;
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    restaurantId: order.restaurantId,
    restaurantName,
    confirmationId: order.confirmationId,
    status: order.status,
    deliveryAddress: order.deliveryAddress,
    city: order.city,
    notes: order.notes,
    subtotalPaise: order.subtotalPaise,
    deliveryFeePaise: order.deliveryFeePaise,
    taxPaise: order.taxPaise,
    discountPaise: order.discountPaise,
    totalPaise: order.totalPaise,
    totalInr: paiseToRupees(order.totalPaise),
    totalFormatted: formatInrFromPaise(order.totalPaise),
    etaMinutes: order.etaMinutes,
    estimatedDeliveryAt: order.estimatedDeliveryAt
      ? order.estimatedDeliveryAt.toISOString()
      : null,
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    cancellationReason: order.cancellationReason,
    isLiveTracking: false,
    trackingNote:
      "Delivery estimates are computed from preparation time and coordinates. Live GPS courier tracking is not enabled.",
    cancellable: canCancelOrder(order.status),
    nextStatus: getNextOrderStatus(order.status),
    placedVia: order.placedVia,
    itemCount: items.length,
    createdAt: order.createdAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    items: items.map((item) => ({
      id: item.id,
      dishId: item.dishId,
      dishName: item.dishNameSnapshot,
      vegType: item.vegTypeSnapshot,
      allergens: item.allergensSnapshot ?? [],
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      lineTotalPaise: item.lineTotalPaise,
    })),
    statusHistory: history.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      note: h.note,
      createdAt: h.createdAt.toISOString(),
    })),
  };
}

/**
 * Validates the authenticated user's cart completely and generates a single-use,
 * expiring confirmation ID. NEVER places an order.
 */
export async function previewOrder(
  user: SafeUserProfile,
  input: {
    deliveryAddress?: string;
    city?: string;
    notes?: string;
    allowOverBudget?: boolean;
  } = {},
  db: AppDatabase = getDb()
): Promise<OrderPreviewResult> {
  const data = await getCartWithDetails(user.id, db);
  if (!data || data.items.length === 0 || !data.restaurant) {
    throw new AppError("Your cart is empty. Add dishes before previewing an order.", 400, "CART_EMPTY");
  }

  const { cart, restaurant, items } = data;

  if (!restaurant.isOpen) {
    throw new AppError(
      `${restaurant.name} is currently closed and cannot accept orders.`,
      409,
      "RESTAURANT_CLOSED"
    );
  }

  let maxPrepMinutes = 0;
  const snapshotLines: SnapshotLine[] = [];
  const previewItems = items.map((row) => {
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
      throw new AppError(
        safety.message ?? `${row.dishName} failed safety checks.`,
        safety.reasonCode === "DISH_UNAVAILABLE" ? 409 : 422,
        safety.reasonCode ?? "SAFETY_VIOLATION"
      );
    }

    maxPrepMinutes = Math.max(maxPrepMinutes, row.prepMinutes);
    const lineTotalPaise = calculateLineTotalPaise(row.currentPricePaise, row.quantity);
    snapshotLines.push({
      dishId: row.dishId,
      quantity: row.quantity,
      unitPricePaise: row.currentPricePaise,
    });

    return {
      dishId: row.dishId,
      dishName: row.dishName,
      vegType: row.vegType,
      allergens: Array.isArray(row.allergens) ? row.allergens : [],
      quantity: row.quantity,
      unitPricePaise: row.currentPricePaise,
      lineTotalPaise,
    };
  });

  const pricing = calculatePricingBreakdown({
    lines: previewItems.map((i) => ({
      unitPricePaise: i.unitPricePaise,
      quantity: i.quantity,
    })),
    budgetPaise: user.defaultBudgetPaise,
  });

  // Rule 4: Do not silently exceed the user's budget
  if (!pricing.budget.withinBudget && !input.allowOverBudget) {
    throw new AppError(
      `Order total (${pricing.totalFormatted}) exceeds your budget of ₹${pricing.budget.budgetInr} by ₹${pricing.budget.overBudgetByInr}. Reduce items or explicitly pass allowOverBudget: true.`,
      422,
      "BUDGET_EXCEEDED",
      {
        totalPaise: pricing.totalPaise,
        budgetPaise: pricing.budget.budgetPaise,
        overBudgetByPaise: pricing.budget.overBudgetByPaise,
      }
    );
  }

  const eta = estimateDeliveryEta({
    prepMinutes: maxPrepMinutes || 15,
    restaurantLat: restaurant.lat,
    restaurantLng: restaurant.lng,
    restaurantCity: restaurant.city,
  });

  const deliveryAddress = input.deliveryAddress ?? user.address;
  const city = input.city ?? user.city;
  const notes = input.notes ?? null;

  const confirmationId = crypto.randomUUID();
  const tokenHash = hashToken(confirmationId);
  const cartHash = computeCartHash(restaurant.id, snapshotLines, pricing.totalPaise);
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  await db.insert(orderConfirmations).values({
    userId: user.id,
    cartId: cart.id,
    tokenHash,
    cartHash,
    totalPaise: pricing.totalPaise,
    cartSnapshot: {
      restaurantId: restaurant.id,
      deliveryAddress,
      city,
      notes,
      allowOverBudget: Boolean(input.allowOverBudget),
      etaMinutes: eta.totalMinutes,
      items: snapshotLines,
    },
    expiresAt,
  });

  return {
    confirmationId,
    expiresAt: expiresAt.toISOString(),
    orderPlaced: false,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
    },
    deliveryAddress,
    city,
    notes,
    items: previewItems,
    pricing,
    eta,
  };
}

/**
 * Places an order ONLY when backed by a valid, unconsumed, unexpired confirmation ID
 * belonging to the authenticated user AND matching the current live cart + prices.
 */
export async function placeOrder(
  user: SafeUserProfile,
  input: {
    confirmationId: string;
    placedVia?: "web" | "mcp" | "genie";
    highValueConfirmed?: boolean;
  },
  db: AppDatabase = getDb()
): Promise<OrderDetailView> {
  const tokenHash = hashToken(input.confirmationId);
  const existingConfirmation = await findConfirmationByTokenHash(tokenHash, db);

  if (!existingConfirmation) {
    throw new AppError(
      "Invalid confirmation ID. Request a fresh order preview before placing an order.",
      400,
      "INVALID_CONFIRMATION"
    );
  }
  if (existingConfirmation.userId !== user.id) {
    throw new ForbiddenError("This confirmation ID belongs to another user.");
  }
  if (existingConfirmation.consumedAt) {
    throw new ConflictError(
      "This confirmation ID has already been used. Request a new preview to place another order."
    );
  }
  if (existingConfirmation.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      "This confirmation ID has expired. Request a fresh order preview.",
      410,
      "CONFIRMATION_EXPIRED"
    );
  }

  const placedOrderId = await db.transaction(async (tx) => {
    const txDb = tx as unknown as AppDatabase;
    const now = new Date();

    // Atomic compare-and-set prevents duplicate concurrent order placement on the same confirmationId
    const [consumed] = await tx
      .update(orderConfirmations)
      .set({ consumedAt: now })
      .where(
        and(
          eq(orderConfirmations.id, existingConfirmation.id),
          eq(orderConfirmations.userId, user.id),
          isNull(orderConfirmations.consumedAt),
          gt(orderConfirmations.expiresAt, now)
        )
      )
      .returning();

    if (!consumed) {
      throw new ConflictError(
        "This confirmation ID has already been consumed or expired."
      );
    }

    const cartData = await getCartWithDetails(user.id, txDb);
    if (!cartData || cartData.items.length === 0 || !cartData.restaurant) {
      throw new AppError(
        "Your cart is empty. Request a new preview after adding items.",
        409,
        "CART_CHANGED"
      );
    }

    const { cart, restaurant, items } = cartData;

    if (!restaurant.isOpen) {
      throw new AppError(
        `${restaurant.name} is currently closed and cannot accept orders.`,
        409,
        "RESTAURANT_CLOSED"
      );
    }

    // Revalidate every item's availability, diet, and allergens at placement time
    const currentLines: SnapshotLine[] = [];
    let maxPrepMinutes = 0;
    const orderItemInputs = items.map((row) => {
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
        throw new AppError(
          safety.message ?? `${row.dishName} failed safety validation.`,
          safety.reasonCode === "DISH_UNAVAILABLE" ? 409 : 422,
          safety.reasonCode ?? "SAFETY_VIOLATION"
        );
      }

      maxPrepMinutes = Math.max(maxPrepMinutes, row.prepMinutes);
      currentLines.push({
        dishId: row.dishId,
        quantity: row.quantity,
        unitPricePaise: row.currentPricePaise,
      });

      return {
        dishId: row.dishId,
        dishNameSnapshot: row.dishName,
        unitPricePaise: row.currentPricePaise,
        quantity: row.quantity,
        lineTotalPaise: calculateLineTotalPaise(row.currentPricePaise, row.quantity),
        allergensSnapshot: Array.isArray(row.allergens) ? row.allergens : [],
        vegTypeSnapshot: row.vegType,
      };
    });

    const pricing = calculatePricingBreakdown({
      lines: orderItemInputs.map((i) => ({
        unitPricePaise: i.unitPricePaise,
        quantity: i.quantity,
      })),
      budgetPaise: user.defaultBudgetPaise,
    });

    if (pricing.totalPaise > 200_000 && !input.highValueConfirmed) {
      throw new AppError(
        "Orders above ₹2,000 require an additional explicit confirmation.",
        422,
        "ADDITIONAL_CONFIRMATION_REQUIRED"
      );
    }

    const snapshot = consumed.cartSnapshot as {
      restaurantId?: string;
      deliveryAddress?: string;
      city?: string;
      notes?: string | null;
      allowOverBudget?: boolean;
    };

    const currentCartHash = computeCartHash(restaurant.id, currentLines, pricing.totalPaise);
    if (
      consumed.cartId !== cart.id ||
      snapshot.restaurantId !== restaurant.id ||
      consumed.totalPaise !== pricing.totalPaise ||
      (consumed.cartHash && consumed.cartHash !== currentCartHash)
    ) {
      throw new ConflictError(
        "Your cart or item prices changed since previewing. Request a new order preview."
      );
    }

    if (!pricing.budget.withinBudget && !snapshot.allowOverBudget) {
      throw new AppError(
        `Order total (${pricing.totalFormatted}) exceeds your budget of ₹${pricing.budget.budgetInr}.`,
        422,
        "BUDGET_EXCEEDED"
      );
    }

    const eta = estimateDeliveryEta({
      prepMinutes: maxPrepMinutes || 15,
      restaurantLat: restaurant.lat,
      restaurantLng: restaurant.lng,
      restaurantCity: restaurant.city,
    });
    const estimatedDeliveryAt = new Date(now.getTime() + eta.totalMinutes * 60 * 1000);

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        orderNumber: generateOrderNumber(),
        userId: user.id,
        restaurantId: restaurant.id,
        confirmationId: consumed.id,
        status: "PLACED",
        deliveryAddress: snapshot.deliveryAddress ?? user.address,
        city: snapshot.city ?? user.city,
        subtotalPaise: pricing.subtotalPaise,
        deliveryFeePaise: pricing.deliveryFeePaise,
        taxPaise: pricing.taxPaise,
        discountPaise: pricing.discountPaise,
        totalPaise: pricing.totalPaise,
        etaMinutes: eta.totalMinutes,
        estimatedDeliveryAt,
        notes: snapshot.notes ?? null,
        placedVia: input.placedVia ?? "web",
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (!createdOrder) {
      throw new Error("Failed to insert order record");
    }

    await tx.insert(orderItems).values(
      orderItemInputs.map((item) => ({
        orderId: createdOrder.id,
        ...item,
      }))
    );

    await tx.insert(orderStatusHistory).values({
      orderId: createdOrder.id,
      fromStatus: null,
      toStatus: "PLACED",
      changedByUserId: user.id,
      note: "Order placed after explicit confirmation",
      createdAt: now,
    });

    // Clear cart ONLY after successful order creation inside the same transaction
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, updatedAt: now })
      .where(eq(carts.id, cart.id));

    return createdOrder.id;
  });

  const detail = await findOrderDetailById(placedOrderId, db);
  if (!detail) {
    throw new Error("Order created but could not be reloaded");
  }
  return mapOrderDetail(detail);
}

export async function listUserOrders(
  user: SafeUserProfile,
  params: { page: number; limit: number },
  db: AppDatabase = getDb()
): Promise<{
  orders: OrderSummaryView[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const { rows, total } = await listOrdersForUser(user.id, params.page, params.limit, db);
  return {
    orders: rows.map(({ order, restaurantName, itemCount }) => ({
      id: order.id,
      orderNumber: order.orderNumber,
      restaurantId: order.restaurantId,
      restaurantName,
      status: order.status,
      city: order.city,
      totalPaise: order.totalPaise,
      totalInr: paiseToRupees(order.totalPaise),
      totalFormatted: formatInrFromPaise(order.totalPaise),
      etaMinutes: order.etaMinutes,
      estimatedDeliveryAt: order.estimatedDeliveryAt
        ? order.estimatedDeliveryAt.toISOString()
        : null,
      itemCount,
      placedVia: order.placedVia,
      createdAt: order.createdAt.toISOString(),
      updatedAt: order.updatedAt.toISOString(),
    })),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / params.limit)),
    },
  };
}

export async function getUserOrderById(
  user: SafeUserProfile,
  orderId: string,
  db: AppDatabase = getDb()
): Promise<OrderDetailView> {
  const detail = await findOrderDetailById(orderId, db);
  if (!detail) {
    throw new NotFoundError("Order not found");
  }
  if (detail.order.userId !== user.id) {
    throw new ForbiddenError("You do not have permission to view this order");
  }
  return mapOrderDetail(detail);
}

export async function cancelUserOrder(
  user: SafeUserProfile,
  orderId: string,
  reason?: string,
  db: AppDatabase = getDb()
): Promise<OrderDetailView> {
  const detail = await findOrderDetailById(orderId, db);
  if (!detail) {
    throw new NotFoundError("Order not found");
  }
  if (detail.order.userId !== user.id) {
    throw new ForbiddenError("You do not have permission to cancel this order");
  }

  const currentStatus = detail.order.status;
  if (!canCancelOrder(currentStatus)) {
    throw new ConflictError(
      `Order cannot be cancelled while in status '${currentStatus}'. Cancellation is only allowed in PLACED or ACCEPTED status.`
    );
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(orders)
      .set({
        status: "CANCELLED",
        cancelledAt: now,
        cancellationReason: reason ?? "Cancelled by customer",
        updatedAt: now,
      })
      .where(and(eq(orders.id, orderId), eq(orders.status, currentStatus)))
      .returning();

    if (!updated) {
      throw new ConflictError("Order status changed concurrently; please refresh.");
    }

    await tx.insert(orderStatusHistory).values({
      orderId,
      fromStatus: currentStatus,
      toStatus: "CANCELLED",
      changedByUserId: user.id,
      note: reason ?? "Cancelled by customer",
      createdAt: now,
    });
  });

  return getUserOrderById(user, orderId, db);
}

/**
 * Explicit transition helper + development order lifecycle simulator.
 * Enforces valid single-step forward transitions only.
 */
export async function transitionOrderStatus(
  user: SafeUserProfile,
  orderId: string,
  targetStatus: OrderStatus,
  note?: string,
  db: AppDatabase = getDb()
): Promise<OrderDetailView> {
  const order = await findOrderByIdAndUser(orderId, user.id, db);
  if (!order) {
    const existing = await findOrderDetailById(orderId, db);
    if (!existing) throw new NotFoundError("Order not found");
    throw new ForbiddenError("You do not have permission to update this order");
  }

  if (!canTransitionOrderStatus(order.status, targetStatus)) {
    throw new ConflictError(
      `Invalid order status transition from '${order.status}' to '${targetStatus}'.`
    );
  }

  const now = new Date();
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(orders)
      .set({
        status: targetStatus,
        ...(targetStatus === "CANCELLED"
          ? { cancelledAt: now, cancellationReason: note ?? "Cancelled" }
          : {}),
        updatedAt: now,
      })
      .where(and(eq(orders.id, orderId), eq(orders.status, order.status)))
      .returning();

    if (!updated) {
      throw new ConflictError("Order status changed concurrently.");
    }

    await tx.insert(orderStatusHistory).values({
      orderId,
      fromStatus: order.status,
      toStatus: targetStatus,
      changedByUserId: user.id,
      note: note ?? `Simulated transition to ${targetStatus}`,
      createdAt: now,
    });
  });

  return getUserOrderById(user, orderId, db);
}

export async function advanceOrderStatus(
  user: SafeUserProfile,
  orderId: string,
  db: AppDatabase = getDb()
): Promise<OrderDetailView> {
  const detail = await findOrderDetailById(orderId, db);
  if (!detail) {
    throw new NotFoundError("Order not found");
  }
  if (detail.order.userId !== user.id) {
    throw new ForbiddenError("You do not have permission to advance this order");
  }

  const next = getNextOrderStatus(detail.order.status);
  if (!next) {
    throw new ConflictError(
      `Order is already in terminal status '${detail.order.status}' and cannot be advanced further.`
    );
  }

  return transitionOrderStatus(
    user,
    orderId,
    next,
    `Development lifecycle simulator: ${detail.order.status} -> ${next}`,
    db
  );
}
