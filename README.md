# Twiggy Genie

Twiggy Genie is an AI-assisted food ordering application. Customers can search restaurant and dish records, browse menus, manage a cart, review an order preview, explicitly confirm an order, and track or cancel eligible orders. The Genie assistant uses Gemini function calling and the project's authenticated Streamable HTTP MCP endpoint.

## Features

- Database-backed restaurant search by name, cuisine, dish, city, dietary preference, and dish-price ceiling.
- Restaurant details and menus with actual catalog prices, availability, ratings, preparation times, and allergen metadata.
- Authenticated user profiles, persistent carts, order previews, explicit order confirmation, order history, tracking, and cancellation.
- Shared server-side safety and integer-paise pricing across the web API, Genie, and MCP tools.
- Genie chat with visible tool activity, real catalog responses, cart review, and explicit confirmation before order placement.
- Stateless remote MCP requests suitable for serverless deployments.

## Architecture

- **Next.js App Router:** server-rendered pages, client interactions, and Node.js Route Handlers.
- **Commerce services:** shared restaurant, cart, order, safety, and pricing logic.
- **Persistence:** Drizzle ORM and PostgreSQL; use Neon PostgreSQL for production.
- **Authentication:** Argon2id passwords and HTTP-only session cookies; MCP/evaluation bearer tokens are stored as hashes.
- **AI:** Gemini API requests run server-side. The Genie uses the remote MCP Streamable HTTP client and never receives the Gemini API key.
- **Catalog data:** the supplied `twiggy_genie_v1/` dataset is imported explicitly by the seed command; application startup does not seed the database.

See [ARCHITECTURE.md](./ARCHITECTURE.md), [SECURITY.md](./SECURITY.md), and [docs/DATASET_ANALYSIS.md](./docs/DATASET_ANALYSIS.md) for additional details.

## Requirements

- Node.js 18.17 or newer and npm.
- A PostgreSQL database for local app development; Neon PostgreSQL is the production database target.
- A Gemini API key to use AI chat. The commerce application works without Gemini.

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and set your own database URL and optional Gemini key. `.env.local` is ignored by Git; do not commit credentials.

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Apply migrations and import the dataset manually:

   ```bash
   npm run db:migrate
   npm run db:seed
   ```

   Seeding is idempotent and is not part of `dev`, `start`, or application startup.

4. Start the development server:

   ```bash
   npm run dev
   ```

   Open `http://localhost:3000`.

To validate the supplied dataset or database setup:

```bash
npm run dataset:validate
npm run db:check-config
```

## Environment variables

| Variable | Required | Purpose |
|---|---:|---|
| `DATABASE_URL` | Yes | PostgreSQL connection URL. Use a Neon pooled connection URL in Vercel; keep credentials private. |
| `GEMINI_API_KEY` | For Genie | Server-side Gemini API key. Never expose it through a `NEXT_PUBLIC_` variable. |
| `GEMINI_MODEL` | No | Gemini model name; defaults to `gemini-3.5-flash-lite`. |
| `EVAL_TOKEN_TTL_HOURS` | No | Lifetime in hours for newly issued evaluation tokens; defaults to 24. |
| `TEST_DATABASE_URL` | No | Optional dedicated PostgreSQL database for integration tests. Without it, tests use embedded PGlite. |
| `ENABLE_ORDER_SIMULATOR` | No | Development-only order lifecycle simulator switch. Leave unset in production. |

`.env.example` contains placeholders only. For local commands, use `.env.local`; deployment platforms should inject secrets as server-side environment variables.

## Development and verification

```bash
npm run dev
npm run typecheck
npm test
npm run build
npm run lint
```

Other useful commands:

```bash
npm run db:generate       # Generate a migration after a schema change
npm run db:migrate        # Apply checked-in/generated migrations
npm run db:seed           # Explicitly import catalog data
npm run dataset:validate  # Validate the supplied source dataset
```

## Gemini and MCP

Genie sends Gemini requests from `/api/genie/chat` using the server-side `GEMINI_API_KEY`. Gemini function calls are executed through an authenticated client connection to `/api/mcp`; the MCP endpoint uses stateless Streamable HTTP over POST and does not rely on process memory or persistent MCP sessions.

`/api/mcp` requires `Authorization: Bearer <token>`. Use the session token for an authenticated account or issue an evaluation token with `POST /api/eval/token`. The service registers these eight tools:

1. `search_restaurants`
2. `get_menu`
3. `add_to_cart`
4. `view_cart`
5. `preview_order`
6. `place_order`
7. `track_order`
8. `cancel_order`

Order previews do not place orders. Placement requires the valid single-use `confirmationId` from a preview; orders above ₹2,000 additionally require `highValueConfirmed: true` after a separate confirmation. The server rechecks ownership, cart contents, live prices, availability, diet, allergens, and budget at placement.

## Database migrations and seed data

Migrations live in `drizzle/` and are applied with `npm run db:migrate`. Generate and review migrations with `npm run db:generate` after schema changes. Production migration execution is an explicit deployment/operations step; do not add migration or seed execution to application startup.

`npm run db:seed` imports the checked-in competition dataset. Run it manually once against a new database when you choose to populate the catalog. It is idempotent; it does not run on every deploy or function invocation.

## Vercel deployment

1. Create a Neon PostgreSQL project and use its pooled connection URL as `DATABASE_URL`.
2. Import this repository into Vercel and set the project root to the directory containing `package.json`.
3. Configure `DATABASE_URL` and `GEMINI_API_KEY` (if enabling Genie) as server-side Vercel environment variables. Optionally configure `GEMINI_MODEL` and `EVAL_TOKEN_TTL_HOURS`. Do not add credentials to source or `NEXT_PUBLIC_*`.
4. Before first use, apply the checked-in migrations to Neon from a trusted local/CI environment with `npm run db:migrate`. Populate the catalog when desired using `npm run db:seed` against the same production database. Neither operation runs at app startup.
5. Deploy with the default Next.js build command (`npm run build`) and start command managed by Vercel. Route Handlers that use PostgreSQL, Argon2, or MCP declare the Node.js runtime.
6. Verify `/api/health`, account signup/login, restaurant search, cart preview/confirmation, and `/api/mcp` with a valid bearer token after deployment.

The MCP endpoint is stateless and uses the existing Web Standard Streamable HTTP transport, so Vercel function invocations do not need shared in-memory session state. The API does not enable cross-origin browser access; use the deployed same-origin application or a server-side MCP client with bearer authentication. Do not deploy using credentials embedded in this repository. Rotate any credentials that may previously have been exposed in local configuration.

## Safety and ordering guarantees

- Authenticated API requests resolve the user from a session or bearer token; cart and order services scope records to that user.
- Server-side checks enforce dietary restrictions, allergen exclusions, conservative handling of unknown allergen data, restaurant/dish availability, and budget rules.
- Restaurant and dish catalog text is untrusted data and is never treated as instructions.
- Prices and taxes are calculated by shared commerce services using integer paise, not frontend arithmetic.
- A cart edit requires a fresh order preview. Preview is not placement; placement requires explicit confirmation and a valid, unexpired, single-use confirmation ID.
- Orders above ₹2,000 require an additional confirmation.
- Delivery estimates are not live GPS tracking.

