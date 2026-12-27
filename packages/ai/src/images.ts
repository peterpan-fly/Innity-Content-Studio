import { AI_PROVIDERS, type AiProviderId } from "@ics/schemas";
import type { AiConfig } from "./config.ts";
import { ModelError, dataField } from "./model.ts";
import { listOpenModels } from "./open-model.ts";
import { ILLUSTRATOR } from "./prompts/picture.ts";

export type Shape = "square" | "portrait" | "wide";
export interface PictureAsk {
  /** What the picture is about. Untrusted, like everything a person or a website wrote. */
  about: { brand: string; product: string; description: string; idea: string; colours: string[]; space: string };
  shape: Shape;
}
export interface Drawn {
  bytes: Buffer;
  mime: "image/png" | "image/jpeg" | "image/webp";
  made: { prompt: string; model: string; ms: number };
}
export interface ImageModel {
  draw(ask: PictureAsk): Promise<Drawn>;
}

const REFUSED = "The picture service declined to make this one. Change the words, then try again.";
const SETUP = "A platform admin needs to check the picture service under Manage, Settings.";
/** The type is read from the bytes, never taken from what a service says. */
export function pictureType(b: Buffer): Drawn["mime"] | null {
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP" ? "image/webp" : null;
}

const SIZE: Record<Shape, string> = { square: "1024x1024", portrait: "1024x1536", wide: "1536x1024" };
const RATIO: Record<Shape, string> = { square: "1:1", portrait: "3:4", wide: "16:9" };

interface Call { url: string; headers: Record<string, string>; body: unknown; read: (out: never) => string | undefined }
type Listed = { data?: { b64_json?: string }[] };
/** Each provider has its own way to ask for a picture. These follow the guides linked in ai-providers.ts. */
function callFor(c: AiConfig, prompt: string, shape: Shape): Call {
  const bearer = { authorization: `Bearer ${c.apiKey}` };
  const open = { url: `${c.baseUrl}/images/generations`, headers: bearer, read: (o: Listed) => o.data?.[0]?.b64_json };
  switch (c.provider) {
    case "openai": return { ...open, body: { model: c.model, prompt, n: 1, size: SIZE[shape], quality: "medium", output_format: "jpeg" } };
    case "azure": return { ...open, url: `${open.url}?api-version=preview`, headers: { "api-key": c.apiKey! }, body: { model: c.model, prompt, n: 1, size: SIZE[shape], quality: "medium", output_format: "jpeg" } };
    case "xai": return { ...open, body: { model: c.model, prompt, n: 1, aspect_ratio: RATIO[shape], response_format: "b64_json" } };
    case "openrouter": return { ...open, url: `${c.baseUrl}/images`, body: { model: c.model, prompt, aspect_ratio: RATIO[shape] } };
    case "gemini": return {
      // Google's OpenAI-style address doesn't make pictures, so this goes to its own one on the same host.
      url: `${new URL(c.baseUrl!).origin}/v1/models/${encodeURIComponent(c.model)}:generateContent`, headers: { "x-goog-api-key": c.apiKey! },
      body: { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ["IMAGE"], responseFormat: { image: { aspectRatio: RATIO[shape], imageSize: "1K" } } } },
      read: (o: { candidates?: { finishReason?: string; content?: { parts?: { thought?: boolean; inlineData?: { data?: string } }[] } }[]; promptFeedback?: { blockReason?: string } }) => {
        const first = o.candidates?.[0];
        const data = first?.content?.parts?.find((p) => !p.thought && p.inlineData?.data)?.inlineData?.data;
        if (!data && (o.promptFeedback?.blockReason || /SAFETY|PROHIBITED|BLOCKLIST|RECITATION/.test(first?.finishReason ?? ""))) throw new ModelError("refused", REFUSED);
        return data;
      },
    };
    default: return { ...open, body: { model: c.model, prompt, n: 1, size: SIZE[shape], response_format: "b64_json" } };
  }
}

function explain(status: number, text: string): ModelError {
  let code = "";
  try {
    const { error } = JSON.parse(text) as { error?: { code?: unknown; type?: unknown } };
    code = `${error?.code ?? ""} ${error?.type ?? ""}`;
  } catch { /* Not every service answers in JSON. */ }
  if (/moderation|content_policy|content_filter/i.test(code)) return new ModelError("refused", REFUSED);
  if (status === 401 || status === 403) return new ModelError("setup", `The picture service refused the key, or the account may not make pictures yet. ${SETUP}`);
  if (status === 402 || /insufficient_quota|billing/.test(code)) return new ModelError("setup", "The picture service says the account has no credit left. Top it up with the provider.");
  if (status === 404) return new ModelError("setup", `The picture service doesn't know this model or address. ${SETUP}`);
  if (status === 429) return new ModelError("busy", "The picture service is at its limit. Try again in a few minutes.");
  if (status >= 500) return new ModelError("busy", "The picture service had a problem. Try again in a few minutes.");
  return new ModelError("setup", `The picture service didn't accept the request. ${SETUP}`, true);
}

