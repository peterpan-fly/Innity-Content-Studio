import { z } from "zod";
import { specs, type SpecChannel } from "@ics/platform-specs";
import type { Channel, VariantContent } from "@ics/schemas";
import type { Made, Model, Prompt } from "./model.ts";
import { EDITOR, STRATEGIST, WRITER } from "./prompts/writer.ts";

/** What the writers may know about a brand. The same for a whole run, so it is cached. */
export interface BrandData {
  name: string;
  tagline: string;
  tone: string;
  valueProps: string[];
  bannedWords: string[];
  notes: string[];
  localRules: Record<string, string>;
  products: { id: string; name: string; description: string; benefits: { title: string; text: string }[]; steps: { title: string; text: string }[] }[];
  evidence: { statement: string; quote: string; source: string }[];
}
/** What one pack is about. */
export interface Assignment {
  goal: string;
  offer: string;
  locale: string;
  signal: { kind: string; name: string; text: string; audience?: string };
  /** The product the signal seems to be about. */
  productId?: string;
}

const Angle = z.object({ label: z.string(), line: z.string(), hypothesis: z.string() });
export const Brief = z.object({ productId: z.string(), headline: z.string(), subhead: z.string(), hook: z.string(), answer: z.string().nullable(), angles: z.array(Angle) });
export type Brief = z.infer<typeof Brief>;

export async function writeBrief(model: Model, brand: BrandData, assignment: Assignment, check: (brief: Brief) => string[]): Promise<{ brief: Brief; made: Made }> {
  const { output, made } = await untilClean(model, STRATEGIST, brand, assignment, Brief, check);
  if (assignment.signal.kind !== "prompt") output.answer = null;
  return { brief: output, made };
}

const Point = z.object({ title: z.string(), text: z.string() });
export const PageDraft = z.object({
  headline: z.string(), subhead: z.string(), button: z.string(),
  benefitsTitle: z.string(), benefits: z.array(Point), stepsTitle: z.string(), steps: z.array(Point),
  questionsTitle: z.string(), questions: z.array(Point), closing: z.string(),
});
export type PageDraft = z.infer<typeof PageDraft>;
const Fields = {
  google_ads: z.object({ headlines: z.array(z.string()), descriptions: z.array(z.string()) }),
  meta_ads: z.object({ primaryText: z.string(), headline: z.string(), description: z.string() }),
  x_ads: z.object({ text: z.string(), cardTitle: z.string() }),
  chatgpt_ads: z.object({ title: z.string(), body: z.string(), contextHint: z.string() }),
  xhs_ads: z.object({ title: z.string(), body: z.string() }),
};
const Post = z.object({ caption: z.string(), hashtags: z.array(z.string()) });
const Script = z.object({ hook: z.string(), caption: z.string(), scenes: z.array(z.object({ seconds: z.number(), shot: z.string(), onScreen: z.string(), spoken: z.string() })) });
/** The writable part of each channel. Slugs, links, indexing and disclosures are set in code. */
const DRAFT = {
  landing_page: PageDraft, ...Fields, tiktok_ads: Script, tiktok: Script,
  instagram: Post.extend({ slides: z.array(z.string()) }), xhs: Post.extend({ title: z.string() }),
  facebook: Post, x: Post, linkedin: Post, threads: Post,
} satisfies Record<Channel, z.ZodType>;

const EXTRA: Partial<Record<Channel, string>> = {
  google_ads: "4 to 8 headlines that also make sense in any order, and 2 to 4 descriptions.",
  chatgpt_ads: "The context hint describes the conversations where this ad is useful.",
  tiktok_ads: "9 to 20 seconds, 3 to 5 scenes.",
  tiktok: "9 to 30 seconds, 3 to 6 scenes.",
  instagram: "A carousel of 4 to 7 slides with one short thought on each. The first slide is the hook.",
  landing_page: "3 benefits, 3 steps, 3 to 5 questions. The button is 2 to 4 words. The closing line is the offer.",
  xhs: "Written in Simplified Chinese.",
  xhs_ads: "Written in Simplified Chinese.",
};
const limitsFor = (channel: Channel) => ({
  limits: channel === "landing_page" ? { headline: "at most 80 characters" } : Object.fromEntries(Object.entries(specs[channel as SpecChannel].fields).map(([k, r]) => [k, `${r.min ? `${r.min} to ` : "at most "}${r.max} characters${r.minCount ? `, ${r.minCount} to ${r.count} entries` : ""}`])),
  // Hashtags count towards a post's limit, because they are posted as part of the caption.
  ...("hashtags" in (DRAFT[channel].shape as object) && { hashtags: "2 to 5, each starting with #. They count towards the caption limit." }),
  shape: EXTRA[channel] ?? "",
});

