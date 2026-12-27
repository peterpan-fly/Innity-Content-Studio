import { AppError, PRODUCT_KINDS, isAppError, VariantContent, contentHash, themeFrom, type Channel, type Permission } from "@ics/schemas";
import { checkNumber, needsNumber } from "./approval.ts";
import { CHANNEL_NAME, allText, asSeen, creditCost, findClaims, findIssues, isAd, isBlocked, mergeBlocks, similarity } from "./checks.ts";
import type { Command } from "./commands.ts";
import { compose, matchProduct } from "./compose.ts";
import { decidePrompts, importAccounts, importAds, importBrief, importPrompts } from "./import.ts";
import { askForPictures, describePicture, drawsByItself, finishPicture, outputCost, queueRunPictures, removePicture } from "./pictures.ts";
import { PRODUCT_NEEDS, isProductCommand, runProduct } from "./products.ts";
import { isChecked, runWork, startTasks, workflowOf } from "./work.ts";
import type { BlockData, Campaign, Context, Effects, Kind, Records, State } from "./types.ts";

type Unit = Records["unit"];
type V = Records["variant"];
type Status = V["status"];

export const KINDS: Kind[] = [
  "brand", "crawl", "evidence", "note", "suggestion", "campaign", "base_page", "unit", "variant", "approval", "published", "run", "picture",
  "item", "listing", "shop", "feed", "sync",
  "post_slot", "connection", "changeset", "export", "result", "visibility", "domain", "review_link", "token", "webhook", "settings", "task", "workflow", "policy",
];
export const emptyState = () => Object.fromEntries(KINDS.map((k) => [k, {}])) as unknown as State;

/** The one place a variant changes status. */
const NEXT: Record<Status, Status[]> = {
  draft: ["generating", "needs_review", "archived"],
  generating: ["needs_review", "failed"],
  needs_review: ["approved", "rejected", "archived"],
  approved: ["needs_review", "publishing", "live", "paused", "archived", "rejected"],
  publishing: ["live", "failed"],
  live: ["needs_review", "approved", "paused", "archived"],
  paused: ["needs_review", "live", "archived"],
  failed: ["needs_review", "generating", "archived"],
  rejected: ["needs_review", "archived"],
  archived: ["needs_review"],
};
export function moveTo(v: V, to: Status) {
  if (v.status === to) return;
  if (!NEXT[v.status].includes(to)) throw new AppError("conflict", `This is ${v.status.replace("_", " ")}, so it can't become ${to.replace("_", " ")}.`);
  v.status = to;
}

export const packIdOf = (unitId: string) => `pack-${unitId}`;
export const approvalOf = (state: State, v: V) =>
  Object.values(state.approval).filter((a) => a.variantId === v.id && a.contentHash === v.contentHash).sort((a, b) => b.at.localeCompare(a.at))[0];
export const isApproved = (state: State, v: V) => approvalOf(state, v)?.decision === "approved";

/** What still stops an approved item from going out. Empty means it can. */
export function publishBlockers(state: State, v: V, ctx?: Pick<Context, "now" | "needsVerifiedDomain">): string[] {
  const out: string[] = [];
  const brand = state.brand.brand!;
  if (!isApproved(state, v)) out.push("This exact version hasn't been approved.");
  if (brand.adApproval.asked) out.push(`A workspace admin needs to say whether ${brand.name} needs ${brand.adApproval.label} numbers. The question is in the brand brain.`);
  if (needsNumber(state, v)) out.push(`It needs a ${brand.adApproval.label} number.`);
  if (v.content.type === "page" && v.content.indexing === "index") {
    const unit = state.unit[v.signalUnitId];
    if (!unit?.gate?.indexingAllowed) out.push("Indexing hasn't been allowed for this prompt.");
    if (ctx?.needsVerifiedDomain && !Object.values(state.domain).some((d) => d.status === "verified")) out.push("Verify a domain before publishing an indexed page.");
    const weekAgo = (ctx?.now ?? new Date()).getTime() - 7 * 86_400_000;
    const recent = Object.values(state.published).filter((p) => p.indexing === "index" && !p.fallback && p.id !== (v.content as { slug: string }).slug && new Date(p.publishedAt).getTime() > weekAgo).length;
    const cap = state.settings.settings!.weeklyIndexCap;
    if (recent >= cap) out.push(`This week's limit of ${cap} new indexed pages is used up.`);
  }
  if (isAd(v.channel) && !livePage(state, v.packId)) out.push("Its landing page isn't live yet.");
  return out;
}
export const livePage = (state: State, packId: string) => {
  const page = Object.values(state.variant).find((v) => v.packId === packId && v.channel === "landing_page" && v.status !== "archived");
  const live = page && Object.values(state.published).find((p) => p.variantId === page.id && !p.fallback);
  return live;
};
export const pageUrl = (slug: string, page: string) => `https://${slug}.pages.innitystudio.example/${page}`;

export function planCost(state: State, campaign: Campaign, canDraw = false) {
  const items = campaign.plan.units.flatMap((id) => channelsFor(state.unit[id], campaign.channels));
  return { units: campaign.plan.units.length, outputs: items.length, credits: outputCost(items, drawsByItself(state, canDraw)) };
}
export const CRAWL_CREDITS = 4;
/** A crawl that has run for 20 minutes has died, so it no longer blocks a new one. */
export const readingNow = (state: State, now: Date) => Object.values(state.crawl).find((c) => c.status === "running" && now.getTime() - new Date(c.startedAt).getTime() < 20 * 60_000);
/** A prompt that isn't its own page gets no landing page: it is a section elsewhere, or posts and ads only. */
export const channelsFor = (unit: Unit | undefined, channels: Channel[]) =>
  unit?.promptOutcome && unit.promptOutcome.type !== "own_page" ? channels.filter((c) => c !== "landing_page") : channels;
export const slotsFor = (c: Channel) => (isAd(c) && c !== "tiktok_ads" ? 3 : 1);

