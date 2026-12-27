import { z } from "zod";
import { Evidence } from "@ics/schemas";
import type { Made, Model } from "./model.ts";
import { ANALYST } from "./prompts/analyst.ts";

const Point = z.object({ title: z.string(), text: z.string() });
export const Profile = z.object({
  evidence: z.array(z.object({ type: Evidence.shape.type, statement: z.string(), quote: z.string(), page: z.number().int() })),
  tagline: z.string(),
  tone: z.string(),
  legalText: z.string().nullable(),
  sellsRegulatedHealthProducts: z.boolean(),
  valueProps: z.array(z.string()),
  competitors: z.array(z.string()),
  products: z.array(
    z.object({
      name: z.string(), description: z.string(), keywords: z.array(z.string()), evidence: z.array(z.number().int()),
      angles: z.array(z.object({ label: z.string(), line: z.string(), hypothesis: z.string() })), benefits: z.array(Point), steps: z.array(Point),
    }),
  ),
});
export type Profile = z.infer<typeof Profile>;
export interface SitePage {
  url: string;
  title: string;
  description: string;
  text: string;
}

// About 75,000 tokens. The home page and the best product pages come first, so the tail matters least.
const MOST_TEXT = 300_000;
const MOST_FOR_ONE = 20_000;

/** Turns the pages into a profile. `read` says how many pages fitted, so nothing is cut silently. */
export async function analyseSite(model: Model, brand: { name: string; website: string }, pages: SitePage[]): Promise<{ profile: Profile; read: number; made: Made }> {
  let room = MOST_TEXT;
  const sent = [];
  for (const [i, p] of pages.entries()) {
    const text = p.text.slice(0, Math.min(MOST_FOR_ONE, room));
    if (!text) break;
    room -= text.length;
    sent.push({ page: i + 1, title: p.title, description: p.description, address: p.url, text });
  }
  const { output, made } = await model.ask({ prompt: ANALYST, shared: brand, input: { pages: sent }, schema: Profile, effort: "medium" });
  return { profile: output, read: sent.length, made };
}
