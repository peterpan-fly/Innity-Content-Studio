import type { Channel, Issue, Variant, VariantContent } from "@ics/schemas";
import { checkField, textLength } from "@ics/platform-specs";
import type { BasePage, Block, BlockData, Records, State } from "./types.ts";

type AnyVariant = Records["variant"];

/** A page as a visitor sees it: the base layout with this variant's words (PAGE-03, INV-5). */
export function mergeBlocks(base: BasePage, overrides: Record<string, Record<string, unknown>>): Block[] {
  return base.blocks.map((b) =>
    b.locked || !overrides[b.id] ? b : { ...b, data: { ...b.data, ...(overrides[b.id] as BlockData) } },
  );
}

/** Words on a picture are advertising too, so the same checks read them. */
const onPicture = (d?: { text?: string; image?: { alt: string } }) => [d?.text, d?.image?.alt].flatMap((value) => (value ? [{ field: "pictureText", value }] : []));
/** A page with the words it takes from the original filled in, so the checks read what a visitor reads. */
export function asSeen(state: State, content: VariantContent): VariantContent {
  const base = content.type === "page" ? state.base_page[content.basePageId] : undefined;
  return content.type === "page" && base ? { ...content, blocks: Object.fromEntries(mergeBlocks(base, content.blocks).map((b) => [b.id, b.data as Record<string, unknown>])) } : content;
}

/** Every piece of text in a variant, with the platform field it belongs to. */
export function textFields(content: VariantContent): { field: string; value: string | string[] }[] {
  switch (content.type) {
    case "ad":
      return [...Object.entries(content.fields).map(([field, value]) => ({ field, value })), ...onPicture(content.design)];
    case "post":
      return [
        ...(content.title ? [{ field: "title", value: content.title }] : []),
        { field: "caption", value: [content.caption, content.hashtags.join(" ")].filter(Boolean).join("\n") },
        ...(content.slides ? [{ field: "slides", value: content.slides }] : []),
        ...onPicture(content.design),
      ];
    case "video_script":
      return [
        { field: "hook", value: content.hook },
        { field: "caption", value: content.caption },
        { field: "scenes", value: content.scenes.flatMap((s) => [s.onScreen, s.spoken]) },
      ];
    case "page":
      return Object.entries(content.blocks).flatMap(([id, data]) => {
        const d = data as BlockData;
        const texts = [d.headline, d.subhead, d.title, d.text, d.cta, d.image?.alt, ...(d.items ?? []).flatMap((i) => [i.title, i.text])];
        return [{ field: id, value: texts.filter((t): t is string => Boolean(t)) }];
      });
  }
}
export const allText = (content: VariantContent) => textFields(content).flatMap((f) => f.value).join("\n");

