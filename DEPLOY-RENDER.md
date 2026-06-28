# Deploy LexSight to Render

Move the **website** monorepo off Replit while keeping the same product: upload UI, AI analysis, Stripe payments.

## What Render runs

One **Web Service** that:

- Serves the React frontend at `/`
- Serves the Express API at `/api`
- Uses **PostgreSQL** on Render for contracts + Stripe sync tables

The mobile app (`app/`) is unchanged — point `EXPO_PUBLIC_DOMAIN` at your new Render hostname when ready.

---

## Before you start

Gather these from your existing Replit / Stripe / Anthropic accounts:

| Secret | Where to get it |
|--------|------------------|
| `ANTHROPIC_API_KEY` | [console.anthropic.com](https://console.anthropic.com) → API keys |
| `STRIPE_SECRET_KEY` | Stripe Dashboard → Developers → API keys → **Secret** (`sk_live_...` for production) |
| `STRIPE_WEBHOOK_SECRET` | Created in step 6 below (`whsec_...`) |

---

## Step 1 — Push code to GitHub (recommended)

Render deploys from Git. In the `website` folder:

```powershell
cd "C:\Users\MOFFE\Projects\Lexsight-Mobile and Website\website"
git init
git add .
git commit -m "Prepare LexSight for Render deployment"
```

Create a repo on GitHub and push (or use Render’s manual deploy from a connected repo).

---

## Step 2 — Create the Render Blueprint

1. Go to [dashboard.render.com](https://dashboard.render.com)
2. **New** → **Blueprint**
3. Connect the GitHub repo containing the `website` folder (or paste `render.yaml` if prompted)
4. Render creates:
   - **lexsight-db** (PostgreSQL)
   - **lexsight-web** (Web Service)

---

## Step 3 — Add environment secrets

In **lexsight-web** → **Environment**, set:

| Key | Value |
|-----|--------|
| `ANTHROPIC_API_KEY` | Your Anthropic key |
| `STRIPE_SECRET_KEY` | Live secret key (`sk_live_...`) |
| `STRIPE_WEBHOOK_SECRET` | From step 6 (can add after first deploy) |

Optional for mobile unlock verification:

- `EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY`
- `EXPO_PUBLIC_REVENUECAT_TEST_API_KEY`

`DATABASE_URL` and `STATIC_ROOT` are set by `render.yaml`.

---

## Step 4 — First deploy

Render will:

1. `pnpm install`
2. Build frontend + API (`pnpm run render:build`)
3. Push DB schema (`pnpm --filter @workspace/db run push`)
4. Start the server

When it’s green, open the URL Render gives you (e.g. `https://lexsight-web.onrender.com`).

---

## Step 5 — Migrate data from Replit (optional)

If you want existing contracts from Replit Postgres:

1. Export from Replit’s database (Replit → Database → connection string → `pg_dump`)
2. Import into Render Postgres (`psql` or Render’s connection info)

Skip this if you’re fine starting fresh.

---

## Step 6 — Stripe webhook (required for payments)

1. Stripe Dashboard → **Developers** → **Webhooks** → **Add endpoint**
2. URL: `https://YOUR-RENDER-URL.onrender.com/api/stripe/webhook`
3. Events: at minimum `checkout.session.completed` (add others if Stripe sync docs recommend)
4. Copy the **Signing secret** (`whsec_...`)
5. Paste into Render env as `STRIPE_WEBHOOK_SECRET`
6. Redeploy or restart the service

Check server logs on startup — they print the webhook URL to register.

---

## Step 7 — Custom domain (optional)

1. Render → **lexsight-web** → **Settings** → **Custom Domains**
2. Add e.g. `lexsight.applicationsforall.dev`
3. Add the DNS records Render shows at your registrar
4. Set env var: `PUBLIC_APP_URL=https://lexsight.applicationsforall.dev`
5. Update Stripe webhook URL to use the custom domain
6. Update mobile app `EXPO_PUBLIC_DOMAIN` to the domain **without** `https://`

---

## Local smoke test (optional)

```powershell
cd website
copy .env.example .env
# Fill in DATABASE_URL, ANTHROPIC_API_KEY, STRIPE_SECRET_KEY (test keys ok)

pnpm install
pnpm --filter @workspace/db run push
BASE_PATH=/ PORT=25001 pnpm --filter @workspace/contract-summarizer run build
pnpm --filter @workspace/api-server run build

$env:PORT="8080"
$env:STATIC_ROOT="artifacts/contract-summarizer/dist/public"
pnpm run render:start
```

Open `http://localhost:8080`

---

## Replit vs Render

| | Replit | Render |
|---|--------|--------|
| Stripe keys | Replit integration | `STRIPE_SECRET_KEY` env |
| Anthropic | Replit AI integration | `ANTHROPIC_API_KEY` env |
| Webhook | Auto-managed | You add in Stripe Dashboard |
| Public URL | `*.replit.app` | `*.onrender.com` or custom domain |

Replit deployment still works if you keep using Replit env vars — the code supports both.

---

## Troubleshooting

**Build fails on `Use pnpm instead`** — Render must use pnpm. The blueprint runs `corepack enable && pnpm install`.

**Payments fail** — Check `STRIPE_SECRET_KEY` is live (`sk_live_`) for production, webhook secret matches, webhook URL is correct.

**AI fails** — Check `ANTHROPIC_API_KEY` and Render logs.

**Blank page** — Confirm `STATIC_ROOT` is `artifacts/contract-summarizer/dist/public` and the frontend build succeeded.

**Cold starts** — Free/starter plans sleep when idle; first load may take ~30s. Upgrade plan or use a uptime ping if needed.
