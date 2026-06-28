import Anthropic from "@anthropic-ai/sdk";

const apiKey =
  process.env.ANTHROPIC_API_KEY?.trim() ??
  process.env.AI_INTEGRATIONS_ANTHROPIC_API_KEY?.trim();

if (!apiKey) {
  throw new Error(
    "Anthropic API key required. Set ANTHROPIC_API_KEY (Render) or AI_INTEGRATIONS_ANTHROPIC_API_KEY (Replit).",
  );
}

const baseURL = process.env.AI_INTEGRATIONS_ANTHROPIC_BASE_URL?.trim();

export const anthropic = new Anthropic({
  apiKey,
  ...(baseURL ? { baseURL } : {}),
});
