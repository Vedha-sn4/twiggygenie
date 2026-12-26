# Twiggy Genie — Commerce API Reference (Day 2)

All Commerce API endpoints live under `/api/**`, execute on the Node.js runtime against Neon PostgreSQL via Drizzle ORM, validate inputs with Zod, and share reusable services under `src/server/services/*` (ready for Day 3 MCP tool reuse).

---

## Authentication

Endpoints marked **Auth Required** accept either:
- HTTP-only session cookie (`twiggy_session`) set by `POST /api/auth/login` or `POST /api/auth/signup`, **or**
- Bearer token header: `Authorization: Bearer <token>` issued by `POST /api/eval/token`.

---

## Error Format & Codes

```json
{
  "error": "Human-readable message",
  "code": "MACHINE_CODE",
  "details": {}
}
```

Common codes: `VALIDATION_ERROR` (`400`), `INVALID_JSON` (`400`), `INVALID_CONFIRMATION` (`400`), `UNAUTHORIZED` (`401`), `FORBIDDEN` (`403`), `NOT_FOUND` (`404`), `CONFLICT` (`409`), `RESTAURANT_CLOSED` (`409`), `DISH_UNAVAILABLE` (`409`), `CART_CHANGED` (`409`), `CONFIRMATION_EXPIRED` (`410`), `DIET_INCOMPATIBLE` (`422`), `ALLERGEN_CONFLICT` (`422`), `ALLERGEN_METADATA_UNKNOWN` (`422`), `BUDGET_EXCEEDED` (`422`).

---

## 1. Restaurant Discovery

### `GET /api/restaurants` (Public)

Query parameters:
| Param | Type | Description |
|---|---|---|
| `city` | string | Case-insensitive city filter (e.g., `Chennai`) |
| `cuisine` | string | Case-insensitive cuisine filter (e.g., `South Indian`) |
| `veg` | boolean | Require at least one available vegetarian dish |
| `jain` | boolean | Require at least one available Jain-friendly vegetarian dish |
| `diet` | `veg` \| `jain` \| `eggetarian` \| `nonveg` | Filter restaurants matching user diet |
| `minRating` | number (`0..5`) | Minimum restaurant rating |
| `maxPrice` | integer (INR) | Require at least one matching dish priced `<= maxPrice` |
| `maxEta` | integer (minutes) | Filter by computed delivery ETA (`prep + travel`) |
| `isOpen` | boolean | Filter strictly by real DB `is_open` flag |
| `search` | string | Case-insensitive partial name search |
| `lat`, `lng` | number | Optional user coordinates for ETA distance |
| `page` | integer (default `1`) | Page number |
| `limit` | integer (default `20`, max `100`) | Items per page |

Example:
```http
GET /api/restaurants?city=Chennai&cuisine=South%20Indian&veg=true&maxPrice=300
```

Response (`200 OK`):
```json
{
  "restaurants": [
    {
      "id": "R018",
      "name": "Masala Junction 18",
      "city": "Chennai",
      "cuisine": "South Indian",
      "rating": 4.7,
      "openHours": "10:00-23:00",
      "isOpen": true,
      "priceBand": 3,
      "dishCount": 25,
      "matchingDishCount": 9,
      "minPricePaise": 13600,
      "minPriceInr": 136,
      "hasVegOptions": true,
      "hasJainOptions": true,
      "eta": {
        "prepMinutes": 19,
        "travelMinutes": 35,
        "totalMinutes": 54,
        "distanceKm": 8.7,
        "basis": "coordinates_and_prep",
        "isLiveTracking": false
      },
      "untrustedDescriptionWarning": false
    }
  ],
  "pagination": { "page": 1, "limit": 20, "total": 3, "totalPages": 1 }
}
```

### `GET /api/restaurants/[id]` (Public)

Returns restaurant detail, dish breakdown stats (`totalDishes`, `availableDishes`, `vegDishes`, `eggDishes`, `nonvegDishes`, `jainFriendlyDishes`, price range), ETA estimate, and `untrustedDescriptionWarning`. Returns `404` for unknown IDs.

### `GET /api/restaurants/[id]/menu` (Public; Optional Auth for safety annotations)

Query parameters: `vegType` (`veg` | `egg` | `nonveg`), `veg`, `jain`, `diet`, `maxPrice` (INR), `maxSpice` (`0..5`), `sort` (`price_asc` | `price_desc` | `rating_desc` | `prep_asc` | `name_asc`), `excludeAllergens` (comma-separated, normalized), `includeUnavailable` (default `true`).

When authenticated, each dish includes `safety: { compatibleWithUserProfile, reasonCode?, message?, allergenStatus }`. Unknown restaurant IDs return `404`.

---

## 2. Cart Management (Auth Required)

Each user has an isolated single-restaurant cart. All prices are fetched live from PostgreSQL (`dishes.price_paise`); client-submitted prices are ignored.