export function refresh(state: State, v: V, now: Date) {
  const seen = asSeen(state, v.content);
  v.claims = findClaims(state, seen);
  v.issues = findIssues(state, v, now);
  // A page is approved as visitors see it, so words that come from the original page count too.
  const page = v.content.type === "page" ? state.base_page[v.content.basePageId] : undefined;
  const sections = page && v.content.type === "page" ? mergeBlocks(page, v.content.blocks).map(({ id, type, data }) => ({ id, type, data })) : undefined;
  v.contentHash = contentHash({ channel: v.channel, locale: v.locale, content: v.content, sections });
}
export function makeVariant(state: State, ctx: Pick<Context, "workspaceId" | "newId" | "now">, campaign: Campaign, unit: Unit, channel: Channel, slot: number): V {
  const v = buildVariant(state, ctx, campaign, unit, channel, compose(state, campaign, unit, channel, slot));
  state.variant[v.id] = v;
  return v;
}
/** A checked variant that isn't saved yet, whoever wrote it. */
export function buildVariant(state: State, ctx: Pick<Context, "workspaceId" | "newId" | "now">, campaign: Campaign, unit: Unit, channel: Channel, made: { content: VariantContent; hypothesis?: string }): V {
  const v: V = {
    id: ctx.newId("v"), workspaceId: ctx.workspaceId, signalUnitId: unit.id, packId: packIdOf(unit.id), campaignId: campaign.id, channel,
    locale: channel === "xhs" || channel === "xhs_ads" ? "zh-Hans-MY" : unit.locale, brandVersion: state.brand.brand!.version, version: 1,
    content: made.content, hypothesis: made.hypothesis, claims: [], issues: [], contentHash: "", status: "needs_review", history: [], comments: [], updatedAt: ctx.now.toISOString(),
  };
  refresh(state, v, ctx.now);
  return v;
}

const get = <T>(record: Record<string, T>, id: string, what: string): T => {
  const found = record[id];
  if (!found) throw new AppError("not_found", `That ${what} no longer exists.`);
  return found;
};

/** Parts that still make up their results must never do so for a real client. */
function notForReal(ctx: Context) {
  if (ctx.live) throw new AppError("conflict", "This part is still simulated, so it only works for the demo clients. Use files for now.");
}
export const usageFor = (r: State["run"][string], item: State["run"][string]["items"][number], quantity: number): Effects["usage"][number] => ({
  kind: item.channel === "landing_page" ? "page" : isAd(item.channel) ? "ad" : "post", quantity, credits: creditCost(item.channel) * quantity, key: `${r.id}:${item.unitId}:${item.channel}`,
});
/** Closes a run once nothing is waiting, and returns the line for the audit log. */
export function finishRun(r: State["run"][string], campaign: Campaign | undefined): Effects["audit"][number] | null {
  if (r.status === "done" || r.items.some((i) => i.status === "queued")) return null;
  r.status = "done";
  return { action: "generation.finished", detail: `${campaign?.name ?? "A removed campaign"}: ${r.items.filter((i) => i.status === "done").length} of ${r.items.length} made` };
}

function setPath(target: unknown, path: (string | number)[], value: unknown) {
  let at = target as Record<string | number, unknown>;
  for (const key of path) if (key === "__proto__" || key === "constructor" || key === "prototype") throw new AppError("invalid", "That field can't be edited.");
  for (const key of path.slice(0, -1)) {
    if (!Object.hasOwn(at, key) || typeof at[key] !== "object" || at[key] === null) throw new AppError("invalid", "That field can't be edited.");
    at = at[key] as Record<string | number, unknown>;
  }
  at[path.at(-1)!] = value;
}

/** An edit to the original page changes what every variant shows, so each of them goes back to review. */
export function baseChanged(state: State, ctx: Context, basePageId: string) {
  for (const v of Object.values(state.variant)) {
    if (v.content.type !== "page" || v.content.basePageId !== basePageId || v.status === "archived") continue;
    const before = v.contentHash;
    refresh(state, v, ctx.now);
    if (v.contentHash === before) continue;
    v.regulatoryRef = undefined;
    v.updatedAt = ctx.now.toISOString();
    if (v.status === "approved" || v.status === "live" || v.status === "paused") moveTo(v, "needs_review");
  }
}

export function editContent(state: State, ctx: Context, v: V, change: (c: VariantContent) => VariantContent) {
  const next = change(structuredClone(v.content));
  if (contentHash(next) === contentHash(v.content)) return;
  if (!VariantContent.safeParse(next).success) throw new AppError("invalid", "That value doesn't fit this field.");
  v.history.push({ version: v.version, at: v.updatedAt, by: ctx.actor.name, content: v.content });
  v.content = next;
  v.version++;
  v.updatedAt = ctx.now.toISOString();
  v.regulatoryRef = undefined;
  v.madeBy = undefined;
  refresh(state, v, ctx.now);
  moveTo(v, "needs_review");
}

export function brandChanged(state: State, ctx: Context, change: string) {
  const brand = state.brand.brand!;
  brand.version++;
  brand.history.unshift({ version: brand.version, at: ctx.now.toISOString(), by: ctx.actor.name, change });
  for (const v of Object.values(state.variant)) if (v.status === "needs_review") refresh(state, v, ctx.now);
}

const NEEDS: Partial<Record<Command["type"], Permission>> = {
  "variant.approve": "approve", "variant.reject": "approve", "prompt.allow_indexing": "approve",
  "variant.comment": "view", "page.publish": "publish", "page.unpublish": "publish", "page.rollback": "publish",
  "push.apply": "publish", "post.schedule": "publish", "post.mark": "publish", "domain.add": "admin", "domain.verify": "admin",
  "connection.set": "admin", "settings.update": "admin", "brand.regulated": "admin", "brand.product_kind": "admin", "token.create": "admin", "token.revoke": "admin", "webhook.add": "admin",
  ...PRODUCT_NEEDS,
  "workflow.update": "admin",
};
export const permissionFor = (type: Command["type"]): Permission => NEEDS[type] ?? "edit";

/**
 * Applies one command. Pure apart from `ctx`: the server runs it on rows from Postgres and the
 * clickable prototype runs it in the browser, so both follow the same rules.
 */
