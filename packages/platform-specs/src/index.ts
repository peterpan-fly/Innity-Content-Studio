import chatgpt_ads from "./chatgpt_ads.json" with { type: "json" };
import facebook from "./facebook.json" with { type: "json" };
import google_ads from "./google_ads.json" with { type: "json" };
import instagram from "./instagram.json" with { type: "json" };
import linkedin from "./linkedin.json" with { type: "json" };
import meta_ads from "./meta_ads.json" with { type: "json" };
import threads from "./threads.json" with { type: "json" };
import tiktok from "./tiktok.json" with { type: "json" };
import tiktok_ads from "./tiktok_ads.json" with { type: "json" };
import x from "./x.json" with { type: "json" };
import x_ads from "./x_ads.json" with { type: "json" };
import xhs from "./xhs.json" with { type: "json" };
import xhs_ads from "./xhs_ads.json" with { type: "json" };
import { z } from "zod";

const Rule = z.object({
  label: z.string(),
  max: z.number().int().positive(),
  min: z.number().int().nonnegative().optional(),
  /** For fields that hold a list: how many entries the platform takes. */
  minCount: z.number().int().positive().optional(),
  count: z.number().int().positive().optional(),
});
export const Spec = z.object({
  platform: z.string(),
  name: z.string(),
  kind: z.enum(["ad", "post"]),
  source_url: z.url(),
  /** null until somebody checks the limit against the official page. Milestone M5 must fill every one. */
  verified_at: z.iso.date().nullable(),
  fields: z.record(z.string(), Rule),
  notes: z.string().optional(),
});
export type Spec = z.infer<typeof Spec>;

const raw = { google_ads, meta_ads, tiktok_ads, x_ads, chatgpt_ads, xhs_ads, instagram, facebook, tiktok, x, linkedin, threads, xhs };
export type SpecChannel = keyof typeof raw;
export const specs = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Spec.parse(v)])) as Record<SpecChannel, Spec>;

export interface LimitProblem {
  field: string;
  label: string;
  length: number;
  max: number;
  min: number;
}
/** Counts characters the way a person does, so an emoji is one. */
export const textLength = (text: string) => [...text].length;

/** Checks one text field against its platform limit. Never shortens anything (AD-01). */
export function checkField(channel: string, field: string, value: string | string[]): LimitProblem[] {
  const rule = (specs as Record<string, Spec | undefined>)[channel]?.fields[field];
  if (!rule) return [];
  return (Array.isArray(value) ? value : [value]).flatMap((text) => {
    const length = textLength(text);
    const min = rule.min ?? 1;
    return length > rule.max || length < min ? [{ field, label: rule.label, length, max: rule.max, min }] : [];
  });
}
