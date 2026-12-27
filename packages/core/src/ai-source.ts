import { createImageModel, createModel, type AiConfig, type ImageModel, type Model } from "@ics/ai";
import { seal, unseal } from "@ics/commerce";
import { safeSend, type FetchLimits } from "@ics/crawler";
import { schema, type Tx } from "@ics/db";
import { eq, sql } from "drizzle-orm";

export interface AiSourceOptions {
  /** Used while nothing is saved on the Settings screen. */
  model?: Model | null;
  images?: ImageModel | null;
  secret?: string | null;
  /** For tests only. */
  allowPrivate?: readonly string[];
}
export const NO_AI = "No AI service is set up yet. An Innity platform admin needs to add one under Manage, Settings.";
const WHERE = "platform:ai";
const WHERE_IMAGES = "platform:image";

/** Sends to addresses that people typed: public ones only, https only, and never on to another address. */
export const modelFetch = (allowPrivate?: readonly string[]): typeof fetch => async (input, init) => {
  const headers = Object.fromEntries(new Headers(init?.headers));
  delete headers["accept-encoding"];
  const res = await safeSend(input instanceof Request ? input.url : String(input), { method: init?.method === "GET" ? "GET" : "POST", headers, body: typeof init?.body === "string" ? init.body : undefined }, { timeoutMs: 300_000, allowPrivate, maxBytes: 40_000_000 } satisfies Partial<FetchLimits>);
  return new Response(res.body, { status: res.status, headers: Object.entries(res.headers).flatMap(([k, v]) => (typeof v === "string" ? [[k, v] as [string, string]] : [])) });
};

/** Finds the AI service at the moment it is needed, so a change on the Settings screen works without a restart. */
export function createAiSource({ model: fallback = null, images: drawFallback = null, secret = null, allowPrivate }: AiSourceOptions) {
  let last: { sealed: string; model: Model | null } | null = null;
  const send = modelFetch(allowPrivate);
  const open = (sealed: string, where = WHERE): AiConfig | null => {
    try {
      return secret ? (unseal(secret, where, sealed) as AiConfig) : null;
    } catch {
      return null;
    }
  };
  const from = (sealed: string | null | undefined): Model | null => {
    if (!sealed) return fallback;
    if (last?.sealed !== sealed) {
      // A key that can't be read any more turns AI off. Falling back would quietly send text somewhere else.
      const config = open(sealed);
      last = { sealed, model: config && createModel(config, send) };
    }
    return last.model;
  };
  const sealedFor = async (tx: Tx) => (await tx.execute<{ sealed: string | null }>(sql`select app.ai_setting() as sealed`)).rows[0]?.sealed ?? null;
  return {
    send, open, sealedFor,
    seal: (config: AiConfig) => seal(secret!, WHERE, config),
    sealImages: (config: AiConfig) => seal(secret!, WHERE_IMAGES, config),
    openImages: (sealed: string) => open(sealed, WHERE_IMAGES),
    /** Whether the worker can make pictures. People's own requests never carry the key. */
    canDraw: async (tx: Tx) => { const on = (await tx.execute<{ on: string | null }>(sql`select app.image_setting() as on`)).rows[0]?.on; return on ? on === "on" : Boolean(drawFallback); },
    imageKey: async (tx: Tx) => (await tx.execute<{ sealed: string | null }>(sql`select app.image_key() as sealed`)).rows[0]?.sealed ?? null,
    imagesForWorker: async (tx: Tx): Promise<ImageModel | null> => {
      const [row] = await tx.select({ sealed: schema.platformSetting.sealed }).from(schema.platformSetting).where(eq(schema.platformSetting.key, "image"));
      if (!row) return drawFallback;
      const config = row.sealed ? open(row.sealed, WHERE_IMAGES) : null;
      return config && createImageModel(config, send);
    },
    forPerson: async (tx: Tx) => from(await sealedFor(tx)),
    forWorker: async (tx: Tx) => from((await tx.select({ sealed: schema.platformSetting.sealed }).from(schema.platformSetting).where(eq(schema.platformSetting.key, "ai")))[0]?.sealed),
  };
}
export type AiSource = ReturnType<typeof createAiSource>;
