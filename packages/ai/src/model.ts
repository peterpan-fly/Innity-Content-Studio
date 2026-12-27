import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";
import Anthropic, { APIConnectionError, APIError, AuthenticationError, BadRequestError, PermissionDeniedError, RateLimitError } from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import type { AiConfig } from "./config.ts";
import { createOpenModel } from "./open-model.ts";
import { recorded } from "./recorded.ts";

/** A prompt lives in its own file. Change the words and the version goes up (AGENT-02). */
export interface Prompt {
  id: string;
  version: number;
  system: string;
}
export interface Ask<T> {
  prompt: Prompt;
  /** Facts shared by many requests, such as the brand. Cached by the provider. */
  shared: unknown;
  /** What this one request is about. */
  input: unknown;
  schema: z.ZodType<T>;
  effort: "low" | "medium" | "high";
}
/** Kept with every output (AGENT-02). */
export interface Made {
  prompt: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** In US dollars at list price, or null when the provider's price isn't known here. */
  costUsd: number | null;
  ms: number;
}
export interface Model {
  ask<T>(request: Ask<T>): Promise<{ output: T; made: Made }>;
}

/** A model problem in words a person can act on. `setup` means every other request will fail the same way. */
export class ModelError extends Error {
  readonly kind: "refused" | "unusable" | "busy" | "setup";
  /** The service understood who we are but not what we sent, such as a setting it doesn't have. */
  readonly unaccepted: boolean;
  constructor(kind: ModelError["kind"], message: string, unaccepted = false) {
    super(message);
    this.kind = kind;
    this.unaccepted = unaccepted;
  }
}

/** Untrusted words travel as JSON inside named tags, and can't close the tag themselves (AGENT-05, INV-8). */
export const dataField = (name: string, value: unknown) => `<${name}>\n${JSON.stringify(value, null, 1).replaceAll("<", "\\u003c")}\n</${name}>`;

// US dollars for a million tokens: input, output, cache write, cache read. Direct Claude API list prices, December 2026.
const PRICES: Record<string, [number, number, number, number]> = {
  "claude-opus-5-6": [4, 20, 5, 0.2],
  "claude-sonnet-5-6": [2, 10, 2.5, 0.1],
};

/** `send` carries requests to addresses that people typed, so the caller can refuse private ones. */
export function createModel(config: AiConfig, send?: typeof fetch): Model {
  if (config.provider === "recorded") return recorded;
  if (config.baseUrl) return createOpenModel({ ...config, baseUrl: config.baseUrl }, send);
  const direct = config.provider === "anthropic";
  const options = { maxRetries: 3, timeout: 300_000, ...(config.apiKey && { apiKey: config.apiKey }) };
  const client = direct ? new Anthropic(options) : new AnthropicBedrock({ ...options, awsRegion: config.region });
  return {
    async ask({ prompt, shared, input, schema, effort }) {
      const started = Date.now();
      // Only the schema: the SDK's own reader throws on a cut-off answer before the stop reason can be checked.
      const { type, schema: shape } = betaZodOutputFormat(schema);
      const message = await client.beta.messages
        .stream({
          model: config.model,
          max_tokens: 32_000,
          thinking: { type: "adaptive" },
          output_config: { effort, format: { type, schema: shape } },
          system: [
            { type: "text", text: prompt.system },
            { type: "text", text: dataField("brand_data", shared), cache_control: { type: "ephemeral" } },
          ],
          messages: [{ role: "user", content: dataField("request_data", input) }],
          // If the safety checks decline a request, the provider tries its default stand-in model. Direct API only.
          ...(direct && { fallbacks: "default" as const, betas: ["server-side-fallback-2026-07-01"] }),
        })
        .finalMessage()
        .catch((e: unknown) => {
          throw explain(e);
        });
      if (message.stop_reason === "refusal") throw new ModelError("refused", "The AI declined to write this. Write it by hand, or change the brief.");
      if (message.stop_reason !== "end_turn") throw new ModelError("unusable", "The AI's answer was cut short. Try again.");
      const text = message.content.filter((b) => b.type === "text").at(-1)?.text ?? "";
      const output = readAs(schema, text);
      const u = message.usage;
      const price = direct ? PRICES[message.model] : undefined;
      const written = u.cache_creation_input_tokens ?? 0;
      const read = u.cache_read_input_tokens ?? 0;
      return {
        output,
        made: {
          prompt: `${prompt.id}@${prompt.version}`, model: message.model, inputTokens: u.input_tokens + written + read, outputTokens: u.output_tokens, ms: Date.now() - started,
          costUsd: price ? (u.input_tokens * price[0] + u.output_tokens * price[1] + written * price[2] + read * price[3]) / 1e6 : null,
        },
      };
    },
  };
}

export function readAs<T>(schema: z.ZodType<T>, text: string): T {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ModelError("unusable", "The AI's answer couldn't be read. Try again.");
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new ModelError("unusable", "The AI's answer was missing something. Try again.");
  return parsed.data;
}

function explain(e: unknown): Error {
  if (e instanceof ModelError) return e;
  if (e instanceof AuthenticationError || e instanceof PermissionDeniedError) return new ModelError("setup", "The AI service refused the key or sign-in. A platform admin needs to check the AI service under Manage, Settings.");
  if (e instanceof RateLimitError) return new ModelError("busy", "The AI service is at its limit. Try again in a few minutes.");
  if (e instanceof APIConnectionError) return new ModelError("busy", "The AI service couldn't be reached. Try again in a few minutes.");
  if (e instanceof BadRequestError) {
    // Bedrock reports an answer that never matched the shape as a bad request.
    if (/schema/i.test(e.message) && /enforce|match/i.test(e.message)) return new ModelError("unusable", "The AI's answer couldn't be read. Try again.");
    console.error("ai:", e.message);
    return new ModelError("setup", "The AI service didn't accept the request. A platform admin needs to check the AI service under Manage, Settings.");
  }
  if (e instanceof APIError) return new ModelError(e.status === 404 ? "setup" : "busy", e.status === 404 ? "The AI service doesn't know this model. A platform admin needs to check the name under Manage, Settings." : "The AI service had a problem. Try again in a few minutes.");
  // A Bedrock request without credentials fails before it is sent.
  console.error("ai:", e instanceof Error ? e.message : e);
  return new ModelError("setup", "The AI service couldn't be used. A platform admin needs to check it under Manage, Settings.");
}
