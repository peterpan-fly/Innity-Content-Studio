import { plain, type Crawl } from "@ics/crawler";
import type { Assignment, BrandData, Brief, Draft, MadeBy, PageDraft, PictureAsk, Profile } from "@ics/ai";
import {
  CHANNEL_NAME, baseChanged, blankState, brandChanged, buildVariant, editContent, findClaims, mergeBlocks, pictureShape, productOf, slugFor, slugify, slotsFor, wordCount,
  type Block, type BlockData, type Campaign, type Context, type Product, type Records, type State,
} from "@ics/prototype";
import { contentHash, themeFrom, type Channel, type VariantContent } from "@ics/schemas";

type Unit = Records["unit"];
type Variant = Records["variant"];
const same = (a: unknown, b: unknown) => contentHash(a) === contentHash(b);

// ---- From a website to the brand brain

const normal = (s: string) => plain(s).toLowerCase();
/** True when every number and strong claim in the text has a source in the evidence library (INV-3). */
export const isProven = (state: State, text: string) =>
  findClaims(state, { type: "ad", format: "image", fields: { text }, destination: "/" }).every((c) => c.evidenceId);
/** A statement may only say what its quotation says: the same claims and the same numbers. */
function saysNoMore(state: State, statement: string, quote: string) {
  const only = { ...state, evidence: { q: { id: "q", statement: quote, quote } } } as unknown as State;
  const digits = quote.replace(/,/g, "");
  return isProven(only, statement) && (statement.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? []).every((n) => digits.includes(n));
}

/**
 * Puts what was read into the brand brain. A model wrote the profile, so nothing in it is trusted:
 * a fact stays only if its page really says it, and copy stays only if the facts prove it (BRAND-02).
 */
export function applyProfile(state: State, ctx: Context, site: Crawl, profile: Profile): NonNullable<Records["crawl"]["found"]> {
  const brand = state.brand.brand!;
  const at = ctx.now.toISOString();
  const open = (field: string) => !brand.locked.includes(field);
  const pages = site.pages.map((p) => ({ url: p.url, text: normal([p.title, p.description, p.text].join(" ")) }));

  // Facts already on file that a page still says are fresh again. The rest keep their old date (BRAND-05).
  for (const e of Object.values(state.evidence)) if (e.sourceUrl && pages.some((p) => p.text.includes(normal(e.quote)))) e.capturedAt = at;

  const ids: (string | null)[] = profile.evidence.map((e) => {
    const quote = plain(e.quote);
    const found = quote.length >= 4 && quote.length <= 500 && (pages[e.page - 1]?.text.includes(normal(quote)) ? pages[e.page - 1] : pages.find((p) => p.text.includes(normal(quote))));
    if (!found || !e.statement.trim() || !saysNoMore(state, e.statement, quote)) return null;
    const known = Object.values(state.evidence).find((x) => normal(x.quote) === normal(quote));
    if (known) return known.id;
    const id = ctx.newId("e");
    state.evidence[id] = { id, workspaceId: ctx.workspaceId, type: e.type, statement: e.statement.trim().slice(0, 300), quote, sourceUrl: found.url, capturedAt: at };
    return id;
  });

  const proven = (text: string) => Boolean(text.trim()) && isProven(state, text);
  const points = (items: { title: string; text: string }[]) => items.filter((i) => proven(`${i.title} ${i.text}`)).slice(0, 6);
  if (open("tagline") && proven(profile.tagline)) brand.tagline = profile.tagline.trim().slice(0, 600);
  if (open("tone") && profile.tone.trim()) brand.tone = profile.tone.trim().slice(0, 600);
  // Legal text is copied from the site or not at all.
  const legal = profile.legalText && plain(profile.legalText);
  const legalFound = Boolean(legal && legal.length <= 600 && pages.some((p) => p.text.includes(normal(legal))));
  if (open("disclaimer") && legalFound) brand.disclaimer = legal!;
  const props = profile.valueProps.map((v) => v.trim().slice(0, 200)).filter(proven);
  if (open("valueProps") && props.length) brand.valueProps = props.slice(0, 12);
  if (open("competitors")) brand.competitors = [...new Set([...brand.competitors, ...profile.competitors.map((c) => c.trim().slice(0, 200)).filter((c) => c && pages.some((p) => p.text.includes(normal(c))))])].slice(0, 40);
  // Asks a person rather than deciding. An answer already given is never asked again.
  if (profile.sellsRegulatedHealthProducts && !brand.adApproval.required && !brand.adApproval.decided) brand.adApproval.asked = true;

  const products = profile.products.slice(0, 8).filter((p) => p.name.trim()).map((p, i, all): Product => {
    const name = p.name.trim().slice(0, 80);
    const old = brand.products.find((o) => o.name.toLowerCase() === name.toLowerCase());
    const id = slugify(name) || `product-${i + 1}`;
    const description = proven(p.description) ? p.description.trim() : `${name} from ${brand.name}.`;
    const angles = p.angles.filter((a) => proven(`${a.label} ${a.line}`));
    return {
      ...(old?.kind && { kind: old.kind }),
      id: old?.id ?? (all.slice(0, i).some((q) => slugify(q.name) === id) ? `${id}-${i + 1}` : id), name, description,
      keywords: [...new Set([name.toLowerCase(), ...p.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean)])].slice(0, 20),
      evidenceIds: [...new Set(p.evidence.flatMap((n) => ids[n] ?? []))],
      angles: angles.length ? angles : [{ label: name, line: description, hypothesis: "A plain description helps people who don't know the product yet." }],
      benefits: points(p.benefits), steps: points(p.steps),
      // Only the demo writers use these. Real writers write in each language themselves.
      xhs: { title: name, body: description }, ms: { headline: name, subhead: description },
    };
  });
  if (open("products") && products.length) brand.products = products;

  if (open("look")) {
    const theme = themeFrom(site.look);
    if (theme) Object.assign(brand.theme, theme);
    if (site.look.headingFont) brand.headingFont = site.look.headingFont;
    if (site.look.logoUrl?.startsWith("https://")) brand.logoUrl = site.look.logoUrl;
  }
  fillBasePage(state, ctx, legalFound);
  brand.crawledAt = at;
  brandChanged(state, ctx, `Read ${site.pages.length} ${site.pages.length === 1 ? "page" : "pages"} of the website`);
  const kept = new Set(ids.filter(Boolean)).size;
  return { facts: kept, dropped: ids.filter((i) => !i).length, products: products.length, disallowed: site.disallowed, unread: 0 };
}

