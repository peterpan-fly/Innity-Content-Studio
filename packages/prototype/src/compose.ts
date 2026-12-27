import type { Channel, VariantContent } from "@ics/schemas";
import type { Campaign, PackBrief, Product, Records, State } from "./types.ts";

type Unit = Records["unit"];

export const productOf = (state: State, unit: Unit): Product => {
  const { products } = state.brand.brand!;
  return products.find((p) => p.id === unit.productId) ?? products[0]!;
};
export function matchProduct(state: State, text: string): Product {
  const { products } = state.brand.brand!;
  const lower = text.toLowerCase();
  const score = (p: Product) => p.keywords.filter((k) => lower.includes(k)).length;
  return [...products].sort((a, b) => score(b) - score(a))[0]!;
}
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48).replace(/-$/, "");

/** Names that have no Latin letters fall back to the product. */
export const slugFor = (unit: Unit, p: Product) => slugify(unit.name) || slugify(p.name) + "-" + unit.id.slice(-4);

/** Step 4 in the pipeline: one brief that every output in the pack is written from. */
export function briefFor(state: State, unit: Unit): PackBrief {
  if (unit.brief) return unit.brief;
  const p = productOf(state, unit);
  if (unit.locale.startsWith("ms")) return { headline: p.ms.headline, subhead: p.ms.subhead, hook: p.ms.headline };
  if (unit.locale.startsWith("zh")) return { headline: unit.name, subhead: p.xhs.title, hook: unit.name };
  const topic = sentence(unit.name.replace(/[?？]$/, ""));
  return unit.kind === "prompt"
    ? {
        headline: unit.name,
        subhead: `A plain answer from ${state.brand.brand!.name}.`,
        hook: unit.name,
        answer: `${p.name} is one option to look at. ${p.description} Read the label for the serving that fits you or your family, and compare it with what you already take. If you are pregnant, take regular medicine or have a medical condition, speak to a pharmacist or doctor before you start.`,
      }
    : { headline: topic, subhead: `${p.angles[0]!.line} ${p.description}`, hook: p.angles[1]!.line };
}

/** Page furniture in the reader's language, so a Malay or Chinese page isn't left half in English. */
const FURNITURE: Record<string, { benefits: string; steps: string; faq: string; button: string }> = {
  ms: { benefits: "Kenapa pilih ini", steps: "Cara guna", faq: "Soalan lazim", button: "Cari kedai" },
  zh: { benefits: "为什么选它", steps: "怎么用", faq: "常见问题", button: "查看哪里买" },
};

/** Uses the copy written for the reader's language. Falls back to English where there is none yet. */
function inLanguage(p: Product, campaign: Campaign, locale: string) {
  if (locale.startsWith("ms") && p.ms.line) {
    const lines = [p.ms.line, p.ms.subhead, p.ms.headline];
    return {
      local: p.ms.page, campaign: { ...campaign, offer: p.ms.offer ?? campaign.offer },
      product: { ...p, description: p.ms.subhead, benefits: p.ms.page?.benefits ?? p.benefits, steps: p.ms.page?.steps ?? p.steps, angles: p.angles.map((a, i) => ({ ...a, line: lines[i % 3]! })) },
    };
  }
  if (locale.startsWith("zh")) {
    const parts = p.xhs.body.split("\n\n");
    const offer = parts.at(-1)!.replace(/。$/, "");
    const points = parts.flatMap((x) => x.split("\n")).filter((x) => x.startsWith("·")).map((x) => x.slice(1).trim());
    return {
      local: undefined, campaign: { ...campaign, offer },
      product: { ...p, description: parts[0]!, benefits: (points.length ? points : [p.xhs.title]).map((title) => ({ title, text: title })), angles: p.angles.map((a, i) => ({ ...a, line: [parts[1] ?? parts[0]!, parts[0]!, p.xhs.title][i % 3]!.split("\n")[0]! })) },
    };
  }
  return { product: p, campaign, local: undefined };
}

/**
 * Stands in for the model writers. Always returns the same content for the same unit, which is what
 * the tests and the recorded-response mode in M1 rely on. `slot` picks one of the product's angles.
 */
