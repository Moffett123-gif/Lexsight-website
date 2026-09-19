# AGENTS.md

## Cursor Cloud specific instructions

LexSight AI is a pnpm-workspace monorepo (Node >= 22, TypeScript). The product is the
web app + backend API under `artifacts/`; shared code lives under `lib/`. Standard
commands are documented in `replit.md` (run/build/typecheck/codegen/db push) and
`DEPLOY-RENDER.md`. This section only captures the non-obvious, durable gotchas for
running things in this environment.

### Services

| Service | Package | Dev command | Notes |
|---|---|---|---|
| Backend API | `@workspace/api-server` | `pnpm --filter @workspace/api-server run dev` (builds then runs `dist/index.mjs`) | Express 5 on port `8080`, routes under `/api`. Requires env `PORT` + `DATABASE_URL` + a non-empty `ANTHROPIC_API_KEY` (see below). |
| Frontend | `@workspace/contract-summarizer` | `pnpm --filter @workspace/contract-summarizer run dev` | Vite SPA. `PORT` is required (default `25001`, `strictPort`). |

Postgres is a required dependency. Create a DB and export
`DATABASE_URL=postgresql://postgres:postgres@localhost:5432/lexsight`, then apply the
schema with `pnpm --filter @workspace/db run push` (creates the `contracts`, `red_flags`,
`key_dates`, `missing_clauses`, `contract_messages` tables). The API server also runs
`stripe-replit-sync` migrations at boot to create the `stripe.*` tables.

Lint gate = typecheck (`pnpm run typecheck`); there is no ESLint. Tests: `pnpm run test`
(Vitest). Product build: `pnpm run render:build`. The root `pnpm run build` also builds
`mockup-sandbox`, whose vite config throws unless `PORT` is set.

### Non-obvious gotchas

- The app reads configuration only from real environment variables (there is no dotenv
  loader). Export vars in the shell that launches each service; a `.env` file is ignored
  by the code.
- `ANTHROPIC_API_KEY` is required just to **boot** the API server, not only for analysis:
  `lib/integrations-anthropic-ai` throws at import time if neither `ANTHROPIC_API_KEY` nor
  `AI_INTEGRATIONS_ANTHROPIC_API_KEY` is set, and that module is imported by the contract
  routes. A valid key is also needed for the core upload -> analyze flow (Claude). Stripe
  and RevenueCat keys are optional (payments/mobile-unlock disable gracefully).
- Dev proxy gap: the Vite dev server has no `/api` proxy, and the web client calls the API
  with same-origin relative paths. On Replit a path-router bridges the two ports; that
  infra is absent here, so running the Vite dev server alone makes API-backed pages fail
  (e.g. Home crashes on `contracts.filter`). To exercise the full UI locally you need the
  SPA and API on one origin.
- The combined production server (`pnpm run render:start`, i.e. `STATIC_ROOT` set so the
  API serves the built SPA) currently crashes at boot: `app.ts` registers the SPA fallback
  as `app.get("*", ...)`, which Express 5 / `path-to-regexp@8` rejects
  (`Missing parameter name`). Running the API without `STATIC_ROOT` (API-only) avoids this.

### pnpm build approvals

`corepack` resolves pnpm v11, which uses the `allowBuilds` map (the older
`onlyBuiltDependencies` list is ignored) and errors (`ERR_PNPM_IGNORED_BUILDS`) on any
unapproved build script. `esbuild` must stay approved in `pnpm-workspace.yaml`
(`allowBuilds`) or `pnpm install` exits non-zero and blocks every `pnpm run` script. Use
`pnpm install --frozen-lockfile` to install without rewriting the lockfile (pnpm 11 will
otherwise prune it heavily).