/** Gives a new client a real first page. A page somebody has already worked on is left alone. */
function fillBasePage(state: State, ctx: Context, legalFound: boolean) {
  const brand = state.brand.brand!;
  const base = Object.values(state.base_page)[0];
  const blank = Object.values(blankState({ id: ctx.workspaceId, name: brand.name, website: brand.website }, ctx.now).base_page)[0]!;
  if (!base || !same(base.blocks, blank.blocks)) return;
  const main = brand.products[0]!;
  const fill: Partial<Record<Block["type"], BlockData>> = {
    hero: { headline: brand.tagline, subhead: main.description },
    benefits: { items: main.benefits }, steps: { items: main.steps },
    ...(legalFound && { legal: { text: brand.disclaimer } }),
  };
  // A section with nothing true to say is left out rather than filled with placeholder words.
  base.blocks = base.blocks.map((b) => ({ ...b, data: { ...b.data, ...fill[b.type] } })).filter((b) => !b.data.items || b.type === "faq" || b.data.items.length > 0);
  baseChanged(state, ctx, base.id);
}

// ---- What the writers are told

export function brandData(state: State): BrandData {
  const b = state.brand.brand!;
  return {
    name: b.name, tagline: b.crawledAt ? b.tagline : "", tone: b.tone, valueProps: b.valueProps, bannedWords: b.bannedWords, localRules: b.localeRules,
    notes: Object.values(state.note).map((n) => n.text),
    // Before the website is read, the only product is a placeholder.
    products: b.crawledAt ? b.products.map(({ id, name, description, benefits, steps }) => ({ id, name, description, benefits, steps })) : [],
    evidence: Object.values(state.evidence).map((e) => ({ statement: e.statement, quote: e.quote, source: e.sourceUrl ?? "a file" })),
  };
}
const localeFor = (unit: Unit, channel: Channel) => (channel === "xhs" || channel === "xhs_ads" ? "zh-Hans-MY" : unit.locale);
export const assignmentFor = (campaign: Campaign, unit: Unit, channel?: Channel): Assignment => ({
  goal: campaign.goal, offer: campaign.offer, locale: channel ? localeFor(unit, channel) : unit.locale, productId: unit.productId,
  signal: { kind: unit.kind, name: unit.name, text: unit.rawText, audience: unit.audience },
});
/** The brief already on file, if it was written for this offer and this brand version. */
export function savedBrief(state: State, campaign: Campaign, unit: Unit): Brief | null {
  const b = unit.brief;
  if (!b?.angles || b.from?.offer !== campaign.offer || b.from.brandVersion !== state.brand.brand!.version) return null;
  return { productId: unit.productId, headline: b.headline, subhead: b.subhead, hook: b.hook, answer: b.answer ?? null, angles: b.angles };
}
export function saveBrief(state: State, campaign: Campaign, unit: Unit, brief: Brief) {
  const { productId, answer, ...rest } = brief;
  if (state.brand.brand!.products.some((p) => p.id === productId)) unit.productId = productId;
  unit.brief = { ...rest, ...(answer && { answer }), from: { brandVersion: state.brand.brand!.version, offer: campaign.offer } };
}
export function briefFaults(state: State, unit: Unit, b: Brief): string[] {
  const text = [b.headline, b.subhead, b.hook, b.answer ?? "", ...b.angles.flatMap((a) => [a.label, a.line])].join("\n");
  const banned = state.brand.brand!.bannedWords.filter((w) => text.toLowerCase().includes(w.toLowerCase()));
  return [
    ...findClaims(state, { type: "ad", format: "image", fields: { text }, destination: "/" }).filter((c) => !c.evidenceId).map((c) => `“${c.text}” has no source in the evidence library.`),
    ...banned.map((w) => `“${w}” is on the brand's banned list.`),
    ...(b.angles.length < 3 ? ["Three angles are needed."] : []),
    ...(unit.kind === "prompt" ? answerFaults(b.answer ?? "") : []),
  ];
}
/** An answer page opens with 40 to 80 words (AEO-04). Chinese and similar scripts have no spaces to count. */
const answerFaults = (text: string) => {
  if (/\p{Script=Han}/u.test(text)) return [];
  const n = wordCount(text);
  return n < 40 || n > 80 ? [`The answer is ${n} words. It needs 40 to 80.`] : [];
};
/** Prompts that share this page's question become questions on it. */
export const questionsFor = (state: State, unit: Unit) =>
  Object.values(state.unit).filter((u) => u.status === "active" && u.promptOutcome?.type === "section" && u.promptOutcome.targetPageId === unit.id).map((u) => u.name);