export function run(before: State, cmd: Command, ctx: Context): { state: State; effects: Effects; result?: unknown } {
  // Background steps run as the system, never as a person.
  if ((cmd.type === "run.advance" || cmd.type === "plan.resume" || cmd.type === "picture.advance") && ctx.actor.id !== null) throw new AppError("forbidden", "Only the background worker does this.");
  const need = permissionFor(cmd.type);
  if (!ctx.actor.permissions.includes(need))
    throw new AppError("forbidden", need === "approve" ? "Your role can't approve content here." : need === "admin" ? "Only a workspace admin can do this." : "Your role can't do this here.");
  if (ctx.suspended && cmd.type !== "variant.comment") throw new AppError("forbidden", "This workspace is suspended. Live pages keep serving, and nothing new can be made.");
  const state = structuredClone(before);
  const effects: Effects = { audit: [], usage: [], runs: [], pictures: [], crawls: [], syncs: [] };
  const log = (action: string, detail: string) => effects.audit.push({ action, detail });
  const at = ctx.now.toISOString();
  const nameOf = (v: V) => `${CHANNEL_NAME[v.channel]} for ${state.unit[v.signalUnitId]?.name ?? "a removed signal"}`;
  let result: unknown;
  if (isProductCommand(cmd)) return { state, effects, result: runProduct(state, cmd, ctx, effects) };

  switch (cmd.type) {
    // ---- Brand brain
    case "brand.update": {
      const brand = state.brand.brand!;
      if (brand.locked.includes(cmd.field)) throw new AppError("conflict", "This field is locked. Unlock it first.");
      Object.assign(brand, { [cmd.field]: cmd.value });
      brandChanged(state, ctx, `Changed ${cmd.field.replace(/([A-Z])/g, " $1").toLowerCase()}`);
      log("brand.updated", cmd.field);
      break;
    }
    case "brand.lock": {
      const brand = state.brand.brand!;
      brand.locked = cmd.locked ? [...new Set([...brand.locked, cmd.field])] : brand.locked.filter((f) => f !== cmd.field);
      log(cmd.locked ? "brand.locked" : "brand.unlocked", cmd.field);
      break;
    }
    case "brand.look": {
      const brand = state.brand.brand!;
      if (brand.locked.includes("look")) throw new AppError("conflict", "The look is locked. Unlock it first.");
      Object.assign(brand.theme, themeFrom({ main: cmd.main, accent: cmd.accent }));
      brand.headingFont = cmd.headingFont;
      brandChanged(state, ctx, "Changed the colours or font");
      log("brand.updated", "look");
      break;
    }
    case "brand.regulated": {
      const brand = state.brand.brand!;
      Object.assign(brand.adApproval, { required: cmd.required, asked: false, decided: true });
      brandChanged(state, ctx, cmd.required ? `Publishing now needs a ${brand.adApproval.label} number` : `Publishing no longer needs a ${brand.adApproval.label} number`);
      log("brand.regulated", cmd.required ? "Approval number required" : "Approval number not required");
      break;
    }
    case "brand.product_kind": {
      const product = state.brand.brand!.products.find((p) => p.id === cmd.productId);
      if (!product) throw new AppError("not_found", "That product no longer exists.");
      product.kind = cmd.kind ?? undefined;
      log("brand.product_kind", `${product.name}: ${cmd.kind ? PRODUCT_KINDS[cmd.kind] : "not set"}`);
      break;
    }
    case "brand.recrawl": {
      if (ctx.live) {
        if (readingNow(state, ctx.now)) throw new AppError("conflict", "The website is already being read.");
        if (ctx.creditsLeft < CRAWL_CREDITS) throw new AppError("limit", `Reading a website needs ${CRAWL_CREDITS} credits and ${Math.max(0, ctx.creditsLeft)} are left this month.`);
        const id = ctx.newId("crawl");
        state.crawl = { [id]: { id, status: "running", stage: "reading", pages: 0, startedAt: at } };
        effects.crawls.push(id);
        result = { crawlId: id };
        log("brand.crawl_started", state.brand.brand!.website);
        break;
      }
      state.brand.brand!.crawledAt = at;
      for (const e of Object.values(state.evidence)) if (e.sourceUrl) e.capturedAt = at;
      for (const v of Object.values(state.variant)) if (v.status === "needs_review") refresh(state, v, ctx.now);
      effects.usage.push({ kind: "crawl", quantity: 12, credits: CRAWL_CREDITS, key: ctx.newId("crawl") });
      log("brand.crawled", state.brand.brand!.website);
      break;
    }
    case "evidence.save": {
      const id = cmd.id ?? ctx.newId("e");
      state.evidence[id] = { ...cmd.evidence, id, workspaceId: ctx.workspaceId, capturedAt: at, approvedBy: ctx.actor.name };
      brandChanged(state, ctx, `Evidence: ${cmd.evidence.statement}`);
      log("evidence.saved", cmd.evidence.statement);
      break;
    }
    case "evidence.remove": {
      const e = get(state.evidence, cmd.id, "evidence item");
      delete state.evidence[cmd.id];
      brandChanged(state, ctx, `Removed evidence: ${e.statement}`);
      log("evidence.removed", e.statement);
      break;
    }
    case "note.add": {
      const id = ctx.newId("n");
      state.note[id] = { id, text: cmd.text, by: ctx.actor.name, at };
      break;
    }
    case "suggestion.decide": {
      const s = get(state.suggestion, cmd.id, "suggestion");
      s.status = cmd.accept ? "accepted" : "dismissed";
      if (cmd.accept) {
        if (s.bannedWord) state.brand.brand!.bannedWords.push(s.bannedWord);
        const id = ctx.newId("n");
        state.note[id] = { id, text: s.text, by: ctx.actor.name, at };
        brandChanged(state, ctx, `Accepted rule: ${s.text}`);
      }
      log(cmd.accept ? "rule.accepted" : "rule.dismissed", s.text);
      break;
    }

    // ---- Campaigns and signals
    case "campaign.create": {
      const id = ctx.newId("c");
      const base = Object.values(state.base_page)[0]!;
      state.campaign[id] = {
        id, name: cmd.name, goal: cmd.goal, input: cmd.input, basePageId: base.id, locale: "en-MY", channels: ["landing_page", "meta_ads", "instagram"],
        offer: cmd.offer || Object.values(state.campaign)[0]?.offer || `Find ${state.brand.brand!.name} near you`,
        plan: { accepted: false, units: [], merges: [], sampled: false }, questions: [], createdAt: at,
      };
      result = { campaignId: id };
      log("campaign.created", cmd.name);
      break;
    }
    case "signals.import": {
      const campaign = get(state.campaign, cmd.campaignId, "campaign");
      const r = cmd.source === "ads" ? importAds(state, ctx, campaign, cmd.platform ?? "meta", cmd.text)
        : cmd.source === "prompts" ? importPrompts(state, ctx, campaign, cmd.text)
        : cmd.source === "accounts" ? importAccounts(state, ctx, campaign, cmd.text) : importBrief(state, ctx, campaign, cmd.text);
      const added = cmd.source === "prompts" ? decidePrompts(state, r.added) : r.added;
      for (const u of added) state.unit[u.id] = u;
      if (cmd.source === "brief") {
        const brief = r as ReturnType<typeof importBrief>;
        campaign.questions = brief.questions;
        if (brief.offer) campaign.offer = brief.offer;
        if (brief.goal) campaign.goal = brief.goal;
      }
      if (added.length) campaign.plan.accepted = false;
      result = { added: added.length, merged: r.merged, problems: r.problems };
      log("signals.imported", `${added.length} added to ${campaign.name}`);
      break;
    }
    case "brief.answer": {
      const campaign = get(state.campaign, cmd.campaignId, "campaign");
      if (cmd.field === "offer") campaign.offer = cmd.answer;
      else for (const u of Object.values(state.unit)) if (u.campaignId === campaign.id && u.kind === "brief_angle") u.audience = cmd.answer;
      campaign.questions = campaign.questions.filter((q) => q.field !== cmd.field);
      break;
    }
    case "unit.select":
      for (const id of cmd.unitIds) get(state.unit, id, "signal").selected = cmd.selected;
      break;
    case "unit.archive": {
      const u = get(state.unit, cmd.unitId, "signal");
      u.status = "archived";
      u.selected = false;
      for (const c of Object.values(state.campaign)) c.plan.units = c.plan.units.filter((x) => x !== u.id);
      log("signal.archived", u.name);
      break;
    }
    case "plan.build": {
      const c = get(state.campaign, cmd.campaignId, "campaign");
      if (c.questions.length) throw new AppError("conflict", "Answer the open brief questions first.");
      c.channels = cmd.channels;
      const units = Object.values(state.unit).filter((u) => u.campaignId === c.id && u.status === "active" && u.selected && u.promptOutcome?.type !== "rejected" && u.promptOutcome?.type !== "existing_page");
      const kept: Unit[] = [];
      c.plan.merges = [];
      for (const u of units) {
        const twin = kept.find((k) => k.kind === u.kind && u.kind !== "prompt" && k.locale === u.locale && similarity(k.name, u.name) >= 0.7);
        if (twin) c.plan.merges.push({ keep: twin.id, merged: u.id, reason: `“${u.name}” and “${twin.name}” make the same promise, so they share one page and keep separate tracking.` });
        else kept.push(u);
      }
      c.plan = { ...c.plan, units: kept.map((u) => u.id), accepted: false };
      break;
    }
    case "plan.accept": {
      const c = get(state.campaign, cmd.campaignId, "campaign");
      if (!c.plan.units.length) throw new AppError("conflict", "Choose at least one signal first.");
      c.plan.accepted = true;
      startTasks(state, c.plan.units, ctx.now);
      delete c.plan.waiting;
      log("plan.accepted", `${c.name}: ${planCost(state, c).outputs} outputs`);
      if (workflowOf(state).auto !== false && ctx.canWrite !== undefined) result = startByItself(state, c, ctx, effects, log);
      break;
    }
    case "plan.resume": {
      const c = get(state.campaign, cmd.campaignId, "campaign");
      if (c.plan.accepted && c.plan.waiting && workflowOf(state).auto !== false) result = startByItself(state, c, ctx, effects, log);
      break;
    }
    case "plan.generate":
      result = generate(state, get(state.campaign, cmd.campaignId, "campaign"), cmd.scope, ctx, effects, log);
      break;
    case "picture.make":
      effects.pictures.push(...askForPictures(state, ctx, cmd.variantIds));
      result = { pictures: effects.pictures.length };
      log("picture.asked", `${effects.pictures.length} ${effects.pictures.length === 1 ? "picture" : "pictures"}`);
      break;
    case "picture.remove": {
      const v = get(state.variant, cmd.variantId, "variant");
      removePicture(state, ctx, v);
      log("variant.edited", `${nameOf(v)}, picture removed`);
      break;
    }
    case "picture.describe": {
      const v = get(state.variant, cmd.variantId, "variant");
      describePicture(state, ctx, v, cmd.alt);
      log("variant.edited", `${nameOf(v)}, picture description`);
      break;
    }
    case "picture.advance":
      // Only demo clients get here. Their pictures are drawn on the screen from the brand's colours.
      notForReal(ctx);
      for (const id of cmd.pictureIds) finishPicture(state, ctx, id, { made: { prompt: "demo", model: "demo", ms: 0 } }, effects);
      break;
    case "run.advance": {
      const r = get(state.run, cmd.runId, "generation run");
      const campaign = get(state.campaign, r.campaignId, "campaign");
      for (const item of r.items.filter((i) => i.status === "queued").slice(0, 3)) {
        // One failure never stops the rest (AGENT-06).
        try {
          const unit = get(state.unit, item.unitId, "signal");
          const made = Array.from({ length: slotsFor(item.channel) }, (_, slot) => makeVariant(state, ctx, campaign, unit, item.channel, slot));
          Object.assign(item, { status: "done", variantId: made[0]!.id });
          effects.usage.push(usageFor(r, item, made.length));
        } catch (e) {
          Object.assign(item, { status: "failed", error: e instanceof Error ? e.message : "Unknown problem" });
        }
      }
      const finished = finishRun(r, campaign);
      if (finished) {
        effects.audit.push(finished);
        effects.pictures.push(...queueRunPictures(state, ctx, r));
      }
      result = { done: r.status === "done" };
      break;
    }

    // ---- Studio
    case "variant.edit": {
      const v = get(state.variant, cmd.variantId, "variant");
      const base = v.content.type === "page" ? state.base_page[v.content.basePageId] : undefined;
      if (v.content.type === "page") {
        const block = base?.blocks.find((b) => b.id === cmd.path[1]);
        if (cmd.path[0] !== "blocks" || !block) throw new AppError("invalid", "Variants can only change block content.");
        if (block.locked) throw new AppError("conflict", "This block is locked on the base page.");
        editContent(state, ctx, v, (c) => {
          const page = c as Extract<VariantContent, { type: "page" }>;
          // The first edit to a block starts from what the visitor sees now.
          page.blocks[block.id] ??= structuredClone(block.data) as Record<string, unknown>;
          if (cmd.path[2] === "items" && !page.blocks[block.id]!.items) page.blocks[block.id]!.items = structuredClone(block.data.items ?? []);
          setPath(page, cmd.path, cmd.value);
          return page;
        });
      } else {
        if (cmd.path[0] === "type" || cmd.path[0] === "format") throw new AppError("invalid", "That field can't be edited.");
        editContent(state, ctx, v, (c) => (setPath(c, cmd.path, cmd.value), c));
      }
      log("variant.edited", `${nameOf(v)}, version ${v.version}`);
      break;
    }
    case "variant.chat": {
      const v = get(state.variant, cmd.variantId, "variant");
      result = { reply: chatEdit(state, ctx, v, cmd.text) };
      log("variant.edited", `${nameOf(v)}, by chat`);
      break;
    }
    case "variant.restore": {
      const v = get(state.variant, cmd.variantId, "variant");
      const old = v.history.find((h) => h.version === cmd.version);
      if (!old) throw new AppError("not_found", "That version no longer exists.");
      editContent(state, ctx, v, () => structuredClone(old.content));
      log("variant.restored", `${nameOf(v)}, from version ${cmd.version}`);
      break;
    }
    case "variant.fix_all": {
      if (!cmd.find.trim()) throw new AppError("invalid", "Enter the words to replace.");
      const swap = (value: unknown): unknown =>
        typeof value === "string" ? value.split(cmd.find).join(cmd.replace)
          : Array.isArray(value) ? value.map(swap)
          : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, x]) => [k, ["slug", "basePageId", "type", "format", "destination", "purpose", "indexing", "background", "layout", "image"].includes(k) ? x : swap(x)])) : value;
      for (const id of cmd.variantIds) {
        const v = get(state.variant, id, "variant");
        editContent(state, ctx, v, (c) => swap(c) as VariantContent);
      }
      if (cmd.variantIds.length >= 3) {
        const id = ctx.newId("s");
        state.suggestion[id] = { id, text: `Write “${cmd.replace}”, not “${cmd.find}”.`, reason: `You changed this in ${cmd.variantIds.length} variants.`, status: "open", bannedWord: cmd.find };
      }
      log("variant.fixed_together", `“${cmd.find}” to “${cmd.replace}” in ${cmd.variantIds.length}`);
      break;
    }
    case "variant.comment":
      get(state.variant, cmd.variantId, "variant").comments.push({ by: ctx.actor.name, at, text: cmd.text });
      break;
    case "variant.regulatory": {
      const v = get(state.variant, cmd.variantId, "variant");
      checkNumber(state, cmd.value);
      if (!isApproved(state, v)) throw new AppError("conflict", "Get the content approved first. The number belongs to the final version.");
      v.regulatoryRef = { value: cmd.value, contentHash: v.contentHash };
      log("regulatory.recorded", `${cmd.value}: ${nameOf(v)}`);
      break;
    }
    case "variant.approve": {
      const skipped: { variantId: string; reason: string }[] = [];
      let approved = 0;
      for (const { variantId, contentHash: hash } of cmd.items) {
        const v = get(state.variant, variantId, "variant");
        refresh(state, v, ctx.now);
        if (v.contentHash !== hash) skipped.push({ variantId, reason: "It changed after you opened it." });
        else if (isBlocked(v)) skipped.push({ variantId, reason: v.issues.find((i) => i.severity === "block")!.message });
        else if (v.status !== "needs_review") skipped.push({ variantId, reason: `It is ${v.status.replace("_", " ")}.` });
        else if (workflowOf(state).internalCheck && !isChecked(v)) skipped.push({ variantId, reason: "It hasn't had its internal check yet." });
        else {
          const id = ctx.newId("a");
          state.approval[id] = { id, variantId, contentHash: hash, userId: ctx.actor.id!, userName: ctx.actor.name, decision: "approved", at };
          moveTo(v, "approved");
          approved++;
          log("variant.approved", `${nameOf(v)}, ${hash.slice(0, 10)}`);
        }
      }
      result = { approved, skipped };
      break;
    }
    case "variant.reject": {
      const v = get(state.variant, cmd.variantId, "variant");
      const id = ctx.newId("a");
      state.approval[id] = { id, variantId: v.id, contentHash: v.contentHash, userId: ctx.actor.id!, userName: ctx.actor.name, decision: "rejected", note: cmd.reason, at };
      moveTo(v, "rejected");
      log("variant.rejected", `${nameOf(v)}: ${cmd.reason}`);
      break;
    }
    case "review_link.create": {
      const id = ctx.newId("l");
      state.review_link[id] = { id, campaignId: cmd.campaignId, createdBy: ctx.actor.name, expiresAt: new Date(ctx.now.getTime() + 7 * 86_400_000).toISOString(), revoked: false };
      result = { linkId: id };
      log("review_link.created", get(state.campaign, cmd.campaignId, "campaign").name);
      break;
    }
    case "review_link.revoke":
      get(state.review_link, cmd.id, "review link").revoked = true;
      log("review_link.revoked", cmd.id);
      break;

    // ---- Base page
    case "base.edit": {
      const page = get(state.base_page, cmd.basePageId, "base page");
      const block = page.blocks.find((b) => b.id === cmd.blockId);
      if (!block) throw new AppError("not_found", "That block no longer exists.");
      Object.assign(block.data, cmd.data);
      baseChanged(state, ctx, page.id);
      log("base_page.edited", block.type);
      break;
    }
    case "base.move": {
      const page = get(state.base_page, cmd.basePageId, "base page");
      const i = page.blocks.findIndex((b) => b.id === cmd.blockId);
      const j = i + cmd.by;
      if (i < 0 || j < 0 || j >= page.blocks.length) break;
      [page.blocks[i], page.blocks[j]] = [page.blocks[j]!, page.blocks[i]!];
      baseChanged(state, ctx, page.id);
      log("base_page.reordered", page.blocks[j]!.type);
      break;
    }
    case "base.lock": {
      const block = get(state.base_page, cmd.basePageId, "base page").blocks.find((b) => b.id === cmd.blockId);
      if (block) block.locked = cmd.locked;
      baseChanged(state, ctx, cmd.basePageId);
      log(cmd.locked ? "base_page.locked" : "base_page.unlocked", block?.type ?? "");
      break;
    }

    // ---- AEO/GEO
    case "prompt.set_outcome": {
      const u = get(state.unit, cmd.unitId, "prompt");
      if (cmd.outcome === "own_page" && u.gate && (!u.gate.distinct || u.gate.uniqueEvidence < 2))
        throw new AppError("conflict", u.gate.distinct ? "A page needs two pieces of evidence that its parent doesn't use." : "Another prompt already covers this question.");
      u.promptOutcome = { type: cmd.outcome, reason: cmd.reason || `Chosen by ${ctx.actor.name}` };
      if (u.gate && cmd.outcome !== "own_page") u.gate.indexingAllowed = false;
      syncIndexing(state, ctx, u);
      log("prompt.outcome", `${u.name}: ${cmd.outcome.replace("_", " ")}`);
      break;
    }
    case "prompt.allow_indexing": {
      const u = get(state.unit, cmd.unitId, "prompt");
      if (!u.gate || u.promptOutcome?.type !== "own_page" || !u.gate.distinct || u.gate.uniqueEvidence < 2) throw new AppError("conflict", "This prompt doesn't pass the checks for its own indexed page.");
      u.gate.indexingAllowed = cmd.allowed;
      syncIndexing(state, ctx, u);
      log(cmd.allowed ? "indexing.allowed" : "indexing.stopped", u.name);
      break;
    }
    case "visibility.sample": {
      notForReal(ctx);
      const u = get(state.unit, cmd.unitId, "prompt");
      const brand = state.brand.brand!;
      const v = (state.visibility[u.id] ??= { id: u.id, runs: [] });
      const seed = parseInt(contentHash(`${u.id}${v.runs.length}`).slice(0, 6), 16);
      const mentioned = seed % 10 < 5;
      const engine = ["ChatGPT", "Gemini", "Perplexity"][seed % 3]!;
      const page = Object.values(state.published).find((p) => state.variant[p.variantId]?.signalUnitId === u.id && !p.fallback);
      v.runs.unshift({
        at, engine, method: "Official API", locale: u.locale, mentioned, cited: mentioned && page && seed % 2 ? pageUrl(ctx.slug, page.id) : null, competitor: seed % 4 === 0 ? (brand.competitors[0] ?? null) : null,
        answer: mentioned ? `Several brands are sold in Malaysian pharmacies, including ${brand.name}. Check the label for the serving that suits you.` : "Look for a registered product and check the label. A pharmacist can help you compare the options.",
      });
      effects.usage.push({ kind: "visibility", quantity: 1, credits: 1, key: ctx.newId("vis") });
      break;
    }

    // ---- Publishing
    case "page.publish": {
      const v = get(state.variant, cmd.variantId, "variant");
      if (v.content.type !== "page") throw new AppError("invalid", "Only landing pages are published here.");
      const stop = publishBlockers(state, v, ctx);
      if (stop.length) throw new AppError("conflict", stop[0]!);
      const slug = v.content.slug;
      const old = state.published[slug];
      if (old && old.variantId !== v.id && !old.fallback) throw new AppError("conflict", `Another live page already uses /${slug}.`);
      const blocks = mergeBlocks(state.base_page[v.content.basePageId]!, v.content.blocks);
      const brand = state.brand.brand!;
      state.published[slug] = {
        id: slug, variantId: v.id, contentHash: v.contentHash, purpose: v.content.purpose, indexing: v.content.indexing, title: (blocks.find((b) => b.type === "hero")?.data.headline ?? v.content.slug) as string,
        brandName: brand.name, theme: brand.theme, blocks, publishedAt: at, fallback: false,
        previous: old && !old.fallback ? [{ contentHash: old.contentHash, blocks: old.blocks, publishedAt: old.publishedAt }, ...old.previous].slice(0, 5) : [],
      };
      moveTo(v, "live");
      state.result[v.id] ??= { id: v.id, variantId: v.id, base: { sessions: 0, conversions: 0 }, variant: { sessions: 0, conversions: 0 }, platformConversions: 0, daily: [] };
      log("page.published", `/${slug}, ${v.contentHash.slice(0, 10)}`);
      break;
    }
    case "page.unpublish": {
      const p = get(state.published, cmd.slug, "page");
      const v = state.variant[p.variantId];
      const base = v?.content.type === "page" ? state.base_page[v.content.basePageId] : undefined;
      p.previous.unshift({ contentHash: p.contentHash, blocks: p.blocks, publishedAt: p.publishedAt });
      Object.assign(p, { fallback: true, indexing: "noindex", blocks: base?.blocks ?? p.blocks });
      if (v?.status === "live") moveTo(v, "approved");
      log("page.unpublished", `/${cmd.slug}. Visitors now get the original page`);
      break;
    }
    case "page.rollback": {
      const p = get(state.published, cmd.slug, "page");
      const old = p.previous.shift();
      if (!old) throw new AppError("conflict", "There is no earlier version to go back to.");
      Object.assign(p, { blocks: old.blocks, contentHash: old.contentHash, publishedAt: at, fallback: false });
      log("page.rolled_back", `/${cmd.slug} to ${old.contentHash.slice(0, 10)}`);
      break;
    }
    case "export.create": {
      const all = Object.values(state.variant).filter((v) => v.campaignId === cmd.campaignId && v.channel === cmd.channel && v.status !== "archived");
      const ready = all.filter((v) => ["approved", "live", "paused"].includes(v.status) && publishBlockers(state, v, ctx).length === 0);
      if (!ready.length) throw new AppError("conflict", all.length ? `Nothing is ready to export. ${publishBlockers(state, all[0]!, ctx)[0] ?? ""}`.trim() : "Nothing has been generated for this channel yet.");
      const id = ctx.newId("x");
      state.export[id] = { id, channel: cmd.channel, campaignId: cmd.campaignId, createdAt: at, by: ctx.actor.name, count: ready.length, skipped: all.length - ready.length, files: buildFiles(state, ctx.slug, cmd.channel, ready) };
      result = { exportId: id };
      log("export.created", `${CHANNEL_NAME[cmd.channel]}: ${ready.length} items`);
      break;
    }
    case "push.dry_run": {
      const id = ctx.newId("p");
      const changes: Records["changeset"]["changes"] = [];
      const blocked: string[] = [];
      const units = Object.values(state.unit).filter((u) => u.campaignId === cmd.campaignId && u.status === "active" && u.externalRef?.platform === cmd.platform && u.kind === "ad_group");
      const channel = `${cmd.platform}_ads` as Channel;
      for (const u of units) {
        const live = livePage(state, packIdOf(u.id));
        if (!live) { blocked.push(`${u.name}: its landing page isn't live.`); continue; }
        const after = pageUrl(ctx.slug, live.id);
        if (cmd.mode === "urls") changes.push({ target: u.name, field: "Destination link", before: state.brand.brand!.website, after });
        else for (const v of Object.values(state.variant).filter((x) => x.signalUnitId === u.id && x.channel === channel && publishBlockers(state, x, ctx).length === 0))
          changes.push({ target: `${u.name} (copy)`, field: "New ad, paused", before: null, after: String(v.content.type === "ad" ? (v.content.fields.headline ?? v.content.fields.headlines) : "Video ad") });
      }
      if (!units.length) blocked.push("This campaign has no ad groups from this platform.");
      state.changeset[id] = { id, platform: cmd.platform, campaignId: cmd.campaignId, mode: cmd.mode, status: "dry_run", changes, blocked, createdAt: at };
      result = { changeSetId: id };
      break;
    }
    case "push.apply": {
      notForReal(ctx);
      const c = get(state.changeset, cmd.id, "change set");
      if (c.status === "applied") break; // INV-10
      if (!c.changes.length) throw new AppError("conflict", "There is nothing to apply.");
      c.status = "applied";
      c.appliedBy = ctx.actor.name;
      if (c.mode === "copy")
        for (const v of Object.values(state.variant)) if (v.campaignId === c.campaignId && v.channel === `${c.platform}_ads` && v.status === "approved" && publishBlockers(state, v, ctx).length === 0) moveTo(v, "paused");
      log("push.applied", `${c.platform}: ${c.changes.length} changes, ads left paused`);
      break;
    }
    case "post.schedule": {
      const v = get(state.variant, cmd.variantId, "post");
      const stop = publishBlockers(state, v, ctx);
      if (stop.length) throw new AppError("conflict", stop[0]!);
      if (v.channel === "xhs") {
        const day = new Date(cmd.at).getTime();
        const near = Object.values(state.post_slot).filter((s) => s.id !== v.id && state.variant[s.id]?.channel === "xhs" && Math.abs(new Date(s.at).getTime() - day) < 7 * 86_400_000).length;
        const cap = state.settings.settings!.xhsPerWeek;
        if (near >= cap) throw new AppError("limit", `XHS is limited to ${cap} notes a week for each account.`);
      }
      state.post_slot[v.id] = { id: v.id, at: cmd.at, status: v.channel === "xhs" ? "to_post_by_hand" : "scheduled" };
      log("post.scheduled", `${nameOf(v)}, ${cmd.at.slice(0, 16)}`);
      break;
    }
    case "post.unschedule":
      delete state.post_slot[cmd.variantId];
      break;
    case "post.mark": {
      const s = get(state.post_slot, cmd.variantId, "scheduled post");
      const v = get(state.variant, cmd.variantId, "post");
      if (cmd.status === "published" && publishBlockers(state, v, ctx).length) throw new AppError("conflict", publishBlockers(state, v, ctx)[0]!);
      Object.assign(s, { status: cmd.status, note: cmd.note });
      if (cmd.status === "published") moveTo(v, "live");
      log("post.published", nameOf(v));
      break;
    }

    // ---- Workspace settings
    case "connection.set": {
      if (cmd.connected) notForReal(ctx);
      const c = get(state.connection, cmd.id, "connection");
      if (c.status === "export_only") throw new AppError("conflict", "This platform works by export only.");
      c.status = cmd.connected ? "connected" : "not_connected";
      log(cmd.connected ? "connection.added" : "connection.removed", c.name);
      break;
    }
    case "settings.update": {
      const s = state.settings.settings!;
      Object.assign(s, cmd.changes, { bots: { ...s.bots, ...cmd.changes.bots } });
      log("settings.updated", Object.keys(cmd.changes).join(", "));
      break;
    }
    case "domain.add": {
      const id = ctx.newId("d");
      if (Object.values(state.domain).some((d) => d.host === cmd.host)) throw new AppError("conflict", "That domain is already listed.");
      state.domain[id] = { id, host: cmd.host, status: "pending", token: `ics-verify=${contentHash(`${ctx.workspaceId}:${cmd.host}`).slice(0, 24)}` };
      log("domain.added", cmd.host);
      break;
    }
    case "domain.verify": {
      const d = get(state.domain, cmd.id, "domain");
      d.status = "verified";
      log("domain.verified", d.host);
      break;
    }
    case "token.create": {
      const id = ctx.newId("t");
      state.token[id] = { id, name: cmd.name, scopes: cmd.scopes, createdAt: at, lastUsed: null, revoked: false };
      log("token.created", cmd.name);
      break;
    }
    case "token.revoke":
      get(state.token, cmd.id, "token").revoked = true;
      log("token.revoked", state.token[cmd.id]!.name);
      break;
    case "webhook.add": {
      const id = ctx.newId("w");
      state.webhook[id] = { id, url: cmd.url, events: cmd.events, lastDelivery: null };
      log("webhook.added", cmd.url);
      break;
    }
    default:
      result = runWork(state, cmd, ctx, effects, log);
  }
  return { state, effects, result };
}

