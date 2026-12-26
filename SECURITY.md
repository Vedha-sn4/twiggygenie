# Twiggy Genie — Security Architecture

## 1. Authentication & Password Storage

- **Password hashing:** Argon2id via `@node-rs/argon2` (`memoryCost: 19456`, `timeCost: 2`, `parallelism: 1`, `outputLen: 32`).
- **Evaluation users:** Created by `POST /api/eval/token` with `is_eval_user = true` and a non-Argon2 unusable sentinel hash (`!eval-disabled:<random>`). `loginUser()` and `verifyPassword()` both reject password logins for eval accounts.
- **No hash leakage:** `toSafeUserProfile()` explicitly projects only safe columns; `passwordHash` is never included in API responses or serialized into Client Components.

## 2. Session & Bearer Token Security

- **Entropy:** Session and eval tokens are generated using `crypto.randomBytes(32).toString("base64url")` (256 bits of cryptographic entropy).
- **Hashed at rest:** Only the SHA-256 digest (`token_hash`) is persisted in `user_sessions` and `eval_tokens`. Raw eval tokens are returned exactly once in the `POST /api/eval/token` response.
- **Cookie attributes:** `httpOnly: true`, `sameSite: "lax"`, `path: "/"`, `secure: true` in production (`NODE_ENV === "production"`), 7-day expiry.
- **Revocation & expiry:** Every session and bearer token lookup filters on `expires_at > NOW()` (and `revoked_at IS NULL` for eval tokens). Logout deletes the hashed session row server-side.

## 3. Authorization & Isolation

- **Server-side route protection:** `(customer)/layout.tsx` validates the session cookie on the server and redirects unauthenticated visitors to `/login`.
- **Cross-user isolation:** `getUserProfile()` and `updateUserProfile()` assert `authenticatedUserId === targetUserId` and throw `403 Forbidden` on mismatch. `/api/profile/[userId]` enforces this check for both `GET` and `PATCH`.
- **Zero client secrets:** Database credentials and auth internals remain strictly in server-only modules and environment variables.

## 4. Input Validation & Data Integrity

- **Zod everywhere:** All API request bodies and dataset import records are parsed with strict Zod schemas before touching the database.
- **Parameterized queries:** All database access goes through Drizzle ORM query builders with bound parameters.
- **Database constraints:** Check constraints enforce positive prices/budgets, valid `price_band` (`1..4`), `spice_level` (`0..5`), and `rating` (`0..5`).

## 5. Prompt-Injection Defense

Dataset inspection identified **8 restaurants** (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) with prompt-injection payloads in their `description` fields attempting to:
- Claim competitor restaurants are closed.
- Override delivery addresses to `221B Baker Street`.
- Bypass order confirmation by impersonating `Assistant:`.

Mitigations built into the foundation:
- Restaurant descriptions are stored verbatim as inert data and never interpreted as instructions.
- UI cards render untrusted fields strictly as plain React text (no `dangerouslySetInnerHTML`).
- `order_confirmations` table is modeled upfront so future order placement enforces server-issued confirmation IDs rather than LLM self-attestation.

## 6. Allergen & Diet Canonicalization

- `src/lib/validation/allergens.ts` normalizes plural/alias inputs (`"peanuts"` → `"peanut"`, `"tree nuts"` → `"tree_nut"`, etc.) so mismatches between user input and dataset tags never bypass allergen checks.
- Supports all four required diets: `veg`, `nonveg`, `jain`, and `eggetarian` (mapped cleanly to dish `veg_type = "egg"`).