export function compose(state: State, source: Campaign, unit: Unit, channel: Channel, slot = 0): { content: VariantContent; hypothesis?: string } {
  const brand = state.brand.brand!;
  const { product: p, campaign, local } = inLanguage(productOf(state, unit), source, unit.locale);
  const b = briefFor(state, unit);
  const angle = p.angles[slot % p.angles.length]!;
  const slug = slugFor(unit, p);
  const url = `/${slug}`;
  const base = state.base_page[campaign.basePageId]!;
  const undecided = { ai: true, commercial: true };
  const tags = [brand.name, p.name.replace(/[^A-Za-z0-9]/g, "")];
  const ad = (format: "search" | "image" | "chat", fields: Record<string, string | string[]>) => ({
    content: { type: "ad" as const, format, fields, destination: url },
    hypothesis: angle.hypothesis,
  });
  const fit = (max: number, ...options: string[]) => options.find((o) => [...o].length <= max) ?? options.at(-1)!;

  switch (channel) {
    case "landing_page": {
      const answer = unit.kind === "prompt";
      const id = (type: string) => base.blocks.find((x) => x.type === type)?.id;
      const blocks: Record<string, Record<string, unknown>> = {};
      const put = (type: string, data: Record<string, unknown>) => {
        const key = id(type);
        if (key) blocks[key] = data;
      };
      const general = FURNITURE[unit.locale.slice(0, 2)];
      const words = general && { ...general, ...(local && { benefits: local.benefitsTitle, steps: local.stepsTitle, button: local.cta }) };
      put("hero", { headline: b.headline, subhead: answer && b.answer ? b.answer : b.subhead, ...(words && { cta: words.button }) });
      put("benefits", { items: p.benefits, ...(words && { title: words.benefits }) });
      put("steps", { items: p.steps, ...(words && { title: words.steps }) });
      // Prompts that share this question become sections of this page.
      const sections = Object.values(state.unit).filter((u) => u.status === "active" && u.promptOutcome?.type === "section" && u.promptOutcome.targetPageId === unit.id);
      const faq = base.blocks.find((x) => x.type === "faq");
      if (faq && sections.length)
        put("faq", { ...(words && { title: words.faq }), items: [...sections.map((u) => ({ title: u.name, text: `${p.description} The label gives the serving.` })), ...(faq.data.items ?? [])] });
      put("cta", { headline: campaign.offer, ...(words && { cta: words.button }) });
      return {
        content: {
          type: "page", basePageId: base.id, slug, blocks,
          purpose: answer ? "answer" : unit.kind === "account" ? "account" : unit.kind === "brief_angle" ? "general" : "ad",
          indexing: answer && unit.promptOutcome?.type === "own_page" && unit.gate?.indexingAllowed ? "index" : "noindex",
        },
      };
    }
    case "google_ads":
      return ad("search", {
        headlines: [fit(30, b.headline, p.name, brand.name), fit(30, p.name, brand.name), fit(30, campaign.offer, `Find ${brand.name}`), fit(30, `${brand.name} official`)]
          .filter((h, i, all) => all.indexOf(h) === i),
        descriptions: [fit(90, angle.line, p.description, p.name), fit(90, `${p.benefits[0]!.text}`, `${p.benefits[0]!.title}.`)],
      });
    case "meta_ads":
      return ad("image", {
        primaryText: fit(125, `${b.hook} ${angle.line}`, angle.line, b.hook),
        headline: fit(40, b.headline, p.name),
        description: fit(30, campaign.offer, brand.name),
      });
    case "x_ads":
      return ad("image", { text: fit(280, `${b.hook}\n\n${angle.line} ${campaign.offer}.`, angle.line), cardTitle: fit(70, b.headline, p.name) });
    case "chatgpt_ads":
      return ad("chat", { title: fit(50, p.name, brand.name), body: fit(100, angle.line, p.benefits[0]!.title), contextHint: `People asking: ${unit.name}` });
    case "xhs_ads":
      return ad("image", { title: p.xhs.title, body: p.xhs.body });
    case "xhs":
      return {
        content: { type: "post", format: "note", title: p.xhs.title, caption: p.xhs.body, hashtags: [`#${brand.name}`, "#马来西亚"], disclosure: { ai: true, commercial: true } },
        hypothesis: angle.hypothesis,
      };
    case "tiktok_ads":
    case "tiktok":
      return {
        content: {
          type: "video_script", hook: b.hook, caption: fit(100, `${b.headline} ${campaign.offer}.`, b.headline, p.name), disclosure: undecided,
          scenes: [
            { seconds: 3, shot: "Close-up, looking straight at the camera", onScreen: b.hook, spoken: b.hook },
            { seconds: 5, shot: `${p.name} on the table, hand reaches in`, onScreen: p.benefits[0]!.title, spoken: p.benefits[0]!.text },
            { seconds: 4, shot: p.steps[0]!.title, onScreen: p.steps[0]!.title, spoken: p.steps[0]!.text },
            { seconds: 3, shot: "Pack shot on brand colour", onScreen: campaign.offer, spoken: `${campaign.offer}.` },
          ],
        },
        hypothesis: angle.hypothesis,
      };
    case "instagram":
      return {
        content: {
          type: "post", format: "carousel", caption: `${b.hook}\n\n${angle.line}\n\n${campaign.offer}.`,
          slides: [b.headline, ...p.benefits.map((x) => x.title), campaign.offer], hashtags: tags.map((t) => `#${t}`), disclosure: undecided,
        },
        hypothesis: angle.hypothesis,
      };
    case "x":
      return { content: { type: "post", format: "thread", caption: fit(250, `${b.hook} ${angle.line}`, angle.line), hashtags: [`#${brand.name}`], disclosure: undecided }, hypothesis: angle.hypothesis };
    case "threads":
      return { content: { type: "post", format: "image", caption: `${b.hook}\n\n${unit.locale.startsWith("en") ? "What do you look for first?" : angle.line}`, hashtags: [], disclosure: undecided }, hypothesis: angle.hypothesis };
    case "linkedin":
      return {
        content: { type: "post", format: "image", caption: `${b.headline}\n\n${p.description} ${p.benefits[0]!.text}\n\nFor pharmacists and retail partners: ask your ${brand.name} representative for the shelf pack.`, hashtags: [`#${brand.name}`], disclosure: undecided },
        hypothesis: angle.hypothesis,
      };
    case "facebook":
      return { content: { type: "post", format: "image", caption: `${b.headline}\n\n${angle.line} ${p.benefits[1]!.text}\n\n${campaign.offer}.`, hashtags: [], disclosure: undecided }, hypothesis: angle.hypothesis };
  }
}