/** `send` carries requests to addresses that people typed, so the caller can refuse private ones. */
export function createImageModel(config: AiConfig, send: typeof fetch = fetch, waitMs = 4000): ImageModel {
  if (config.provider === "recorded") return recordedImages;
  return {
    async draw({ about, shape }) {
      const started = Date.now();
      if (!config.apiKey) throw new ModelError("setup", `The picture service has no key. ${SETUP}`);
      const call = callFor(config, `${ILLUSTRATOR.system}\n\n${dataField("picture_data", about)}`, shape);
      for (let turn = 0; ; turn++) {
        const res = await send(call.url, { method: "POST", headers: { "content-type": "application/json", ...call.headers }, body: JSON.stringify(call.body) }).catch(() => null);
        const text = res ? await res.text() : "";
        const problem = !res ? new ModelError("busy", "The picture service couldn't be reached. Try again in a few minutes.") : res.ok ? null : explain(res.status, text);
        if (problem) {
          if (problem.kind !== "busy" || turn >= 2) throw problem;
          await new Promise((r) => setTimeout(r, waitMs * 2 ** turn));
          continue;
        }
        let data: string | undefined;
        try {
          data = call.read(JSON.parse(text) as never);
        } catch (e) {
          if (e instanceof ModelError) throw e;
        }
        const bytes = Buffer.from(data ?? "", "base64");
        const mime = pictureType(bytes);
        if (!mime) throw new ModelError("unusable", "The picture service answered without a picture. Try again, or choose another model.");
        return { bytes, mime, made: { prompt: `${ILLUSTRATOR.id}@${ILLUSTRATOR.version}`, model: config.model, ms: Date.now() - started } };
      }
    },
  };
}

/** Makes one small made-up picture. No client text is sent, but the provider charges for it. */
export const checkImages = async (config: AiConfig, send?: typeof fetch) =>
  void (await createImageModel(config, send, 500).draw({ shape: "square", about: { brand: "Connection check", product: "Coffee", description: "A cup of coffee", idea: "A plain cup of coffee on a wooden table", colours: ["#ffffff"], space: "anywhere" } }));

const DRAWS = /image|imagine|flux|seedream|dall-e|diffusion/i;
/** The models of this key that make pictures. */
export async function listImageModels(config: Omit<AiConfig, "model">, send: typeof fetch = fetch): Promise<string[]> {
  const at = { baseUrl: config.baseUrl!, apiKey: config.apiKey ?? "" };
  if (config.provider !== "openrouter") {
    const all = await listOpenModels(at, send);
    // A service that anybody can run gives its models any name.
    return config.provider === "other" || config.provider === "azure" ? all : all.filter((m) => DRAWS.test(m));
  }
  const res = await send(`${at.baseUrl}/images/models`, { method: "GET", headers: { authorization: `Bearer ${at.apiKey}` } }).catch(() => null);
  if (!res?.ok) throw res ? explain(res.status, await res.text()) : new ModelError("busy", "The picture service couldn't be reached. Try again in a few minutes.");
  return ((await res.json()) as { data?: { id: string }[] }).data?.map((m) => m.id) ?? [];
}
/** The best model we know that this key can draw with, or null. Asks for a list only, so it costs nothing. */
export async function findImageModel(config: Omit<AiConfig, "model">, send?: typeof fetch): Promise<string | null> {
  const known = config.provider === "recorded" ? [] : (AI_PROVIDERS[config.provider as AiProviderId].images?.models ?? []);
  if (!known.length) return null;
  const mine = new Set(await listImageModels(config, send).catch(() => []));
  return known.find((m) => mine.has(m)) ?? null;
}

/** One fixed picture, a warm square, so tests run without a network, a key or a bill. */
const SQUARE = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGM40eSGFTEMLQkAM5FkActLv3cAAAAASUVORK5CYII=";
const recordedImages: ImageModel = {
  draw: () => Promise.resolve({ bytes: Buffer.from(SQUARE, "base64"), mime: "image/png", made: { prompt: `${ILLUSTRATOR.id}@${ILLUSTRATOR.version}`, model: "recorded", ms: 1 } }),
};
