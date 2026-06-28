# LexSight AI — AI Contract Summarizer

An AI-powered contract analysis tool for freelancers and small business owners. Upload a PDF or photo of any contract and get a plain-language summary, risk score, red flag detection with severity, key dates extraction, and a missing clause checklist — powered by Claude AI.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 8080, proxied at `/api`)
- `pnpm --filter @workspace/contract-summarizer run dev` — run the frontend (port from `$PORT`, proxied at `/`)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- Frontend: React + Vite + Tailwind CSS v4, shadcn/ui, Framer Motion, Recharts, Wouter routing
- API: Express 5
- DB: PostgreSQL + Drizzle ORM (4 tables: contracts, red_flags, key_dates, missing_clauses)
- AI: Claude claude-3-7-sonnet-20250219 via Replit Anthropic integration (no user API key needed)
- PDF parsing: pdf-parse v1 (v2 incompatible with Node.js — uses browser APIs)
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `lib/api-spec/openapi.yaml` — OpenAPI spec (source of truth for all API contracts)
- `lib/db/src/schema/contracts.ts` — DB schema for all 4 tables
- `artifacts/api-server/src/lib/contractAnalyzer.ts` — Claude AI analysis service
- `artifacts/api-server/src/routes/contracts/index.ts` — Upload + CRUD + stats routes
- `artifacts/contract-summarizer/src/pages/` — Home (upload), Dashboard, ContractView

## Architecture decisions

- Contract-first API: OpenAPI spec → Orval codegen → React Query hooks + Zod validators used by both client and server
- AI analysis happens synchronously on upload (returns full result); no background job queue needed at this scale
- pdf-parse v1 for PDF text extraction (v2 bundles pdfjs-dist with `DOMMatrix` dependency that crashes in Node.js)
- Image-based contracts are sent directly to Claude as base64 (vision capability), no OCR library needed
- Risk score (0–100) drives risk level (low/medium/high/critical) and the visual gauge on the contract detail page

## Product

- **Upload & Analyze** — drag-and-drop or click to upload a PDF or image; AI analyzes in 15–30s. Files ≤5 MB are analyzed free; files >5 MB (up to a 25 MB hard cap) require a one-time $4.99 payment before analysis runs (status `payment_required` → Stripe Checkout → analysis on confirm)
- **Contract View** — risk score gauge, plain-language summary, red flags (expandable, sorted by severity), key dates, missing clause checklist
- **Fix My Contract** — when red flags exist, user pays $4.99 (Stripe Checkout) to get a fully AI-rewritten, corrected contract they download as a `.txt`
- **Dashboard** — stats overview (total contracts, avg risk, total flags) + bar chart by risk level + recent contracts list
- **Mobile premium (RevenueCat)** — the `lexsight-mobile` Expo app does NOT use the per-contract Stripe unlock. Instead it sells a one-time, account/device-wide `$24.99` RevenueCat unlock granting the `premium` entitlement, which gates BOTH Fix-My-Contract and unlimited Q&A across ALL contracts. No auth → purchase is device-bound, so Restore Purchases is provided. The web app's Stripe flow is unchanged.

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

- **Do NOT upgrade pdf-parse to v2** — it bundles pdfjs-dist which requires `DOMMatrix` (a browser-only API) and crashes the Node.js server at startup
- Never run `pnpm dev` at the workspace root — use `restart_workflow` or individual `pnpm --filter` commands
- After changing the OpenAPI spec, always run `pnpm --filter @workspace/api-spec run codegen` before typechecking
- **`stripe-replit-sync` must stay in esbuild `external` in `api-server/build.mjs`** — it reads its SQL migration files via `__dirname/./migrations` at runtime; bundling silently skips migrations so `runMigrations` reports success but creates no tables (`relation "stripe.accounts" does not exist`)
- **Call `runMigrations({ databaseUrl })` WITHOUT a `schema` arg** — passing `schema: "stripe"` no-ops the table creation
- Stripe connection settings fields are `secret` / `publishable` (NOT `secret_key` / `webhook_secret`); StripeSync manages the managed-webhook secret itself
- This app has **no authentication** by design — contracts are global; the fix paywall gates on the per-contract `fixPaid` flag, not per-user ownership
- **Confirm endpoints must verify checkout-session intent + binding** — every `confirm-*` route must check `session.payment_status === "paid"`, `session.metadata.contractId`, `session.metadata.kind` (matches that product), AND `session.id === contract.<kind>CheckoutSessionId`. Checking only contractId lets a single paid session be replayed across both paid features (fix vs large-analysis)
- **The Stripe connectors API returns BOTH connections (dev=test, prod=live).** `getStripeCredentials` in `stripeClient.ts` must select the item whose `environment` matches the runtime (`development` when `REPL_IDENTITY` is set, else `production`) — NOT `items[0]`. `items[0]` is the dev/test connection, so taking it makes the DEPLOYED site run Stripe in TEST mode (test card `4242…` succeeds in prod, no real money collected). The two connections are different Stripe accounts. The fix only takes effect after re-publishing.
- **Scope synced `stripe.*` lookups by `livemode`.** Test and live Stripe are SEPARATE accounts with different product/price IDs. The production DB is seeded with dev data, so it holds the TEST products/prices (`livemode=false`). `resolvePriceId` must filter `pr.livemode`/`p.livemode` to match the runtime (`isStripeLiveMode()` = `!REPL_IDENTITY`), or it returns a test price ID that fails against the live key with `No such price`. With the filter, prod excludes the stale test rows and falls back to the live Stripe API. Live products are auto-discovered by `metadata.kind` (`contract_fix`, `large_analysis`) — no hardcoded price IDs.

## Pointers

- **Render deployment:** see `DEPLOY-RENDER.md` and `render.yaml`
- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
