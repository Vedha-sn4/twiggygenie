import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

// ============================================================================
// PostgreSQL Enums
// ============================================================================

export const dietEnum = pgEnum("diet_enum", ["veg", "nonveg", "jain", "eggetarian"]);

export const dishVegTypeEnum = pgEnum("dish_veg_type_enum", ["veg", "nonveg", "egg"]);

export const orderStatusEnum = pgEnum("order_status_enum", [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);

export const conversationRoleEnum = pgEnum("conversation_role_enum", [
  "user",
  "assistant",
  "system",
  "tool",
]);

// ============================================================================
// 1. users
// ============================================================================

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    isEvalUser: boolean("is_eval_user").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    emailUniqueIdx: uniqueIndex("users_email_unique_idx").on(table.email),
    isEvalIdx: index("users_is_eval_idx").on(table.isEvalUser),
  })
);

// ============================================================================
// 2. user_profiles
// ============================================================================

export const userProfiles = pgTable(
  "user_profiles",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    address: text("address").notNull(),
    city: text("city").notNull(),
    diet: dietEnum("diet").notNull(),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    defaultBudgetPaise: integer("default_budget_paise").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    cityIdx: index("user_profiles_city_idx").on(table.city),
    dietIdx: index("user_profiles_diet_idx").on(table.diet),
    budgetPositiveCheck: check(
      "user_profiles_budget_positive_check",
      sql`${table.defaultBudgetPaise} > 0`
    ),
  })
);

// ============================================================================
// 3. user_sessions
// ============================================================================

export const userSessions = pgTable(
  "user_sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    userAgent: text("user_agent"),
    ipAddress: text("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tokenHashUniqueIdx: uniqueIndex("user_sessions_token_hash_unique_idx").on(table.tokenHash),
    userIdIdx: index("user_sessions_user_id_idx").on(table.userId),
    expiresAtIdx: index("user_sessions_expires_at_idx").on(table.expiresAt),
  })
);

// ============================================================================
// 4. eval_tokens
// ============================================================================

export const evalTokens = pgTable(
  "eval_tokens",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    tokenPrefix: text("token_prefix").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tokenHashUniqueIdx: uniqueIndex("eval_tokens_token_hash_unique_idx").on(table.tokenHash),
    userIdIdx: index("eval_tokens_user_id_idx").on(table.userId),
    expiresAtIdx: index("eval_tokens_expires_at_idx").on(table.expiresAt),
  })
);

// ============================================================================
// 5. restaurants (preserves original dataset IDs R001–R120)
// ============================================================================

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").notNull(),
    cuisine: text("cuisine").notNull(),
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: numeric("rating", { precision: 3, scale: 2 }).notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull().default(true),
    priceBand: integer("price_band").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    cityIdx: index("restaurants_city_idx").on(table.city),
    cuisineIdx: index("restaurants_cuisine_idx").on(table.cuisine),
    isOpenIdx: index("restaurants_is_open_idx").on(table.isOpen),
    cityOpenRatingIdx: index("restaurants_city_open_rating_idx").on(
      table.city,
      table.isOpen,
      table.rating
    ),
    priceBandCheck: check(
      "restaurants_price_band_check",
      sql`${table.priceBand} >= 1 AND ${table.priceBand} <= 4`
    ),
    ratingCheck: check(
      "restaurants_rating_check",
      sql`${table.rating} >= 0 AND ${table.rating} <= 5`
    ),
  })
);

// ============================================================================
// 6. dishes (preserves original dataset IDs D0001–D3000)
// ============================================================================

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    vegType: dishVegTypeEnum("veg_type").notNull(),
    jainFriendly: boolean("jain_friendly").notNull().default(false),
    spiceLevel: integer("spice_level").notNull(),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    pricePaise: integer("price_paise").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: numeric("rating", { precision: 3, scale: 2 }).notNull(),
    isAvailable: boolean("is_available").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    restaurantIdIdx: index("dishes_restaurant_id_idx").on(table.restaurantId),
    vegTypeIdx: index("dishes_veg_type_idx").on(table.vegType),
    jainIdx: index("dishes_jain_friendly_idx").on(table.jainFriendly),
    priceIdx: index("dishes_price_paise_idx").on(table.pricePaise),
    spiceCheck: check(
      "dishes_spice_level_check",
      sql`${table.spiceLevel} >= 0 AND ${table.spiceLevel} <= 5`
    ),
    pricePositiveCheck: check("dishes_price_positive_check", sql`${table.pricePaise} > 0`),
    prepPositiveCheck: check("dishes_prep_positive_check", sql`${table.prepMinutes} > 0`),
    ratingCheck: check("dishes_rating_check", sql`${table.rating} >= 0 AND ${table.rating} <= 5`),
  })
);

// ============================================================================
// 7. carts
// ============================================================================

export const carts = pgTable(
  "carts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id").references(() => restaurants.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdUniqueIdx: uniqueIndex("carts_user_id_unique_idx").on(table.userId),
    restaurantIdIdx: index("carts_restaurant_id_idx").on(table.restaurantId),
  })
);

// ============================================================================
// 8. cart_items
// ============================================================================

export const cartItems = pgTable(
  "cart_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "cascade" }),
    quantity: integer("quantity").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    cartDishUniqueIdx: uniqueIndex("cart_items_cart_dish_unique_idx").on(
      table.cartId,
      table.dishId
    ),
    cartIdIdx: index("cart_items_cart_id_idx").on(table.cartId),
    quantityPositiveCheck: check("cart_items_quantity_positive_check", sql`${table.quantity} > 0`),
    unitPricePositiveCheck: check(
      "cart_items_unit_price_positive_check",
      sql`${table.unitPricePaise} > 0`
    ),
  })
);