/** The parts of a channel's content that people and models write, and how to put them back. */
export function toDraft(content: VariantContent, page?: PageDraft): unknown {
  if (content.type === "page") return page;
  if (content.type === "ad") return content.fields;
  if (content.type === "video_script") return { hook: content.hook, caption: content.caption, scenes: content.scenes };
  return { caption: content.caption, hashtags: content.hashtags, ...(content.slides && { slides: content.slides }), ...(content.title !== undefined && { title: content.title }) };
}

export type Draft = Record<string, unknown>;
/** Lists what is wrong with a draft, in words. Runs in code, never in a model (AGENT-03). */
export type Check = (draft: Draft) => string[];
export interface Written {
  draft: Draft;
  hypothesis?: string;
}
export interface MadeBy extends Made {
  repairs: number;
}
const total = (a: Made, b: Made): Made => ({ ...b, inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens, ms: a.ms + b.ms, costUsd: a.costUsd === null || b.costUsd === null ? null : a.costUsd + b.costUsd });
const MOST_REPAIRS = 2;

/** Asks, checks, and asks again with the faults listed: at most twice, then a person decides (AGENT-04). */
async function untilClean<T>(model: Model, prompt: Prompt, brand: BrandData, input: object, schema: z.ZodType<T>, faults: (output: T) => string[]): Promise<{ output: T; made: MadeBy }> {
  let { output, made } = await model.ask({ prompt, shared: brand, input, schema, effort: "medium" });
  let problems = faults(output);
  let repairs = 0;
  while (problems.length && repairs < MOST_REPAIRS) {
    const again = await model.ask({ prompt, shared: brand, input: { ...input, previous: output, problems }, schema, effort: "medium" }).catch(() => null);
    if (!again) break; // Keep what there is. Its issues are shown to the reviewer.
    repairs++;
    made = total(made, again.made);
    const left = faults(again.output);
    if (left.length <= problems.length) {
      output = again.output;
      problems = left;
    }
  }
  return { output, made: { ...made, repairs } };
}

export interface WriteRequest extends Assignment {
  channel: Channel;
  brief: Brief;
  /** How many versions to write, each from its own angle (AD-02). */
  versions: number;
  /** Questions this page must also answer. */
  questions?: string[];
}
/** Writes every version for one channel, with up to two rounds of repair. */
export async function writeContent(model: Model, brand: BrandData, request: WriteRequest, check: Check): Promise<{ written: Written[]; made: MadeBy }> {
  const { versions, ...rest } = request;
  const schema = z.object({ versions: z.array(z.object({ hypothesis: z.string(), content: DRAFT[request.channel] as z.ZodType<Draft> })) });
  const { output, made } = await untilClean(model, WRITER, brand, { ...rest, versionsWanted: versions, ...limitsFor(request.channel) }, schema, (o) => [
    ...(o.versions.length < versions ? [`${versions} versions were asked for and ${o.versions.length} came back.`] : []),
    ...o.versions.flatMap((v, i) => check(v.content).map((p) => (versions > 1 ? `Version ${i + 1}: ${p}` : p))),
  ]);
  if (!output.versions.length) throw new Error("The AI returned nothing for this. Try again.");
  return { written: output.versions.slice(0, versions).map((v) => ({ draft: v.content, hypothesis: v.hypothesis })), made };
}

/** One change a person asked for in words (PAGE-06). */
export async function editContentByChat(model: Model, brand: BrandData, request: { channel: Channel; locale: string; offer: string; current: unknown; request: string }, check: Check): Promise<{ draft: Draft; reply: string; changed: boolean; made: MadeBy }> {
  const schema = z.object({ content: DRAFT[request.channel] as z.ZodType<Draft>, changed: z.boolean(), reply: z.string() });
  const { output, made } = await untilClean(model, EDITOR, brand, { ...request, ...limitsFor(request.channel) }, schema, (o) => (o.changed ? check(o.content) : []));
  return { draft: output.content, reply: output.reply, changed: output.changed, made };
}