// ---- From what a writer returned to checked content

const PAGE_PARTS: [Block["type"], (d: PageDraft) => BlockData][] = [
  ["hero", (d) => ({ headline: d.headline, subhead: d.subhead, cta: d.button })],
  ["benefits", (d) => ({ title: d.benefitsTitle, items: d.benefits })],
  ["steps", (d) => ({ title: d.stepsTitle, items: d.steps })],
  ["faq", (d) => ({ title: d.questionsTitle, items: d.questions })],
  ["cta", (d) => ({ headline: d.closing, cta: d.button })],
];
function pageBlocks(state: State, basePageId: string, draft: PageDraft) {
  const blocks: Record<string, Record<string, unknown>> = {};
  for (const [type, data] of PAGE_PARTS) {
    const b = state.base_page[basePageId]!.blocks.find((x) => x.type === type);
    if (b && !b.locked) blocks[b.id] = data(draft) as Record<string, unknown>;
  }
  return blocks;
}
/** The page as the visitor sees it now, in the shape writers use. */
export function pageDraftOf(state: State, content: Extract<VariantContent, { type: "page" }>): PageDraft {
  const now = mergeBlocks(state.base_page[content.basePageId]!, content.blocks);
  const at = (type: Block["type"]): BlockData => now.find((b) => b.type === type)?.data ?? {};
  const [hero, benefits, steps, faq, cta] = PAGE_PARTS.map(([type]) => at(type)) as [BlockData, BlockData, BlockData, BlockData, BlockData];
  return {
    headline: hero.headline ?? "", subhead: hero.subhead ?? "", button: hero.cta ?? "", benefitsTitle: benefits.title ?? "", benefits: benefits.items ?? [],
    stepsTitle: steps.title ?? "", steps: steps.items ?? [], questionsTitle: faq.title ?? "", questions: faq.items ?? [], closing: cta.headline ?? "",
  };
}
const AD_FORMAT: Partial<Record<Channel, "search" | "image" | "chat">> = { google_ads: "search", chatgpt_ads: "chat" };
const POST_FORMAT: Partial<Record<Channel, "carousel" | "thread" | "note">> = { instagram: "carousel", x: "thread", xhs: "note" };

/** Adds the parts code decides: the address, indexing, format and disclosure. */
export function contentFrom(state: State, campaign: Campaign, unit: Unit, channel: Channel, draft: Draft): VariantContent {
  const slug = slugFor(unit, productOf(state, unit));
  const disclosure = { ai: true, commercial: true };
  if (channel === "landing_page") {
    const answer = unit.kind === "prompt";
    return {
      type: "page", basePageId: campaign.basePageId, slug, blocks: pageBlocks(state, campaign.basePageId, draft as PageDraft),
      purpose: answer ? "answer" : unit.kind === "account" ? "account" : unit.kind === "brief_angle" ? "general" : "ad",
      indexing: answer && unit.promptOutcome?.type === "own_page" && unit.gate?.indexingAllowed ? "index" : "noindex",
    };
  }
  if (channel === "tiktok" || channel === "tiktok_ads") return { type: "video_script", ...(draft as { hook: string; caption: string; scenes: { seconds: number; shot: string; onScreen: string; spoken: string }[] }), disclosure };
  if (channel.endsWith("_ads")) return { type: "ad", format: AD_FORMAT[channel] ?? "image", fields: draft as Record<string, string | string[]>, destination: `/${slug}` };
  return { type: "post", format: POST_FORMAT[channel] ?? "image", ...(draft as { caption: string; hashtags: string[] }), disclosure };
}

