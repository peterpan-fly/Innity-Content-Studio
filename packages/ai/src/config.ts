import { AI_PROVIDERS, AI_PROVIDER_IDS, IMAGE_PROVIDER_IDS, aiAddress, type AiProviderId } from "@ics/schemas";

export interface AiConfig {
  /** "recorded" gives fixed answers, for the browser tests only. */
  provider: AiProviderId | "recorded";
  model: string;
  /** Bedrock only. */
  region?: string;
  /** For everything that isn't Claude. */
  baseUrl?: string;
  /** Left out when the SDK finds its own sign-in, such as an AWS role on the server. */
  apiKey?: string;
  /** How answers are kept in shape. Found out by the check before saving. */
  shape?: "schema" | "json";
}
export type AiStatus = { ready: true; config: AiConfig } | { ready: false; reason: string };

/**
 * The AI service in the server's own settings (docs/RUNBOOK.md), used while none is saved on the
 * Settings screen. Nothing is chosen by default, because the choice decides which countries client
 * text passes through.
 */
export function aiStatus(env: Record<string, string | undefined>): AiStatus {
  const off = (reason: string): AiStatus => ({ ready: false, reason });
  const provider = env.AI_PROVIDER as AiProviderId | "recorded" | "" | undefined;
  if (!provider) return off("AI_PROVIDER isn't set.");
  if (provider === "recorded")
    // Fixed answers about a made-up brand would be a disaster for a real client, so only the browser tests can have them.
    return env.CRAWL_TEST_HOST ? { ready: true, config: { provider, model: "recorded" } } : off("Recorded answers are only for the tests.");
  if (!AI_PROVIDER_IDS.includes(provider)) return off(`AI_PROVIDER can't be “${provider}”.`);
  // Bedrock model names carry the area that text may be processed in, so there is no safe default.
  const model = env.AI_MODEL || (provider === "anthropic" ? "claude-opus-5-6" : "");
  if (provider === "bedrock" && !env.AWS_REGION) return off("AWS_REGION isn't set.");
  if (!model) return off("AI_MODEL isn't set.");
  if (AI_PROVIDERS[provider].speaks !== "claude" && !env.AI_API_KEY) return off("AI_API_KEY isn't set.");
  const { problem, ...address } = aiAddress({ provider, region: env.AWS_REGION, baseUrl: env.AI_BASE_URL });
  return problem ? off(`AI_BASE_URL: ${problem}`) : { ready: true, config: { provider, model, ...address, ...(env.AI_API_KEY && { apiKey: env.AI_API_KEY }) } };
}

/** The picture service in the server's own settings, used while none is saved on the Settings screen. */
export function imageStatus(env: Record<string, string | undefined>): AiStatus {
  const off = (reason: string): AiStatus => ({ ready: false, reason });
  const provider = env.IMAGE_PROVIDER as AiProviderId | "recorded" | "" | undefined;
  if (!provider) return off("IMAGE_PROVIDER isn't set.");
  if (provider === "recorded") return env.CRAWL_TEST_HOST ? { ready: true, config: { provider, model: "recorded" } } : off("Recorded pictures are only for the tests.");
  if (!IMAGE_PROVIDER_IDS.includes(provider)) return off(`IMAGE_PROVIDER can't be “${provider}”.`);
  const model = env.IMAGE_MODEL || AI_PROVIDERS[provider].images!.models[0];
  if (!model) return off("IMAGE_MODEL isn't set.");
  if (!env.IMAGE_API_KEY) return off("IMAGE_API_KEY isn't set.");
  const { problem, ...address } = aiAddress({ provider, baseUrl: env.IMAGE_BASE_URL });
  return problem ? off(`IMAGE_BASE_URL: ${problem}`) : { ready: true, config: { provider, model, ...address, apiKey: env.IMAGE_API_KEY } };
}