// ============================================================================
// 9. orders
// ============================================================================

export const orders = pgTable(
  "orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderNumber: text("order_number").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id, { onDelete: "restrict" }),
    confirmationId: uuid("confirmation_id"),
    status: orderStatusEnum("status").notNull().default("PLACED"),
    deliveryAddress: text("delivery_address").notNull(),
    city: text("city").notNull(),
    subtotalPaise: integer("subtotal_paise").notNull(),
    deliveryFeePaise: integer("delivery_fee_paise").notNull().default(0),
    taxPaise: integer("tax_paise").notNull().default(0),
    discountPaise: integer("discount_paise").notNull().default(0),
    totalPaise: integer("total_paise").notNull(),
    etaMinutes: integer("eta_minutes"),
    estimatedDeliveryAt: timestamp("estimated_delivery_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    cancellationReason: text("cancellation_reason"),
    notes: text("notes"),
    placedVia: text("placed_via").notNull().default("web"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    orderNumberUniqueIdx: uniqueIndex("orders_order_number_unique_idx").on(table.orderNumber),
    confirmationIdUniqueIdx: uniqueIndex("orders_confirmation_id_unique_idx").on(
      table.confirmationId
    ),
    userIdCreatedIdx: index("orders_user_id_created_at_idx").on(table.userId, table.createdAt),
    restaurantIdIdx: index("orders_restaurant_id_idx").on(table.restaurantId),
    statusIdx: index("orders_status_idx").on(table.status),
    amountsCheck: check(
      "orders_amounts_non_negative_check",
      sql`${table.subtotalPaise} >= 0 AND ${table.deliveryFeePaise} >= 0 AND ${table.taxPaise} >= 0 AND ${table.discountPaise} >= 0 AND ${table.totalPaise} >= 0`
    ),
  })
);

// ============================================================================
// 10. order_items
// ============================================================================

export const orderItems = pgTable(
  "order_items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id, { onDelete: "restrict" }),
    dishNameSnapshot: text("dish_name_snapshot").notNull(),
    unitPricePaise: integer("unit_price_paise").notNull(),
    quantity: integer("quantity").notNull(),
    lineTotalPaise: integer("line_total_paise").notNull(),
    allergensSnapshot: jsonb("allergens_snapshot").$type<string[]>().notNull().default([]),
    vegTypeSnapshot: dishVegTypeEnum("veg_type_snapshot").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    orderIdIdx: index("order_items_order_id_idx").on(table.orderId),
    quantityPositiveCheck: check(
      "order_items_quantity_positive_check",
      sql`${table.quantity} > 0`
    ),
    unitPricePositiveCheck: check(
      "order_items_unit_price_positive_check",
      sql`${table.unitPricePaise} > 0`
    ),
    lineTotalPositiveCheck: check(
      "order_items_line_total_positive_check",
      sql`${table.lineTotalPaise} > 0`
    ),
  })
);

// ============================================================================
// 11. order_status_history
// ============================================================================

export const orderStatusHistory = pgTable(
  "order_status_history",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    fromStatus: orderStatusEnum("from_status"),
    toStatus: orderStatusEnum("to_status").notNull(),
    changedByUserId: uuid("changed_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    orderIdCreatedIdx: index("order_status_history_order_id_created_idx").on(
      table.orderId,
      table.createdAt
    ),
  })
);

// ============================================================================
// 12. order_confirmations
// ============================================================================

export const orderConfirmations = pgTable(
  "order_confirmations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    cartHash: text("cart_hash").notNull().default(""),
    totalPaise: integer("total_paise").notNull(),
    cartSnapshot: jsonb("cart_snapshot").$type<Record<string, unknown>>().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    tokenHashUniqueIdx: uniqueIndex("order_confirmations_token_hash_unique_idx").on(
      table.tokenHash
    ),
    userIdIdx: index("order_confirmations_user_id_idx").on(table.userId),
    totalNonNegativeCheck: check(
      "order_confirmations_total_non_negative_check",
      sql`${table.totalPaise} >= 0`
    ),
  })
);

// ============================================================================
// 13. conversations
// ============================================================================

export const conversations = pgTable(
  "conversations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull().default("New conversation"),
    channel: text("channel").notNull().default("web"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    userIdUpdatedIdx: index("conversations_user_id_updated_at_idx").on(
      table.userId,
      table.updatedAt
    ),
  })
);

// ============================================================================
// 14. conversation_messages
// ============================================================================

export const conversationMessages = pgTable(
  "conversation_messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    conversationId: uuid("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    role: conversationRoleEnum("role").notNull(),
    content: text("content").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    conversationCreatedIdx: index("conversation_messages_conv_created_idx").on(
      table.conversationId,
      table.createdAt
    ),
  })
);

// ============================================================================
// 15. tool_execution_logs
// ============================================================================

export const toolExecutionLogs = pgTable(
  "tool_execution_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    conversationId: uuid("conversation_id").references(() => conversations.id, {
      onDelete: "set null",
    }),
    toolName: text("tool_name").notNull(),
    channel: text("channel").notNull().default("mcp"),
    inputPayload: jsonb("input_payload").$type<Record<string, unknown>>().notNull(),
    outputSummary: jsonb("output_summary").$type<Record<string, unknown>>(),
    status: text("status").notNull(),
    errorMessage: text("error_message"),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    toolNameIdx: index("tool_execution_logs_tool_name_idx").on(table.toolName),
    userIdCreatedIdx: index("tool_execution_logs_user_created_idx").on(
      table.userId,
      table.createdAt
    ),
    conversationIdIdx: index("tool_execution_logs_conversation_id_idx").on(table.conversationId),
  })
);