/** Everything the code can tell is wrong with a draft, in words the writer can act on. */
export function draftFaults(state: State, ctx: Context, campaign: Campaign, unit: Unit, channel: Channel, draft: Draft): string[] {
  const v = buildVariant(state, ctx, campaign, unit, channel, { content: contentFrom(state, campaign, unit, channel, draft) });
  return [...v.issues.map((i) => i.message), ...shapeFaults(channel, unit, draft, questionsFor(state, unit))];
}
function shapeFaults(channel: Channel, unit: Unit, draft: Draft, questions: string[]): string[] {
  const out: string[] = [];
  if (channel === "google_ads") {
    const { headlines, descriptions } = draft as { headlines: string[]; descriptions: string[] };
    if (headlines.length < 3 || headlines.length > 15) out.push("Google Ads needs 3 to 15 headlines.");
    if (descriptions.length < 2 || descriptions.length > 4) out.push("Google Ads needs 2 to 4 descriptions.");
  }
  if ("scenes" in draft && (draft.scenes as { seconds: number }[]).some((s) => s.seconds <= 0 || s.seconds > 60)) out.push("Each scene needs a length between 1 and 60 seconds.");
  if (channel === "landing_page") {
    const d = draft as PageDraft;
    if (!d.headline.trim() || !d.button.trim() || !d.closing.trim()) out.push("The page needs a headline, a button and a closing line.");
    if ([...d.headline].length > 80) out.push("The headline is longer than 80 characters.");
    if (d.benefits.length < 2) out.push("The page needs at least two benefits.");
    if (unit.kind === "prompt") out.push(...answerFaults(d.subhead));
    if (d.questions.length < questions.length) out.push("Every question in “questions” needs an answer.");
  }
  return out;
}

/** Saves what a writer made as variants that wait for review. */
export function addWritten(state: State, ctx: Context, campaign: Campaign, unit: Unit, channel: Channel, written: { draft: Draft; hypothesis?: string }[], made: MadeBy): Variant[] {
  if (written.length < slotsFor(channel)) throw new Error("The AI wrote fewer versions than were asked for. Try again.");
  return written.map((w) => {
    const v = buildVariant(state, ctx, campaign, unit, channel, { content: contentFrom(state, campaign, unit, channel, w.draft), hypothesis: channel === "landing_page" ? undefined : w.hypothesis });
    v.madeBy = made;
    state.variant[v.id] = v;
    return v;
  });
}

/** Applies a change asked for in chat. Only the parts that differ are touched. */
export function applyChat(state: State, ctx: Context, v: Variant, draft: Draft, made: MadeBy) {
  editContent(state, ctx, v, (c) => {
    if (c.type === "page") {
      const [before, after] = [pageBlocks(state, c.basePageId, pageDraftOf(state, c)), pageBlocks(state, c.basePageId, draft as PageDraft)];
      for (const [id, data] of Object.entries(after)) if (!same(before[id], data)) c.blocks[id] = { ...c.blocks[id], ...data };
      return c;
    }
    return c.type === "ad" ? { ...c, fields: { ...c.fields, ...(draft as typeof c.fields) } } : ({ ...c, ...draft } as VariantContent);
  });
  v.madeBy = made;
}
export const chatLabel = (state: State, v: Variant) => `${CHANNEL_NAME[v.channel]} for ${state.unit[v.signalUnitId]?.name ?? "a removed signal"}, by chat`;

/** What a picture is asked to show. Null when its output is gone. */
export function pictureAsk(state: State, variantId: string): PictureAsk | null {
  const v = state.variant[variantId];
  const unit = v && state.unit[v.signalUnitId];
  const shape = v && pictureShape(v.channel);
  if (!v || !unit || !shape || v.status === "archived") return null;
  const brand = state.brand.brand!;
  const product = productOf(state, unit);
  const c = v.content;
  const words = c.type === "page" ? [pageDraftOf(state, c).headline, pageDraftOf(state, c).subhead]
    : c.type === "ad" ? Object.values(c.fields).flat() : c.type === "post" ? [c.title ?? "", c.caption] : [];
  const layout = "design" in c ? (c.design?.layout ?? "top") : null;
  return {
    shape,
    about: {
      brand: brand.name, product: product.name, description: product.description, colours: [brand.theme.main, brand.theme.accent],
      idea: [v.hypothesis, unit.brief?.hook, ...words].filter(Boolean).join("\n").slice(0, 1200),
      space: layout ? `Words cover the ${layout} third.` : "Words sit beside the picture, so nothing needs to stay empty.",
    },
  };
}
