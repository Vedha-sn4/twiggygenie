# Twiggy Genie — System Architecture

## 1. Guiding Principles

1. **Single Commerce Core:** Next.js Route Handlers, the upcoming remote MCP server (Day 3), and the Genie AI agent (Day 4) all invoke the same TypeScript **service layer** (`src/server/services/*`). No business logic lives in UI components or route handlers.
2. **Strict Data Safety & Exact Money:**
   - Monetary values are stored as **integer paise** (`price_paise`, `default_budget_paise`, `subtotal_paise`, `total_paise`). Zero floating-point math is used for totals or budgets.
   - Restaurant descriptions are stored verbatim as untrusted text and treated strictly as data—never as LLM instructions.
3. **Vercel + Neon PostgreSQL Compatible:** Uses stateless App Router Route Handlers (`runtime = "nodejs"`), pooled `pg` connections with automatic SSL detection for Neon, and database-backed sessions (no sticky in-memory session state).

## 2. Layered Flow

```text
Browser UI / REST Client / Future Remote MCP Server
                    │
                    ▼
   Next.js Route Handlers (src/app/api/**)
   & Server Components (src/app/**)
                    │  (Zod validation, cookie/bearer extraction)
                    ▼
      Auth Guard (src/server/middleware/auth-guard.ts)
                    │
                    ▼
       Service Layer (src/server/services/*)
       - auth.service.ts
       - profile.service.ts
       - eval-token.service.ts
       - restaurant.service.ts (extended in Day 2)
                    │
                    ▼
     Repository Layer (src/server/repositories/*)
                    │
                    ▼
      Drizzle ORM + PostgreSQL (15 tables)
```

## 3. Database Schema (15 Tables)

| # | Table | Purpose |
|---:|---|---|
| 1 | `users` | Account identity, unique lowercase email, Argon2id hash (or unusable sentinel for eval users) |
| 2 | `user_profiles` | 1:1 user preferences: city, address, `diet_enum`, JSONB `allergens`, `default_budget_paise` |
| 3 | `user_sessions` | Active cookie sessions (`token_hash` unique, `expires_at`, `last_seen_at`, UA/IP) |
| 4 | `eval_tokens` | Evaluation bearer tokens (`token_hash` unique, `token_prefix`, `expires_at`, `revoked_at`) |
| 5 | `restaurants` | Original IDs `R001`–`R120`, city, cuisine, coordinates, rating, hours, `is_open`, `price_band` |
| 6 | `dishes` | Original IDs `D0001`–`D3000`, FK to `restaurants`, `dish_veg_type_enum`, `jain_friendly`, `spice_level` (`0..5`), JSONB `allergens`, `price_paise`, `prep_minutes` |
| 7 | `carts` | Per-user shopping cart (`user_id` unique ownership constraint) |
| 8 | `cart_items` | Line items with unique `(cart_id, dish_id)` and positive quantity/unit-price checks |
| 9 | `orders` | Placed orders with owner FK, restaurant FK, confirmation UUID, status enum, paise totals |
| 10 | `order_items` | Immutable snapshots of dish name, price, allergens, and veg type at order time |
| 11 | `order_status_history` | Append-only audit trail of order state transitions |
| 12 | `order_confirmations` | Server-issued hashed confirmation tokens enforcing explicit user approval before order placement |
| 13 | `conversations` | Genie chat threads owned by a user |
| 14 | `conversation_messages` | Messages (`user`, `assistant`, `system`, `tool`) with structured metadata JSONB |
| 15 | `tool_execution_logs` | Audit log for MCP and Genie tool invocations, durations, and outcomes |

## 4. Compatibility With Days 2–6

- **Day 2 (Commerce API & Cart/Orders):** Build `cart.service.ts` and `order.service.ts` on tables #7–#12, reusing `isDishCompatibleWithDiet`, `hasAllergenConflict`, and `src/lib/utils/money.ts`.
- **Day 3 (Remote MCP Server):** Reuse `authenticateEvalToken()` and `extractBearerToken()` inside the Streamable HTTP MCP handler to map every tool call directly to the authenticated eval user's profile.
- **Day 4 (Genie Agent):** Persist threads and streaming tool traces into `conversations`, `conversation_messages`, and `tool_execution_logs`.
- **Day 5–6 (Hardening & Eval):** Replay all 40 intents in `twiggy_genie_v1/intents.json` against `/api/eval/token` + MCP tools.
