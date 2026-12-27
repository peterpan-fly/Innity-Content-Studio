import { AI_PROVIDERS } from "@ics/schemas";
import OpenAI, { APIConnectionError, APIError, AuthenticationError, BadRequestError, PermissionDeniedError, RateLimitError, UnprocessableEntityError } from "openai";
import { z } from "zod";
import type { AiConfig } from "./config.ts";
import { ModelError, dataField, readAs, type Ask, type Model } from "./model.ts";

const client = (config: { baseUrl?: string; apiKey?: string }, send?: typeof fetch) => {
  if (!config.apiKey) throw new ModelError("setup", "The AI service has no key. A platform admin needs to add one under Manage, Settings.");
  // Organisation and project are given as null so nothing is picked up from the server's environment.
  return new OpenAI({ apiKey: config.apiKey, baseURL: config.baseUrl, organization: null, project: null, maxRetries: 3, timeout: 300_000, ...(send && { fetch: send }) });
};

/** Every service that isn't Claude, through the protocol that OpenAI started and the others follow. */
export function createOpenModel(config: AiConfig & { baseUrl: string }, send?: typeof fetch): Model {
  const api = client(config, send);
  const speaks = config.provider === "recorded" ? "chat" : AI_PROVIDERS[config.provider].speaks;
  return {
    async ask({ prompt, shared, input, schema }) {
      const started = Date.now();
      const shape = z.toJSONSchema(schema) as Record<string, unknown>;
      delete shape.$schema;
      const json = config.shape === "json";
      // Without a schema the service only promises some JSON, so the shape is described in words as well.
      const system = [prompt.system, dataField("brand_data", shared), ...(json ? [`Answer with one JSON object and nothing else. It must match this JSON Schema:\n${JSON.stringify(shape)}`] : [])].join("\n\n");
      const user = dataField("request_data", input);
      const got = await (speaks === "responses" ? viaResponses : viaChat)(api, config.model, { system, user, shape: json ? null : shape }).catch((e: unknown) => {
        throw explain(e);
      });
      return {
        output: readAs(schema, got.text),
        // Prices differ by provider and contract, so none is guessed.
        made: { prompt: `${prompt.id}@${prompt.version}`, model: got.model || config.model, inputTokens: got.inputTokens, outputTokens: got.outputTokens, costUsd: null, ms: Date.now() - started },
      };
    },
  };
}
interface Sent { system: string; user: string; shape: Record<string, unknown> | null }
interface Got { text: string; model: string; inputTokens: number; outputTokens: number }

async function viaResponses(api: OpenAI, model: string, { system, user, shape }: Sent): Promise<Got> {
  const r = await api.responses.create({
    model, instructions: system, input: user,
    text: { format: shape ? { type: "json_schema", name: "answer", strict: true, schema: shape } : { type: "json_object" } },
    // Otherwise the service keeps the text so that it can be continued later.
    store: false,
  });
  if (r.output.some((o) => o.type === "message" && o.content.some((c) => c.type === "refusal")) || r.incomplete_details?.reason === "content_filter") throw refused();
  if (r.status !== "completed") throw cut();
  return { text: r.output_text, model: r.model, inputTokens: r.usage?.input_tokens ?? 0, outputTokens: r.usage?.output_tokens ?? 0 };
}
async function viaChat(api: OpenAI, model: string, { system, user, shape }: Sent): Promise<Got> {
  const r = await api.chat.completions.create({
    model, messages: [{ role: "system", content: system }, { role: "user", content: user }],
    response_format: shape ? { type: "json_schema", json_schema: { name: "answer", strict: true, schema: shape } } : { type: "json_object" },
  });
  const choice = r.choices?.[0];
  if (choice?.message.refusal || choice?.finish_reason === "content_filter") throw refused();
  if (choice?.finish_reason !== "stop") throw cut();
  return { text: choice.message.content ?? "", model: r.model, inputTokens: r.usage?.prompt_tokens ?? 0, outputTokens: r.usage?.completion_tokens ?? 0 };
}
const refused = () => new ModelError("refused", "The AI declined to write this. Write it by hand, or change the brief.");
const cut = () => new ModelError("unusable", "The AI's answer was cut short. Try again.");

function explain(e: unknown): Error {
  if (e instanceof ModelError) return e;
  if (e instanceof AuthenticationError || e instanceof PermissionDeniedError) return new ModelError("setup", "The AI service refused the key. A platform admin needs to check the AI service under Manage, Settings.");
  // A used-up balance also arrives as a rate limit, and waiting never fixes that.
  if (e instanceof RateLimitError) return e.code === "insufficient_quota" ? new ModelError("setup", "The AI service says the account has no credit left. Top it up with the provider.") : new ModelError("busy", "The AI service is at its limit. Try again in a few minutes.");
  if (e instanceof APIConnectionError) return new ModelError("busy", "The AI service couldn't be reached. Try again in a few minutes.");
  if (e instanceof BadRequestError || e instanceof UnprocessableEntityError) {
    console.error("ai:", e.message);
    return new ModelError("setup", "The AI service didn't accept the request. A platform admin needs to check the AI service under Manage, Settings.", true);
  }
  if (e instanceof APIError) {
    if (e.status === 402) return new ModelError("setup", "The AI service says the account has no credit left. Top it up with the provider.");
    return e.status === 404 ? new ModelError("setup", "The AI service doesn't know this model or address. A platform admin needs to check them under Manage, Settings.") : new ModelError("busy", "The AI service had a problem. Try again in a few minutes.");
  }
  console.error("ai:", e instanceof Error ? e.message : e);
  return new ModelError("setup", "The AI service couldn't be used. A platform admin needs to check it under Manage, Settings.");
}

/** Names of the models this key can use. */
export const listOpenModels = async (config: { baseUrl: string; apiKey: string }, send?: typeof fetch): Promise<string[]> => {
  try {
    const names: string[] = [];
    for await (const m of client(config, send).models.list()) if (names.push(m.id.replace(/^models\//, "")) >= 500) break;
    return names;
  } catch (e) {
    throw explain(e);
  }
};

export const probe = { prompt: { id: "connection-check", version: 1, system: "This is a connection check. Set ready to true and copy the word from the request into word." }, shared: {}, input: { word: "kopi" }, schema: z.object({ ready: z.boolean(), word: z.string() }), effort: "low" } satisfies Ask<{ ready: boolean; word: string }>;
