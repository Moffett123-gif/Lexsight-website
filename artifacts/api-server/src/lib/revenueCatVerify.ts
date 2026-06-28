import { logger } from "./logger";

// The premium entitlement that gates Fix-My-Contract + unlimited Q&A on mobile.
// Must match REVENUECAT_ENTITLEMENT_IDENTIFIER in the mobile client.
const PREMIUM_ENTITLEMENT = "premium";

// RevenueCat v1 REST endpoint the SDK itself uses. It is authenticated with the
// public SDK API key (the same keys embedded in the mobile app), so the server
// can re-verify a subscriber's entitlements with those public keys.
const SUBSCRIBERS_URL = "https://api.revenuecat.com/v1/subscribers";

// Entitlements are project-wide, so any app's public key in the project returns
// the same subscriber state. We try every key we have so a purchase made on any
// store (test / App Store / Play Store) verifies correctly.
function getVerificationKeys(): string[] {
  return [
    process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY,
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY,
    process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY,
  ].filter((k): k is string => typeof k === "string" && k.length > 0);
}

interface RevenueCatEntitlement {
  expires_date: string | null;
}

interface RevenueCatSubscriberResponse {
  subscriber?: {
    entitlements?: Record<string, RevenueCatEntitlement>;
  };
}

function isEntitlementActive(ent: RevenueCatEntitlement | undefined): boolean {
  if (!ent) return false;
  // A one-time (non-consumable) unlock has no expiry → lifetime access.
  // Subscriptions (or sandbox grants) carry an expiry we must honour.
  if (ent.expires_date == null) return true;
  const expiresMs = Date.parse(ent.expires_date);
  return Number.isNaN(expiresMs) ? true : expiresMs > Date.now();
}

/**
 * Verify that the given RevenueCat app user holds an active "premium"
 * entitlement. Returns false (never throws) on any error so callers can treat
 * verification failure as "not entitled".
 */
export async function hasActivePremiumEntitlement(appUserId: string): Promise<boolean> {
  const id = appUserId.trim();
  if (!id) return false;

  const keys = getVerificationKeys();
  if (keys.length === 0) {
    logger.error("RevenueCat verification keys are not configured");
    return false;
  }

  const encodedId = encodeURIComponent(id);

  for (const key of keys) {
    try {
      const resp = await fetch(`${SUBSCRIBERS_URL}/${encodedId}`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${key}`,
          Accept: "application/json",
        },
      });

      if (!resp.ok) {
        // 404 here means "no such subscriber for this app key" — try the next.
        logger.warn({ status: resp.status }, "RevenueCat subscriber lookup non-OK");
        continue;
      }

      const data = (await resp.json()) as RevenueCatSubscriberResponse;
      const ent = data.subscriber?.entitlements?.[PREMIUM_ENTITLEMENT];
      if (isEntitlementActive(ent)) return true;
    } catch (err) {
      logger.warn({ err }, "RevenueCat subscriber lookup failed");
      continue;
    }
  }

  return false;
}