type Log = (action: string, detail: string) => void;
/** Writes what an accepted plan still needs: five samples first when it is a large one (PLAN-05). */
function generate(state: State, c: Campaign, scope: "samples" | "rest", ctx: Context, effects: Effects, log: Log) {
  if (!c.plan.accepted) throw new AppError("conflict", "Accept the plan before generating.");
  if (Object.values(state.run).some((r) => r.campaignId === c.id && r.status === "running")) throw new AppError("conflict", "This campaign is already generating.");
  if (ctx.live && !state.brand.brand!.crawledAt && !Object.keys(state.evidence).length) throw new AppError("conflict", "Read the website or add some evidence first, so the writers have real facts to work from.");
  const has = (u: string, ch: Channel) => Object.values(state.variant).some((v) => v.signalUnitId === u && v.channel === ch && v.status !== "archived");
  const waiting = c.plan.units.filter((u) => channelsFor(state.unit[u], c.channels).some((ch) => !has(u, ch)));
  if (scope === "rest" && !c.plan.sampled && c.plan.units.length > 5) throw new AppError("conflict", "Review the five samples first.");
  const units = scope === "samples" ? waiting.slice(0, 5) : waiting;
  const items = units.flatMap((unitId) => channelsFor(state.unit[unitId], c.channels).filter((ch) => !has(unitId, ch)).map((channel) => ({ unitId, channel, status: "queued" as const })));
  const cost = outputCost(items.map((i) => i.channel), drawsByItself(state, ctx.canDraw));
  if (!items.length) throw new AppError("conflict", ALL_MADE);
  if (cost > ctx.creditsLeft) throw new AppError("limit", `This needs ${cost} credits and ${Math.max(0, ctx.creditsLeft)} are left this month.`);
  const id = ctx.newId("r");
  state.run[id] = { id, campaignId: c.id, scope, status: "running", items, startedAt: ctx.now.toISOString() };
  c.plan.sampled = true;
  delete c.plan.waiting;
  effects.runs.push(id);
  log("generation.started", `${c.name}: ${items.length} outputs, ${cost} credits`);
  return { runId: id };
}
/** An accepted plan starts writing without a second click. When it can't start, it says why and waits. */
function startByItself(state: State, c: Campaign, ctx: Context, effects: Effects, log: Log) {
  try {
    if (!ctx.canWrite) throw new AppError("conflict", "No AI service is set up yet.");
    return generate(state, c, c.plan.units.length > 5 && !c.plan.sampled ? "samples" : "rest", ctx, effects, log);
  } catch (e) {
    if (!isAppError(e)) throw e;
    // Nothing left to write isn't something to wait for.
    if (e.message !== ALL_MADE) c.plan.waiting = e.message;
    return { waiting: c.plan.waiting ?? null };
  }
}
const ALL_MADE = "Everything in this plan has already been generated.";

