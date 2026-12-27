import { AppError, type Channel, type VariantContent } from "@ics/schemas";
import { CHANNEL_NAME, creditCost } from "./checks.ts";
import { editContent, slotsFor } from "./engine.ts";
import { workflowOf } from "./work.ts";
import type { Context, Effects, Picture, Records, State } from "./types.ts";

type V = Records["variant"];

/** Credits for one picture. A simple stand-in until real costs are known. */
export const PICTURE_CREDITS = 2;
export type PictureShape = "square" | "portrait" | "wide";
/** The shape each channel shows its picture in, or null where it has none. */
export const pictureShape = (c: Channel): PictureShape | null =>
  ["google_ads", "chatgpt_ads", "x", "tiktok", "tiktok_ads"].includes(c) ? null : c === "xhs" || c === "xhs_ads" ? "portrait" : c === "x_ads" ? "wide" : "square";

const heroOf = (state: State, basePageId: string) => state.base_page[basePageId]?.blocks.find((b) => b.type === "hero" && !b.locked);
/** False where the platform shows none, and on a page whose opening section is locked. */
export const takesPicture = (state: State, v: V) => pictureShape(v.channel) !== null && (v.content.type !== "page" || Boolean(heroOf(state, v.content.basePageId)));
export function imageOf(state: State, v: V) {
  const c = v.content;
  if (c.type === "page") return (c.blocks[heroOf(state, c.basePageId)?.id ?? ""] as { image?: { id: string; alt: string } } | undefined)?.image;
  return "design" in c ? c.design?.image : undefined;
}
/** A picture still in the queue after an hour has died, so it no longer blocks a new one. */
export const drawing = (p: Picture, now: Date) => p.status === "queued" && now.getTime() - new Date(p.startedAt).getTime() < 60 * 60_000;
export const drawingNow = (state: State, now: Date) => Object.values(state.picture).some((p) => drawing(p, now));
export const pictureFor = (state: State, variantId: string) => Object.values(state.picture).filter((p) => p.variantId === variantId).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
/** Outputs still in review that could have a picture and have none, and none on its way. A new picture would undo an approval. */
export const withoutPicture = (state: State, now: Date) =>
  Object.values(state.variant).filter((v) => v.status === "needs_review" && takesPicture(state, v) && !imageOf(state, v) && !Object.values(state.picture).some((p) => p.variantId === v.id && drawing(p, now)));

/** What a set of outputs costs, with the pictures that will be made for them. */
export const outputCost = (channels: Channel[], pictures: boolean) =>
  channels.reduce((n, c) => n + (creditCost(c) + (pictures && pictureShape(c) ? PICTURE_CREDITS : 0)) * slotsFor(c), 0);
/** Whether new outputs get pictures by themselves. */
export const drawsByItself = (state: State, canDraw: boolean | undefined) => Boolean(canDraw) && workflowOf(state).pictures !== false;