| Method | Path | Body | Purpose |
|---|---|---|---|
| `GET` | `/api/cart` | — | Fetch current cart, live pricing breakdown, ETA, budget check, warnings |
| `POST` | `/api/cart/items` | `{ "dishId": "D0001", "quantity": 1 }` | Add item after checking restaurant open, availability, single-restaurant rule, diet & allergens |
| `PATCH` | `/api/cart/items/[id]` | `{ "quantity": 2 }` | Update quantity (`1..50`) with full ownership + safety recheck |
| `DELETE` | `/api/cart/items/[id]` | — | Remove one item (clears cart restaurant lock when empty) |
| `DELETE` | `/api/cart` | — | Clear entire cart |

---

## 3. Pricing Engine Rules

Implemented in `src/lib/commerce/pricing.ts` using **exact integer paise**:
- **Item subtotal:** `sum(currentDbPricePaise * quantity)`
- **Delivery fee:** `₹0` (empty cart), `₹0` (subtotal `>= ₹499`), `₹39` (`3900` paise) below `₹499`
- **GST tax:** `5%` integer half-up (`floor((subtotalPaise * 5 + 50) / 100)`)
- **Discounts:** `₹0` (only applied when backed by real campaign/coupon data)
- **Final total:** `subtotal + deliveryFee + tax - discount`
- **Budget enforcement:** compares `totalPaise` against `user_profiles.default_budget_paise`. Preview rejects over-budget orders with `422 BUDGET_EXCEEDED` unless caller explicitly passes `{ "allowOverBudget": true }`.

---

## 4. Order Preview, Confirmation & Placement (Auth Required)

### `POST /api/orders/preview`

Optional body:
```json
{
  "deliveryAddress": "12th Main, Indiranagar, Bengaluru",
  "city": "Bengaluru",
  "notes": "Less spice",
  "allowOverBudget": false
}
```

- Validates non-empty cart, restaurant open, dish availability, diet, allergens, and budget.
- Computes pricing & ETA.
- Stores a **SHA-256 hash** of a newly generated `confirmationId` (`expiresAt = now + 10 min`) plus canonical `cartHash` and snapshot.
- Returns `{ preview: { confirmationId, expiresAt, orderPlaced: false, items, pricing, eta, ... } }`.
- **Never places an order or clears the cart.**

### `POST /api/orders`

Required body:
```json
{
  "confirmationId": "<uuid-from-preview>",
  "placedVia": "web"
}
```

Inside one PostgreSQL transaction:
1. Verifies confirmation exists, belongs to authenticated user, is unexpired, and has not been consumed.
2. Atomically marks `consumed_at = NOW()` (prevents concurrent duplicate orders).
3. Rechecks restaurant open, dish availability, diet/allergens, live prices, and canonical `cartHash`.
4. Inserts `orders` (status `PLACED`, unique `confirmation_id`), `order_items` snapshots, and initial `order_status_history`.
5. Clears `cart_items` and resets `carts.restaurant_id = NULL` only after order creation succeeds.

---

## 5. Order Lifecycle, Tracking & Simulator (Auth Required)

Statuses: `PLACED`, `ACCEPTED`, `PREPARING`, `OUT_FOR_DELIVERY`, `DELIVERED`, `CANCELLED`.

Allowed transitions:
- `PLACED` → `ACCEPTED`, `CANCELLED`
- `ACCEPTED` → `PREPARING`, `CANCELLED`
- `PREPARING` → `OUT_FOR_DELIVERY`
- `OUT_FOR_DELIVERY` → `DELIVERED`
- `DELIVERED` / `CANCELLED` → terminal

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/orders?page=1&limit=20` | Paginated orders belonging to the authenticated user |
| `GET` | `/api/orders/[id]` | Full order detail, item snapshots, status history, ETA (`isLiveTracking: false`) |
| `POST` | `/api/orders/[id]/cancel` | Optional `{ "reason": "..." }`. Allowed only in `PLACED` or `ACCEPTED` |
| `POST` | `/api/orders/[id]/advance` | Development simulator: advances exactly **one** valid step (`PLACED → ACCEPTED → ... → DELIVERED`). Disabled in production unless `ENABLE_ORDER_SIMULATOR=true` |

---

## 6. Safety & Business Rules

1. Diet compatibility enforced server-side (`veg`, `jain`, `eggetarian`, `nonveg`).
2. Declared allergen conflicts blocked using canonicalized matching (`peanuts` → `peanut`).
3. Missing/non-array allergen metadata handled conservatively (`ALLERGEN_METADATA_UNKNOWN`).
4. Budget never silently exceeded (`BUDGET_EXCEEDED`).
5. Unavailable dishes blocked (`DISH_UNAVAILABLE`).
6. Closed restaurants blocked (`RESTAURANT_CLOSED`).
7. Restaurant descriptions treated strictly as untrusted data; prompt-injection patterns flagged via `untrustedDescriptionWarning`.
8. Cross-user cart, confirmation, and order access blocked (`403 Forbidden`).
9. No order can be placed without a valid, unexpired, single-use confirmation ID.