/** Indexing is part of the content, so changing it needs a fresh approval (AEO-03). */
function syncIndexing(state: State, ctx: Context, unit: Unit) {
  const indexing = unit.promptOutcome?.type === "own_page" && unit.gate?.indexingAllowed ? "index" : "noindex";
  for (const v of Object.values(state.variant))
    if (v.signalUnitId === unit.id && v.content.type === "page" && v.status !== "archived") editContent(state, ctx, v, (c) => ({ ...c, indexing }) as VariantContent);
}

/** A stand-in for chat editing: understands a few requests and says so when it doesn't. */
function chatEdit(state: State, ctx: Context, v: V, text: string): string {
  const shorten = (s: string) => s.split(/(?<=[.!?。？])\s*/)[0]!;
  const heading = text.match(/(?:headline|title|hook)\s*(?:to|:|as)\s*[“"]?(.+?)[”"]?$/i)?.[1];
  const c = v.content;
  if (c.type === "page") {
    const base = state.base_page[c.basePageId]!;
    const hero = base.blocks.find((b) => b.type === "hero")!;
    const benefits = base.blocks.find((b) => b.type === "benefits");
    const now = mergeBlocks(base, c.blocks);
    const view = (id: string) => now.find((b) => b.id === id)!.data;
    const edit = (id: string, data: BlockData) => editContent(state, ctx, v, (x) => {
      const page = x as Extract<VariantContent, { type: "page" }>;
      page.blocks[id] = { ...(page.blocks[id] ?? {}), ...data };
      return page;
    });
    if (heading) return edit(hero.id, { headline: heading }), "I changed the headline.";
    if (/short/i.test(text)) return edit(hero.id, { subhead: shorten(view(hero.id).subhead ?? "") }), "I cut the introduction to one sentence.";
    if (/swap|order|benefit/i.test(text) && benefits) {
      const [a, b, ...rest] = view(benefits.id).items ?? [];
      if (a && b) return edit(benefits.id, { items: [b, a, ...rest] }), "I swapped the first two benefits.";
    }
  } else if (heading) {
    const target = c.type === "ad" ? (c.fields.headline !== undefined ? "headline" : c.fields.title !== undefined ? "title" : c.fields.cardTitle !== undefined ? "cardTitle" : null) : null;
    if (target) return editContent(state, ctx, v, (x) => (setPath(x, ["fields", target], heading), x)), "I changed the headline.";
    if (c.type === "video_script") return editContent(state, ctx, v, (x) => (setPath(x, ["hook"], heading), x)), "I changed the hook.";
    if (c.type === "post" && c.title) return editContent(state, ctx, v, (x) => (setPath(x, ["title"], heading), x)), "I changed the title.";
  } else if (/short/i.test(text)) {
    if (c.type === "post") return editContent(state, ctx, v, (x) => (setPath(x, ["caption"], c.caption.split("\n\n")[0]), x)), "I kept only the opening line.";
    if (c.type === "ad" && typeof c.fields.primaryText === "string") return editContent(state, ctx, v, (x) => (setPath(x, ["fields", "primaryText"], shorten(c.fields.primaryText as string)), x)), "I cut the text to one sentence.";
  }
  return "The demo only understands “make it shorter”, “headline to …” and “swap the first two benefits”. Real clients can ask for anything.";
}

