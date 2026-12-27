export type AiConfig = { provider: "anthropic" | "bedrock"; model: string; region?: string } | { provider: "recorded"; model: "recorded" };
export type AiStatus = { ready: true; config: AiConfig } | { ready: false; reason: string };

/**
 * Which AI service to use, from the server's settings (docs/RUNBOOK.md). Keys are read by the SDK
 * itself and never pass through here. Nothing is chosen by default, because the choice decides
 * which countries client text passes through.
 */
export function aiStatus(env: Record<string, string | undefined>): AiStatus {
  const off = (reason: string): AiStatus => ({ ready: false, reason });
  switch (env.AI_PROVIDER) {
    case undefined:
    case "":
      return off("AI_PROVIDER isn't set.");
    case "bedrock":
      if (!env.AWS_REGION) return off("AWS_REGION isn't set.");
      // Bedrock model names carry the area that text may be processed in, so there is no safe default.
      if (!env.AI_MODEL) return off("AI_MODEL isn't set.");
      return { ready: true, config: { provider: "bedrock", model: env.AI_MODEL, region: env.AWS_REGION } };
    case "anthropic":
      return { ready: true, config: { provider: "anthropic", model: env.AI_MODEL || "claude-opus-5-6" } };
    case "recorded":
      // Fixed answers about a made-up brand would be a disaster for a real client, so only the browser tests can have them.
      if (!env.CRAWL_TEST_HOST) return off("Recorded answers are only for the tests.");
      return { ready: true, config: { provider: "recorded", model: "recorded" } };
    default:
      return off(`AI_PROVIDER can't be “${env.AI_PROVIDER}”.`);
  }
}