const CLAIM_PATTERNS = [
  /RM\s?\d[\d.,]*/gi,
  /\d[\d.,]*\s?(?:%|mg|mcg|iu|ml|tablets?|weeks?|days?|hours?|years?|x\b|times|clients|customers|people)/gi,
  /\b(?:no\.?\s?1|number one|#1|best[- ]selling|award[- ]winning|clinically proven|doctor recommended)\b/gi,
];
const normal = (s: string) => s.toLowerCase().replace(/[\s,]/g, "");

/** Finds numbers, prices and superlatives, and links each to evidence or to nothing (INV-3). */
export function findClaims(state: State, content: VariantContent): Variant["claims"] {
  const evidence = Object.values(state.evidence).map((e) => ({ id: e.id, text: normal(`${e.statement} ${e.quote}`) }));
  const found = new Map<string, string | null>();
  for (const pattern of CLAIM_PATTERNS)
    for (const match of allText(content).match(pattern) ?? []) {
      const text = match.trim().replace(/[.,]$/, "");
      if (!found.has(text.toLowerCase()))
        found.set(text.toLowerCase(), evidence.find((e) => e.text.includes(normal(text)))?.id ?? null);
    }
  return [...found].map(([text, evidenceId]) => ({ text, evidenceId }));
}

export const isExpired = (state: State, evidenceId: string, now: Date) => {
  const e = state.evidence[evidenceId];
  if (!e) return true;
  const maxAge = state.settings.settings!.evidenceMaxAgeDays * 86_400_000;
  return e.expiresAt ? new Date(e.expiresAt) < now : now.getTime() - new Date(e.capturedAt).getTime() > maxAge;
};

/** All the checks that run in code, never in a model (AGENT-03). */
export function findIssues(state: State, variant: AnyVariant, now: Date): Issue[] {
  const issues: Issue[] = [];
  const brand = state.brand.brand!;
  const text = allText(asSeen(state, variant.content));
  for (const { field, value } of textFields(variant.content))
    for (const p of checkField(variant.channel, field, value))
      issues.push({
        code: "limit",
        severity: "block",
        message: p.length > p.max ? `${p.label} is ${p.length} characters. The limit is ${p.max}.` : `${p.label} needs at least ${p.min} characters.`,
      });
  for (const word of brand.bannedWords)
    if (new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu").test(text))
      issues.push({ code: "banned_word", severity: "block", message: `“${word}” is on the brand's banned list.` });
  for (const claim of variant.claims) {
    if (!claim.evidenceId)
      issues.push({ code: "unsupported_claim", severity: "block", message: `“${claim.text}” has no source in the evidence library.` });
    else if (isExpired(state, claim.evidenceId, now))
      issues.push({ code: "old_evidence", severity: "warn", message: `The source for “${claim.text}” needs a fresh check.` });
  }
  if ("disclosure" in variant.content && (variant.content.disclosure.ai === null || variant.content.disclosure.commercial === null))
    issues.push({ code: "disclosure", severity: "block", message: "Choose the AI and commercial disclosure before this goes out." });
  if (variant.channel === "xhs" && /https?:\/\/|www\./i.test(text))
    issues.push({ code: "xhs_link", severity: "warn", message: "XHS notes work better without a web link. Use a search phrase instead." });
  // One pack, one price (INV-6).
  const prices = (t: string) => new Set((t.match(/RM\s?\d[\d.,]*/gi) ?? []).map(normal));
  const mine = prices(text);
  if (mine.size)
    for (const other of Object.values(state.variant)) {
      if (other.packId !== variant.packId || other.id === variant.id || other.status === "archived") continue;
      const theirs = prices(allText(other.content));
      if (theirs.size && ![...mine].some((p) => theirs.has(p))) {
        issues.push({ code: "promise", severity: "block", message: "This shows a different price from the rest of the pack." });
        break;
      }
    }
  return issues;
}
export const isBlocked = (v: { issues: Issue[] }) => v.issues.some((i) => i.severity === "block");

/** Word overlap, or character pairs for Chinese, from 0 to 1. */
export function similarity(a: string, b: string): number {
  const stop = new Set(["the", "a", "an", "is", "for", "to", "of", "in", "and", "what", "which", "how", "do", "does", "can", "i", "my", "are", "best"]);
  const parts = (s: string) => {
    const words = (s.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => !stop.has(w)).map((w) => w.replace(/s$/, ""));
    const han = (s.match(/\p{Script=Han}/gu) ?? []).join("");
    return new Set([...words, ...Array.from({ length: Math.max(0, han.length - 1) }, (_, i) => han.slice(i, i + 2))]);
  };
  const [x, y] = [parts(a), parts(b)];
  if (!x.size || !y.size) return 0;
  const shared = [...x].filter((p) => y.has(p)).length;
  return shared / (x.size + y.size - shared);
}
export const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
export { textLength };

/** Difference in conversion rate against the base page, with a 95% interval (MEAS-01). */
export function lift(base: { sessions: number; conversions: number }, variant: { sessions: number; conversions: number }, minSessions: number, minConversions: number) {
  const enough = [base, variant].every((a) => a.sessions >= minSessions && a.conversions >= minConversions);
  if (!enough) return { enough: false as const };
  const pb = base.conversions / base.sessions;
  const pv = variant.conversions / variant.sessions;
  // Log-ratio interval: stays sensible for small rates.
  const se = Math.sqrt((1 - pb) / base.conversions + (1 - pv) / variant.conversions);
  const ratio = Math.log(pv / pb);
  const pct = (x: number) => (Math.exp(x) - 1) * 100;
  return { enough: true as const, baseRate: pb * 100, variantRate: pv * 100, lift: pct(ratio), low: pct(ratio - 1.96 * se), high: pct(ratio + 1.96 * se) };
}

export const CHANNEL_NAME: Record<Channel, string> = {
  landing_page: "Landing page", google_ads: "Google Ads", meta_ads: "Meta Ads", tiktok_ads: "TikTok Ads", x_ads: "X Ads",
  chatgpt_ads: "ChatGPT Ads", xhs_ads: "XHS Ads", instagram: "Instagram", facebook: "Facebook", tiktok: "TikTok", x: "X",
  linkedin: "LinkedIn", threads: "Threads", xhs: "XHS note",
};
export const isAd = (c: Channel) => c.endsWith("_ads");
/** Credits per item. A simple stand-in until real model costs are known. */
export const creditCost = (c: Channel) => (c === "landing_page" ? 5 : c === "tiktok_ads" || c === "tiktok" ? 3 : 2);