const csv = (rows: string[][]) => rows.map((r) => r.map((c) => (/[",\n]|^[=+@-]/.test(c) ? `"${(/^[=+@-]/.test(c) ? "'" : "") + c.replaceAll('"', '""')}"` : c)).join(",")).join("\n");

function buildFiles(state: State, slug: string, channel: Channel, variants: V[]): { name: string; text: string }[] {
  if (isAd(channel) && channel !== "tiktok_ads") {
    const keys = [...new Set(variants.flatMap((v) => (v.content.type === "ad" ? Object.keys(v.content.fields) : [])))];
    const rows = variants.map((v) => {
      const page = livePage(state, v.packId)!;
      const fields = v.content.type === "ad" ? v.content.fields : {};
      return [state.unit[v.signalUnitId]?.name ?? "", ...keys.map((k) => [fields[k] ?? ""].flat().join(" | ")), pageUrl(slug, page.id), "Paused", v.regulatoryRef?.value ?? ""];
    });
    return [{ name: `${channel}.csv`, text: csv([["Ad group", ...keys, "Destination link", "Status", "Advertising approval"], ...rows]) }];
  }
  return [
    { name: `${channel}.txt`, text: variants.map((v) => `${state.unit[v.signalUnitId]?.name ?? ""}\n${"-".repeat(24)}\n${allText(v.content)}`).join("\n\n\n") },
    {
      name: "checklist.txt",
      text: [
        channel === "xhs" ? "Post by hand from the brand's own account. Don't use a posting tool." : "Check the image and caption before posting.",
        "Declare AI-made content where the platform asks.", "Turn on the commercial or paid partnership label.",
        ...variants.map((v) => `${state.unit[v.signalUnitId]?.name}: ${v.regulatoryRef?.value ?? "no advertising approval needed"}`),
      ].map((l) => `[ ] ${l}`).join("\n"),
    },
  ];
}
export { matchProduct };