/** Demo pictures carry their own mark, because they are drawn on the screen and have no stored file. */
function queue(state: State, ctx: Pick<Context, "now" | "newId" | "live">, variants: V[], auto: boolean): string[] {
  return variants.map((v) => {
    const id = ctx.newId(ctx.live ? "g" : "gdemo-");
    state.picture[id] = { id, variantId: v.id, status: "queued", auto, startedAt: ctx.now.toISOString() };
    return id;
  });
}
/** Starts the pictures of a run that has just finished writing. */
export function queueRunPictures(state: State, ctx: Pick<Context, "now" | "newId" | "canDraw" | "live">, run: Records["run"]): string[] {
  if (!drawsByItself(state, ctx.canDraw)) return [];
  const made = new Set(run.items.filter((i) => i.status === "done").map((i) => `${i.unitId} ${i.channel}`));
  return queue(state, ctx, withoutPicture(state, ctx.now).filter((v) => v.updatedAt >= run.startedAt && made.has(`${v.signalUnitId} ${v.channel}`)), true);
}
export const NO_PICTURES = "No picture service is set up yet. An Innity platform admin needs to add one under Manage, Settings.";
/** Somebody asked for pictures, new ones or in place of what is there. */
export function askForPictures(state: State, ctx: Context, variantIds: string[]): string[] {
  if (!ctx.canDraw) throw new AppError("conflict", NO_PICTURES);
  const variants = [...new Set(variantIds)].map((id) => {
    const v = state.variant[id];
    if (!v) throw new AppError("not_found", "That variant no longer exists.");
    if (v.status === "archived" || !takesPicture(state, v)) throw new AppError("invalid", `${CHANNEL_NAME[v.channel]} has no place for a picture here.`);
    return v;
  }).filter((v) => !Object.values(state.picture).some((p) => p.variantId === v.id && drawing(p, ctx.now)));
  if (!variants.length) throw new AppError("conflict", "That picture is already being made.");
  const cost = variants.length * PICTURE_CREDITS;
  if (cost > ctx.creditsLeft) throw new AppError("limit", `This needs ${cost} credits and ${Math.max(0, ctx.creditsLeft)} are left this month.`);
  return queue(state, ctx, variants, false);
}

const withImage = (state: State, c: VariantContent, image: { id: string; alt: string } | undefined): VariantContent => {
  if (c.type === "page") {
    const hero = heroOf(state, c.basePageId);
    if (!hero) return c;
    const { image: _, ...rest } = (c.blocks[hero.id] ?? {}) as Record<string, unknown>;
    return { ...c, blocks: { ...c.blocks, [hero.id]: image ? { ...rest, image } : rest } };
  }
  if (c.type === "video_script") return c;
  const { image: _, ...design } = c.design ?? {};
  const next = { ...c, design: image ? { ...design, image, picture: true } : design };
  // A made picture has to be declared on most platforms. A person can still change this.
  return next.type === "post" && image ? { ...next, disclosure: { ...next.disclosure, ai: next.disclosure.ai ?? true } } : next;
};
export const removePicture = (state: State, ctx: Context, v: V) => editContent(state, ctx, v, (c) => withImage(state, c, undefined));

export const describePicture = (state: State, ctx: Context, v: V, alt: string) => {
  const image = imageOf(state, v);
  if (!image) throw new AppError("conflict", "This has no picture to describe.");
  editContent(state, ctx, v, (c) => withImage(state, c, { ...image, alt }));
};

/**
 * Puts a finished picture on its output, which then waits for review like after any other edit. The
 * writer's own record stays, because the words are still the writer's.
 */
export function finishPicture(state: State, ctx: Context, id: string, result: { made: Picture["made"] } | { error: string }, effects: Pick<Effects, "audit" | "usage">) {
  const p = state.picture[id];
  if (!p || p.status !== "queued") return;
  p.finishedAt = ctx.now.toISOString();
  if ("error" in result) return void Object.assign(p, { status: "failed", error: result.error });
  effects.usage.push({ kind: "picture", quantity: 1, credits: PICTURE_CREDITS, key: id });
  p.made = result.made;
  const v = state.variant[p.variantId];
  const drop = !v || v.status === "archived" || !takesPicture(state, v) ? "The output was removed before its picture was ready."
    : p.auto && v.status !== "needs_review" ? "It was decided on before its picture was ready, so it was left as it was. Ask for a picture to add one." : null;
  if (drop) return void Object.assign(p, { status: "failed", error: drop });
  p.status = "done";
  const madeBy = v!.madeBy;
  editContent(state, ctx, v!, (c) => withImage(state, c, { id, alt: `Illustration for ${state.brand.brand!.name}` }));
  v!.madeBy = madeBy;
  effects.audit.push({ action: "picture.added", detail: `${CHANNEL_NAME[v!.channel]} for ${state.unit[v!.signalUnitId]?.name ?? "a removed signal"}, version ${v!.version}` });
}
