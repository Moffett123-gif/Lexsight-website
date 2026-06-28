/**
 * Public HTTPS origin for Stripe checkout return URLs and webhooks.
 * On Render, RENDER_EXTERNAL_URL is set automatically; override with PUBLIC_APP_URL
 * when using a custom domain (e.g. https://lexsight.applicationsforall.dev).
 */
export function getPublicAppUrl(): string {
  const explicit = process.env.PUBLIC_APP_URL?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, "");
  }

  const renderUrl = process.env.RENDER_EXTERNAL_URL?.trim();
  if (renderUrl) {
    return renderUrl.replace(/\/+$/, "");
  }

  const replitDomain = process.env.REPLIT_DOMAINS?.split(",")[0]?.trim();
  if (replitDomain) {
    return `https://${replitDomain}`;
  }

  throw new Error(
    "Public app URL not configured. Set PUBLIC_APP_URL, deploy on Render, or set REPLIT_DOMAINS.",
  );
}
