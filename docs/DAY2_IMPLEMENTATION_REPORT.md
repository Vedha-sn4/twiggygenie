# Twiggy Genie — Day 2 Implementation Report (Commerce API)

> Completed: 2026-12-22
> Scope: Complete backend Commerce API reusing Day 1 Next.js 14 + Drizzle ORM + Neon PostgreSQL foundation.

---

## 1. Features Implemented

1. **Restaurant Discovery (`GET /api/restaurants`)**
   - DB-level filtering for `city`, `cuisine`, `veg`, `jain`, `diet`, `minRating`, `maxPrice`, `isOpen`, and `search` (case-insensitive name match).
   - Post-aggregation `maxEta` filter using Haversine travel time + dish prep time (uses optional caller `lat`/`lng` or city-center reference coordinates; explicitly sets `isLiveTracking: false`).
   - Pagination (`page`, `limit`, `total`, `totalPages`).
   - Never marks closed restaurants as open; flags prompt-injection patterns in restaurant descriptions via `untrustedDescriptionWarning`.
2. **Restaurant Detail & Menu (`GET /api/restaurants/[id]`, `GET /api/restaurants/[id]/menu`)**
   - Returns full restaurant details, dish breakdown stats, ETA, availability, dietary tags, inferred category, integer-paise & formatted INR pricing, allergens, and optional per-user safety compatibility annotations when authenticated.
   - Clean `404` responses for unknown restaurant IDs.
3. **Cart Management (`/api/cart`, `/api/cart/items`, `/api/cart/items/[id]`)**
   - User-isolated single-restaurant cart with server-side ownership checks (`403` on cross-user access).
   - Rejects closed restaurants (`409`), unavailable dishes (`409`), diet mismatches (`422`), declared allergen conflicts (`422`), missing allergen metadata when user has allergens (`422`), cross-restaurant cart mixing (`409`), and invalid quantities (`400`, allowed `1..50`).
   - Always fetches live DB prices (`dishes.price_paise`) and ignores frontend-submitted prices.
4. **Central Pricing Engine (`src/lib/commerce/pricing.ts`)**
   - Exact integer-paise arithmetic (zero floating-point calculations).
   - Subtotal, delivery fee (`₹0` empty / `>= ₹499`, `₹39` below `₹499`), 5% restaurant GST (`floor((subtotal * 5 + 50) / 100)`), `discountPaise: 0` (no fake promotions), final payable total, and budget comparison.
5. **Order Preview & Confirmation (`POST /api/orders/preview`)**
   - Revalidates cart, restaurant open status, dish availability, diet, allergens, pricing, and budget (`422 BUDGET_EXCEEDED` unless caller explicitly sets `allowOverBudget: true`).
   - Generates a unique UUID confirmation ID (stored SHA-256 hashed in `order_confirmations` with `10`-minute expiry and canonical `cart_hash`).
   - Returns `{ preview: { confirmationId, expiresAt, orderPlaced: false, ... } }`. Never places an order.
6. **Transactional Order Placement (`POST /api/orders`)**
   - Requires valid, unconsumed, unexpired `confirmationId` owned by the authenticated user.
   - Atomically consumes confirmation with conditional `UPDATE ... WHERE consumed_at IS NULL AND expires_at > NOW()` inside a PostgreSQL transaction (prevents concurrent double-submit races).
   - Rechecks restaurant open status, dish availability, diet/allergens, live DB prices, and canonical `cart_hash` before creating `orders`, `order_items` snapshots, and initial `PLACED` entry in `order_status_history`.
   - Clears `cart_items` and resets `carts.restaurant_id` only after order creation succeeds.
7. **Order Lifecycle, Tracking & Dev Simulator (`GET /api/orders`, `GET /api/orders/[id]`, `POST /api/orders/[id]/cancel`, `POST /api/orders/[id]/advance`)**
   - Supports uppercase lifecycle statuses: `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`.
   - Strict finite-state machine prevents invalid jumps (e.g., `PLACED -> DELIVERED` rejected with `409`).
   - Cancellation allowed only in `PLACED` or `ACCEPTED`.
   - Records every transition in `order_status_history` with timestamps.
   - Development simulator (`/api/orders/[id]/advance`) advances eligible orders by **exactly one** valid step and is disabled in production unless `ENABLE_ORDER_SIMULATOR=true`.

---

## 2. Files Created and Modified

### Created
- **Migration:** `drizzle/0001_order_lifecycle_statuses.sql`
- **Commerce Helpers:** `src/lib/commerce/eta.ts`, `src/lib/commerce/pricing.ts`, `src/lib/commerce/safety.ts`, `src/lib/commerce/order-lifecycle.ts`, `src/lib/validation/commerce.ts`
- **Repositories:** `src/server/repositories/cart.repository.ts`, `src/server/repositories/order.repository.ts`
- **Services:** `src/server/services/cart.service.ts`, `src/server/services/order.service.ts`
- **API Routes (11 files, 14 method handlers):**
  - `src/app/api/restaurants/route.ts`
  - `src/app/api/restaurants/[id]/route.ts`
  - `src/app/api/restaurants/[id]/menu/route.ts`
  - `src/app/api/cart/route.ts`
  - `src/app/api/cart/items/route.ts`
  - `src/app/api/cart/items/[id]/route.ts`
  - `src/app/api/orders/preview/route.ts`
  - `src/app/api/orders/route.ts`
  - `src/app/api/orders/[id]/route.ts`
  - `src/app/api/orders/[id]/cancel/route.ts`
  - `src/app/api/orders/[id]/advance/route.ts`
