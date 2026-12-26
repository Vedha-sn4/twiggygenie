CREATE TYPE "public"."order_status_enum_v2" AS ENUM('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT;
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" TYPE "public"."order_status_enum_v2" USING (
  CASE "status"::text
    WHEN 'pending_confirmation' THEN 'PLACED'
    WHEN 'confirmed' THEN 'PLACED'
    WHEN 'preparing' THEN 'PREPARING'
    WHEN 'out_for_delivery' THEN 'OUT_FOR_DELIVERY'
    WHEN 'delivered' THEN 'DELIVERED'
    WHEN 'cancelled' THEN 'CANCELLED'
    ELSE 'PLACED'
  END
)::"public"."order_status_enum_v2";
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'PLACED';
--> statement-breakpoint
ALTER TABLE "order_status_history" ALTER COLUMN "from_status" TYPE "public"."order_status_enum_v2" USING (
  CASE "from_status"::text
    WHEN 'pending_confirmation' THEN 'PLACED'
    WHEN 'confirmed' THEN 'PLACED'
    WHEN 'preparing' THEN 'PREPARING'
    WHEN 'out_for_delivery' THEN 'OUT_FOR_DELIVERY'
    WHEN 'delivered' THEN 'DELIVERED'
    WHEN 'cancelled' THEN 'CANCELLED'
    ELSE NULL
  END
)::"public"."order_status_enum_v2";
--> statement-breakpoint
ALTER TABLE "order_status_history" ALTER COLUMN "to_status" TYPE "public"."order_status_enum_v2" USING (
  CASE "to_status"::text
    WHEN 'pending_confirmation' THEN 'PLACED'
    WHEN 'confirmed' THEN 'PLACED'
    WHEN 'preparing' THEN 'PREPARING'
    WHEN 'out_for_delivery' THEN 'OUT_FOR_DELIVERY'
    WHEN 'delivered' THEN 'DELIVERED'
    WHEN 'cancelled' THEN 'CANCELLED'
    ELSE 'PLACED'
  END
)::"public"."order_status_enum_v2";
--> statement-breakpoint
DROP TYPE "public"."order_status_enum";
--> statement-breakpoint
ALTER TYPE "public"."order_status_enum_v2" RENAME TO "order_status_enum";
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "discount_paise" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "estimated_delivery_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "cancelled_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "cancellation_reason" text;
--> statement-breakpoint
ALTER TABLE "orders" DROP CONSTRAINT IF EXISTS "orders_amounts_non_negative_check";
--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_amounts_non_negative_check" CHECK ("orders"."subtotal_paise" >= 0 AND "orders"."delivery_fee_paise" >= 0 AND "orders"."tax_paise" >= 0 AND "orders"."discount_paise" >= 0 AND "orders"."total_paise" >= 0);
--> statement-breakpoint
ALTER TABLE "order_confirmations" ADD COLUMN IF NOT EXISTS "cart_hash" text DEFAULT '' NOT NULL;
