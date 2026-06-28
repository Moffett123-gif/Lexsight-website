import { getUncachableStripeClient } from "./stripeClient";
import type Stripe from "stripe";

/**
 * Creates the paid one-time products + $4.99 prices in Stripe:
 *   - "Contract Fix" (kind: contract_fix) — AI-rewritten corrected contract
 *   - "Large Contract Analysis" (kind: large_analysis) — analysis of files over 5 MB
 *
 * Idempotent: safe to run multiple times. Webhooks (stripe-replit-sync) sync
 * the created product/price into the local `stripe` schema automatically.
 *
 * Run with: pnpm --filter @workspace/scripts exec tsx src/seed-stripe-products.ts
 */
async function ensureProduct(
  stripe: Stripe,
  opts: { kind: string; name: string; description: string },
) {
  const existing = await stripe.products.search({
    query: `metadata['kind']:'${opts.kind}' AND active:'true'`,
  });

  if (existing.data.length > 0) {
    const product = existing.data[0];
    console.log(`"${opts.name}" product already exists: ${product.id}`);
    const prices = await stripe.prices.list({ product: product.id, active: true });
    if (prices.data.length > 0) {
      console.log(`  Existing price: ${prices.data[0].id} ($${(prices.data[0].unit_amount ?? 0) / 100})`);
      return;
    }
    const price = await stripe.prices.create({
      product: product.id,
      unit_amount: 499,
      currency: "usd",
      metadata: { kind: opts.kind },
    });
    console.log(`  Created price: ${price.id} ($4.99)`);
    return;
  }

  const product = await stripe.products.create({
    name: opts.name,
    description: opts.description,
    metadata: { kind: opts.kind },
  });
  console.log(`Created product: ${product.name} (${product.id})`);

  const price = await stripe.prices.create({
    product: product.id,
    unit_amount: 499,
    currency: "usd",
    metadata: { kind: opts.kind },
  });
  console.log(`  Created one-time price: $4.99 (${price.id})`);
}

async function createProducts() {
  const stripe = await getUncachableStripeClient();

  await ensureProduct(stripe, {
    kind: "contract_fix",
    name: "Contract Fix",
    description: "AI-rewritten, corrected version of your contract — red flags fixed and missing clauses added.",
  });

  await ensureProduct(stripe, {
    kind: "large_analysis",
    name: "Large Contract Analysis",
    description: "Full AI analysis of a large contract (files over 5 MB).",
  });

  console.log("Done. Webhooks will sync these into the local stripe schema.");
}

createProducts().catch((err) => {
  console.error("Error creating products:", err?.message ?? err);
  process.exit(1);
});
