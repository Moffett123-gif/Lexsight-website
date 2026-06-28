import Stripe from "stripe";
import { StripeSync } from "stripe-replit-sync";

function credentialsFromEnv(): { secretKey: string; webhookSecret?: string } | null {
  const secretKey = process.env.STRIPE_SECRET_KEY?.trim();
  if (!secretKey) return null;
  return {
    secretKey,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET?.trim(),
  };
}

/**
 * Fetches Stripe credentials from env (Render / self-hosted) or the Replit connection API.
 */
async function getStripeCredentials(): Promise<{ secretKey: string; webhookSecret?: string }> {
  const fromEnv = credentialsFromEnv();
  if (fromEnv) return fromEnv;

  const hostname = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const replIdentity = process.env.REPL_IDENTITY;
  const replRenewal = process.env.WEB_REPL_RENEWAL;
  const xReplitToken = replIdentity
    ? "repl " + replIdentity
    : replRenewal
      ? "depl " + replRenewal
      : null;

  if (!hostname || !xReplitToken) {
    throw new Error(
      "Stripe not configured. Set STRIPE_SECRET_KEY (and STRIPE_WEBHOOK_SECRET) or connect Stripe on Replit.",
    );
  }

  const resp = await fetch(
    `https://${hostname}/api/v2/connection?include_secrets=true&connector_names=stripe`,
    {
      headers: { Accept: "application/json", X_REPLIT_TOKEN: xReplitToken },
      signal: AbortSignal.timeout(10_000),
    },
  );

  if (!resp.ok) {
    throw new Error(`Failed to fetch Stripe credentials: ${resp.status} ${resp.statusText}`);
  }

  const data = (await resp.json()) as {
    items?: Array<{
      environment?: string;
      settings?: { secret_key?: string; secret?: string; webhook_secret?: string };
    }>;
  };

  const items = data.items ?? [];
  const targetEnv = replIdentity ? "development" : "production";
  const match = items.find((it) => it.environment === targetEnv) ?? items[0];
  const settings = match?.settings;
  const secretKey = settings?.secret_key ?? settings?.secret;

  if (!secretKey) {
    throw new Error(
      "Stripe integration not connected or missing secret key. Connect Stripe via Replit first.",
    );
  }

  return {
    secretKey,
    webhookSecret: settings?.webhook_secret,
  };
}

/**
 * Whether Stripe is operating in LIVE mode for the current runtime.
 */
export function isStripeLiveMode(): boolean {
  const fromEnv = credentialsFromEnv();
  if (fromEnv) {
    return fromEnv.secretKey.startsWith("sk_live_");
  }
  return !process.env.REPL_IDENTITY;
}

/** True when Stripe credentials come from Replit managed connectors. */
export function usesReplitStripeConnector(): boolean {
  return credentialsFromEnv() === null;
}

export async function getUncachableStripeClient(): Promise<Stripe> {
  const { secretKey } = await getStripeCredentials();
  return new Stripe(secretKey);
}

export async function getStripeSync(): Promise<StripeSync> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL environment variable is required");
  }

  const { secretKey, webhookSecret } = await getStripeCredentials();
  return new StripeSync({
    poolConfig: { connectionString: databaseUrl },
    stripeSecretKey: secretKey,
    stripeWebhookSecret: webhookSecret ?? "",
  });
}
