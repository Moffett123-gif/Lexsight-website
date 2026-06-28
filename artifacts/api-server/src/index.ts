import { runMigrations } from "stripe-replit-sync";
import app from "./app";
import { logger } from "./lib/logger";
import { getPublicAppUrl } from "./lib/publicUrl";
import { getStripeSync, usesReplitStripeConnector } from "./lib/stripeClient";

async function initStripe(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is required for Stripe integration");
  }

  await runMigrations({ databaseUrl });
  logger.info("Stripe schema ready");

  const stripeSync = await getStripeSync();
  const webhookUrl = `${getPublicAppUrl()}/api/stripe/webhook`;

  if (usesReplitStripeConnector()) {
    await stripeSync.findOrCreateManagedWebhook(webhookUrl);
    logger.info("Stripe webhook configured via Replit");
  } else {
    logger.info(
      { webhookUrl },
      "Stripe on Render: add this webhook URL in the Stripe Dashboard (Events: checkout.session.completed, etc.) and set STRIPE_WEBHOOK_SECRET",
    );
  }

  stripeSync
    .syncBackfill()
    .then(() => logger.info("Stripe data synced"))
    .catch((err) => logger.error({ err: String(err) }, "Stripe syncBackfill failed"));
}

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

// Stripe init runs before listen but must not take down the core contract app
// if Stripe has a transient failure — payments will fail loudly at call time.
await initStripe().catch((err) => {
  logger.error({ err: String(err) }, "Stripe initialization failed; payments disabled");
});

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");
});