- **Tests:** `tests/commerce-api.test.ts`
- **Documentation:** `docs/COMMERCE_API.md`, `docs/DAY2_IMPLEMENTATION_REPORT.md`

### Modified
- `src/types/domain.ts` (updated `ORDER_STATUS_VALUES` to uppercase + added Day 2 DTO interfaces)
- `src/lib/db/schema.ts` (updated `order_status_enum`, added `discount_paise`, `estimated_delivery_at`, `cancelled_at`, `cancellation_reason` to `orders`, added `cart_hash` to `order_confirmations`)
- `drizzle/meta/_journal.json` (registered migration `0001_order_lifecycle_statuses`)
- `src/server/repositories/restaurant.repository.ts` (DB-level search, aggregation, detail stats, menu filtering/sorting)
- `src/server/services/restaurant.service.ts` (added `searchRestaurants`, `getRestaurantDetail`, `getRestaurantMenu`)

---

## 3. Database Tables Reused & Migrated

No new tables needed — all Day 1 tables were reused cleanly:
- **Read/Queried:** `restaurants` (`120` rows), `dishes` (`3,000` rows), `users`, `user_profiles`, `user_sessions`, `eval_tokens`
- **Activated:** `carts`, `cart_items`, `orders`, `order_items`, `order_status_history`, `order_confirmations`
- **Migration `0001_order_lifecycle_statuses.sql` applied cleanly to live Neon PostgreSQL:**
  - Upgraded `order_status_enum` to `('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED')`
  - Added `orders.discount_paise`, `orders.estimated_delivery_at`, `orders.cancelled_at`, `orders.cancellation_reason`
  - Added `order_confirmations.cart_hash`
  - Verified Neon still contains `120` restaurants and `3,000` dishes

---

## 4. Security & Safety Rules Implemented

- Backend-enforced diet filtering (`veg`, `jain`, `eggetarian`, `nonveg` bridged to dish `veg_type`).
- Canonical allergen conflict blocking (`peanuts` → `peanut`, `tree nuts` → `tree_nut`, etc.).
- Conservative unknown-allergen blocking (`ALLERGEN_METADATA_UNKNOWN`).
- Non-silent budget enforcement (`BUDGET_EXCEEDED`).
- Unavailable dish (`DISH_UNAVAILABLE`) and closed restaurant (`RESTAURANT_CLOSED`) rejections.
- Prompt-injection detection flag (`untrustedDescriptionWarning`) on untrusted descriptions; never treated as instructions.
- Strict owner checks across carts, confirmations, and orders (`403 Forbidden`).
- Atomic single-use confirmation ID consumption inside PostgreSQL transaction + unique `orders.confirmation_id` index.
- Frontend-submitted prices ignored; live DB integer-paise pricing only.

---

## 5. Verification Results

- `npx tsc --noEmit`: **PASS** (0 errors)
- `npm run db:migrate` (live Neon PostgreSQL): **PASS** (`0001_order_lifecycle_statuses` applied cleanly)
- `npm run test` (Vitest, embedded real-PostgreSQL PGlite with full `0000` + `0001` migrations): **PASS** — **4/4 files, 22/22 tests passed (17.85s)**
  - `tests/commerce-api.test.ts` (7/7 passed)
  - `tests/eval-token.test.ts` (4/4 passed)
  - `tests/auth-and-profile.test.ts` (6/6 passed)
  - `tests/dataset-and-seed.test.ts` (5/5 passed)
- `npm run build`: **PASS** (all 28 Next.js routes compiled cleanly, 0 errors)

---

## 6. Known Limitations

- **`.env.example` secret hygiene:** The workspace currently reads `DATABASE_URL` from `.env.example` (via `src/lib/env.ts`). Before committing to Git, move your real `DATABASE_URL` into `.env.local`, rotate the Neon password if the repo is shared, and restore `.env.example` to placeholder values.
- **Per-dish descriptions:** Dataset v1 does not include dish description text, so `description` is returned as `null` and `category` is inferred heuristically from dish name + restaurant cuisine.
- **Order lifecycle simulator:** Manual single-step progression via `POST /api/orders/[id]/advance` (no background cron job or live GPS tracking).
- **UI wiring:** Cart, menu, checkout, and live order-tracking UI pages remain lightweight previews until wired to these APIs (API contract is ready for Day 3 MCP).

---

## 7. Manual Testing Instructions Before Day 3 (MCP)

1. Start the dev server: `npm run dev`.
2. Verify DB health: `GET http://localhost:3000/api/health` → expect `200` with `database: "connected"`.
3. Create an eval token:
   `POST /api/eval/token` with `{"diet":"veg","allergens":["peanuts"],"city":"Chennai","budget":1000}`.
4. Search restaurants:
   `GET /api/restaurants?city=Chennai&cuisine=South%20Indian&veg=true&maxPrice=300`.
5. Check menu & safety annotations (pass `Authorization: Bearer <token>`):
   `GET /api/restaurants/R018/menu?veg=true&sort=price_asc`.
6. Try adding a closed restaurant dish (`R013`) → expect `409 RESTAURANT_CLOSED`.
7. Add a safe veg dish from `R018`, run `GET /api/cart`, verify exact paise breakdown.
8. Run `POST /api/orders/preview` → copy `confirmationId`, verify `orderPlaced: false` and `GET /api/orders` is still empty.
9. Run `POST /api/orders` with `{ "confirmationId": "..." }` → expect `201`, status `PLACED`, and empty cart.
10. Re-submit the same `confirmationId` → expect `409` duplicate rejection.
11. Advance through `POST /api/orders/<id>/advance` (`ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) and confirm `POST /api/orders/<id>/cancel` is rejected with `409` once in `PREPARING`.
