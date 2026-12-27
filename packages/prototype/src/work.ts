import type { Issue } from "@ics/schemas";
import { AppError, type Channel, type VariantContent } from "@ics/schemas";
import { specs, type Spec } from "@ics/platform-specs";
import { CHANNEL_NAME, creditCost, isAd, isBlocked } from "./checks.ts";
import type { Command } from "./commands.ts";
import { baseChanged, channelsFor, editContent, isApproved, moveTo, publishBlockers, refresh, slotsFor } from "./engine.ts";
import type { Block, BlockType, Context, Effects, Records, State, Workflow } from "./types.ts";

type V = Records["variant"];

/** Where one output is on its way out. A pack stands at the earliest step any of its outputs is at. */
export const STEPS = ["make", "fix", "check", "approve", "number", "ready", "out"] as const;
export type Step = (typeof STEPS)[number];

export const workflowOf = (state: State): Workflow => state.workflow.workflow ?? { id: "workflow", internalCheck: false, ownerId: null, dueDays: null };
export const isChecked = (v: V) => v.checked?.contentHash === v.contentHash;
export const needsNumber = (state: State, v: V) => state.brand.brand!.adApproval.required && v.regulatoryRef?.contentHash !== v.contentHash;

export function stepOf(state: State, v: V): Step | null {
  switch (v.status) {
    case "archived": return null;
    case "rejected": case "failed": return "fix";
    case "draft": case "generating": return "make";
    case "needs_review": return isBlocked(v) ? "fix" : workflowOf(state).internalCheck && !isChecked(v) ? "check" : "approve";
    case "approved": case "publishing": return needsNumber(state, v) ? "number" : "ready";
    default: return "out";
  }
}

export interface Card {
  unitId: string;
  step: Step;
  /** The outputs that hold the pack at this step. */
  here: V[];
  all: V[];
  task?: Records["task"];
}
/** One card for each pack that is planned or made. */
export function cards(state: State): Card[] {
  const byUnit = new Map<string, V[]>();
  for (const v of Object.values(state.variant)) if (v.status !== "archived") byUnit.set(v.signalUnitId, [...(byUnit.get(v.signalUnitId) ?? []), v]);
  const planned = new Set(Object.values(state.campaign).flatMap((c) => (c.plan.accepted ? c.plan.units : [])));
  return Object.values(state.unit).filter((u) => u.status === "active" && (byUnit.has(u.id) || planned.has(u.id))).map((u) => {
    const all = byUnit.get(u.id) ?? [];
    const steps = all.map((v) => stepOf(state, v)!);
    const step = all.length ? STEPS.find((s) => steps.includes(s))! : "make";
    return { unitId: u.id, step, here: all.filter((_, i) => steps[i] === step), all, task: state.task[u.id] };
  });
}
/** `today` is a date such as 2026-12-27, in the workspace's own time zone. */
export const isLate = (card: Card, today: string) => Boolean(card.task?.due && card.step !== "out" && card.task.due < today);
export const localDate = (at: Date, zone = "Asia/Kuala_Lumpur") => at.toLocaleDateString("en-CA", { timeZone: zone });

/** Gives new packs their owner and due date when a plan is accepted. */
export function startTasks(state: State, unitIds: string[], now: Date) {
  const w = workflowOf(state);
  if (!w.ownerId && w.dueDays === null) return;
  for (const id of unitIds)
    state.task[id] ??= { id, assigneeId: w.ownerId, due: w.dueDays === null ? null : localDate(new Date(now.getTime() + w.dueDays * 86_400_000)), priority: "normal" };
}

/** What the design of a picture falls back to until somebody changes it. */
export const DESIGN = { background: "main", layout: "top", picture: true } as const;

const NEW_ITEM = { title: "New point", text: "Say what it means for the reader." };
const NEW_BLOCK: Record<Exclude<BlockType, "hero" | "legal" | "form">, Block["data"]> = {
  benefits: { title: "Why people choose it", items: [NEW_ITEM, { ...NEW_ITEM, title: "Another point" }] },
  proof: { title: "What we can show", items: [NEW_ITEM] },
  steps: { title: "How it works", items: [{ title: "First step", text: "Say what to do." }, { title: "Second step", text: "Say what comes next." }] },
  comparison: { title: "How it compares", items: [NEW_ITEM] },
  faq: { title: "Common questions", items: [{ title: "What do people ask first?", text: "Answer it in one or two sentences." }] },
  cta: { headline: "Ready when you are", cta: "Find a store" },
};

/** How many entries a list may hold, from the platform's own rules where it has any. */
export function listLimits(channel: Channel, path: (string | number)[]): { min: number; max: number } {
  const rule = (specs as Record<string, Spec | undefined>)[channel]?.fields[String(path.at(-1))];
  if (path[0] === "scenes") return { min: 1, max: 12 };
  if (path[0] === "slides") return { min: 2, max: 10 };
  if (path[0] === "hashtags") return { min: 0, max: 30 };
  return { min: rule?.minCount ?? 1, max: rule?.count ?? 12 };
}
const blankEntry = (path: (string | number)[]): unknown =>
  path[0] === "scenes" ? { seconds: 3, shot: "Describe the shot", onScreen: "Words on screen", spoken: "Spoken line" }
    : path[0] === "blocks" ? { ...NEW_ITEM }
    : path[0] === "hashtags" ? "#new" : "New text";

type WorkCommand = Extract<Command, { type:
  | "variant.list" | "variant.design" | "variant.reset_block" | "variant.duplicate" | "variant.archive" | "base.items" | "base.add_block" | "base.remove_block"
  | "output.request" | "run.retry" | "task.set" | "workflow.update" | "workflow.check" }>;

/** The dashboard's and the studios' own commands. `state` is already this command's private copy. */
export function runWork(state: State, cmd: WorkCommand, ctx: Context, effects: Effects, log: (action: string, detail: string) => void): unknown {
  const at = ctx.now.toISOString();
  const need = <T>(x: T | undefined, what: string): T => {
    if (!x) throw new AppError("not_found", `That ${what} no longer exists.`);
    return x;
  };
  const variant = (id: string) => need(state.variant[id], "variant");
  const nameOf = (v: V) => `${CHANNEL_NAME[v.channel]} for ${state.unit[v.signalUnitId]?.name ?? "a removed signal"}`;
  const startRun = (campaignId: string, items: { unitId: string; channel: Channel }[]) => {
    const cost = items.reduce((n, i) => n + creditCost(i.channel) * slotsFor(i.channel), 0);
    if (cost > ctx.creditsLeft) throw new AppError("limit", `This needs ${cost} credits and ${Math.max(0, ctx.creditsLeft)} are left this month.`);
    if (Object.values(state.run).some((r) => r.campaignId === campaignId && r.status === "running")) throw new AppError("conflict", "This campaign is already generating. Try again when it finishes.");
    if (ctx.live && !state.brand.brand!.crawledAt && !Object.keys(state.evidence).length) throw new AppError("conflict", "Read the website or add some evidence first, so the writers have real facts to work from.");
    const id = ctx.newId("r");
    state.run[id] = { id, campaignId, scope: "rest", status: "running", items: items.map((i) => ({ ...i, status: "queued" })), startedAt: at };
    effects.runs.push(id);
    log("generation.started", `${state.campaign[campaignId]!.name}: ${items.length} outputs, ${cost} credits`);
    return { runId: id };
  };

  switch (cmd.type) {
    // ---- Editing lists, pictures and whole outputs
    case "variant.list": {
      const v = variant(cmd.variantId);
      const page = v.content.type === "page" ? need(state.base_page[v.content.basePageId], "original page") : undefined;
      const [root, key, leaf] = cmd.path;
      const allowed = page ? root === "blocks" && leaf === "items" && cmd.path.length === 3
        : v.content.type === "ad" ? root === "fields" && cmd.path.length === 2 : cmd.path.length === 1 && ["slides", "hashtags", "scenes"].includes(String(root));
      const block = page?.blocks.find((b) => b.id === key);
      if (!allowed || (page && !block)) throw new AppError("invalid", "That list can't be edited.");
      if (block?.locked) throw new AppError("conflict", "This block is locked on the original page.");
      const limits = listLimits(v.channel, cmd.path);
      editContent(state, ctx, v, (c) => {
        if (c.type === "page" && block) {
          const own = (c.blocks[block.id] ??= structuredClone(block.data) as Record<string, unknown>);
          own.items ??= structuredClone(block.data.items ?? []);
        }
        const holder = (c.type === "page" ? c.blocks[String(key)] : c.type === "ad" ? c.fields : c) as Record<string, unknown>;
        const name = String(cmd.path.at(-1));
        const list = Object.hasOwn(holder, name) ? holder[name] : undefined;
        if (!Array.isArray(list)) throw new AppError("invalid", "That list can't be edited.");
        if (cmd.op === "add") {
          if (list.length >= limits.max) throw new AppError("conflict", `This can hold ${limits.max} at most.`);
          list.splice(Math.min(cmd.index, list.length), 0, blankEntry(cmd.path));
        } else {
          if (cmd.index >= list.length) throw new AppError("invalid", "That entry no longer exists.");
          if (cmd.op === "remove") {
            if (list.length <= limits.min) throw new AppError("conflict", `This needs at least ${limits.min}.`);
            list.splice(cmd.index, 1);
          } else {
            const to = cmd.to ?? cmd.index;
            if (to < 0 || to >= list.length) return c;
            list.splice(to, 0, ...list.splice(cmd.index, 1));
          }
        }
        return c;
      });
      log("variant.edited", `${nameOf(v)}, version ${v.version}`);
      return;
    }
    case "variant.design": {
      const v = variant(cmd.variantId);
      if (v.content.type !== "ad" && v.content.type !== "post") throw new AppError("invalid", "This output has no picture to design.");
      editContent(state, ctx, v, (c) => ({ ...c, design: { ...("design" in c ? c.design : {}), ...cmd.design } }) as VariantContent);
      log("variant.edited", `${nameOf(v)}, picture`);
      return;
    }
    case "variant.reset_block": {
      const v = variant(cmd.variantId);
      if (v.content.type !== "page") throw new AppError("invalid", "Only landing pages have sections.");
      editContent(state, ctx, v, (c) => {
        if (c.type === "page") delete c.blocks[cmd.blockId];
        return c;
      });
      log("variant.edited", `${nameOf(v)}, section back to the original`);
      return;
    }
    case "variant.duplicate": {
      const v = variant(cmd.variantId);
      if (v.content.type === "page") throw new AppError("invalid", "Each signal has one landing page.");
      const id = ctx.newId("v");
      const copy: V = { ...structuredClone(v), id, version: 1, status: "needs_review", history: [], comments: [], regulatoryRef: undefined, checked: undefined, updatedAt: at };
      refresh(state, copy, ctx.now);
      // The same words are already approved on the original, but this is a new item and needs its own decision.
      state.variant[id] = copy;
      log("variant.duplicated", nameOf(v));
      return { variantId: id };
    }
    case "variant.archive": {
      const v = variant(cmd.variantId);
      if (cmd.archived) {
        if (Object.values(state.published).some((p) => p.variantId === v.id && !p.fallback)) throw new AppError("conflict", "Unpublish the page first.");
        moveTo(v, "archived");
        if (state.post_slot[v.id]?.status !== "published") delete state.post_slot[v.id];
      } else {
        refresh(state, v, ctx.now);
        moveTo(v, "needs_review");
      }
      log(cmd.archived ? "variant.archived" : "variant.restored", nameOf(v));
      return;
    }

    // ---- The original page
    case "base.items": {
      const page = need(state.base_page[cmd.basePageId], "original page");
      const block = need(page.blocks.find((b) => b.id === cmd.blockId), "section");
      if (!block.data.items) throw new AppError("invalid", "This section has no list.");
      block.data.items = cmd.items;
      baseChanged(state, ctx, page.id);
      log("base_page.edited", block.type);
      return;
    }
    case "base.add_block": {
      const page = need(state.base_page[cmd.basePageId], "original page");
      const id = ctx.newId("b");
      const i = page.blocks.findIndex((b) => b.id === cmd.after);
      page.blocks.splice(i < 0 ? page.blocks.length : i + 1, 0, { id, type: cmd.block, locked: false, data: structuredClone(NEW_BLOCK[cmd.block]) });
      baseChanged(state, ctx, page.id);
      log("base_page.section_added", cmd.block);
      return { blockId: id };
    }
    case "base.remove_block": {
      const page = need(state.base_page[cmd.basePageId], "original page");
      const block = need(page.blocks.find((b) => b.id === cmd.blockId), "section");
      if (block.type === "hero" || block.type === "legal") throw new AppError("conflict", "Every page needs its opening and its legal text.");
      if (block.locked) throw new AppError("conflict", "Unlock this section first.");
      page.blocks = page.blocks.filter((b) => b !== block);
      baseChanged(state, ctx, page.id);
      log("base_page.section_removed", block.type);
      return;
    }

    // ---- Making
    case "output.request": {
      const u = need(state.unit[cmd.unitId], "signal");
      const c = need(state.campaign[u.campaignId], "campaign");
      if (!c.plan.accepted || !c.plan.units.includes(u.id)) throw new AppError("conflict", "Add this signal to an accepted plan first.");
      if (!channelsFor(u, [cmd.channel]).length) throw new AppError("conflict", "This prompt doesn't get its own page. Change its outcome first.");
      if (Object.values(state.variant).some((v) => v.signalUnitId === u.id && v.channel === cmd.channel && v.status !== "archived")) throw new AppError("conflict", `This signal already has ${CHANNEL_NAME[cmd.channel]}. Copy that one instead.`);
      return startRun(c.id, [{ unitId: u.id, channel: cmd.channel }]);
    }
    case "run.retry": {
      const r = need(state.run[cmd.runId], "generation run");
      const failed = r.items.filter((i) => i.status === "failed" && !i.retried);
      if (!failed.length) throw new AppError("conflict", "Nothing in this run needs another try.");
      const started = startRun(r.campaignId, failed.map(({ unitId, channel }) => ({ unitId, channel })));
      for (const i of failed) i.retried = true;
      return started;
    }

    // ---- Workflow
    case "task.set": {
      const { assigneeId, due, priority } = cmd;
      for (const id of cmd.unitIds) {
        need(state.unit[id], "signal");
        const old = state.task[id] ?? { id, assigneeId: null, due: null, priority: "normal" as const };
        state.task[id] = { ...old, ...(assigneeId !== undefined && { assigneeId }), ...(due !== undefined && { due }), ...(priority !== undefined && { priority }) };
      }
      log("work.assigned", cmd.unitIds.length === 1 ? state.unit[cmd.unitIds[0]!]!.name : `${cmd.unitIds.length} packs`);
      return;
    }
    case "workflow.update":
      state.workflow.workflow = { ...workflowOf(state), ...cmd.changes };
      log("workflow.changed", Object.keys(cmd.changes).join(", "));
      return;
    case "workflow.check": {
      const skipped: { variantId: string; reason: string }[] = [];
      let checked = 0;
      for (const { variantId, contentHash: hash } of cmd.items) {
        const v = variant(variantId);
        refresh(state, v, ctx.now);
        const block = v.issues.find((i: Issue) => i.severity === "block");
        if (v.contentHash !== hash) skipped.push({ variantId, reason: "It changed after you opened it." });
        else if (block) skipped.push({ variantId, reason: block.message });
        else if (v.status !== "needs_review") skipped.push({ variantId, reason: `It is ${v.status.replace("_", " ")}.` });
        else {
          v.checked = { contentHash: hash, by: ctx.actor.name, at };
          checked++;
          log("variant.checked", `${nameOf(v)}, ${hash.slice(0, 10)}`);
        }
      }
      return { checked, skipped };
    }
  }
}
/** Approved, with nothing left in the way. */
export const canGoOut = (state: State, v: V) => v.status === "approved" && isApproved(state, v) && !publishBlockers(state, v).length;
export const isPost = (c: Channel) => c !== "landing_page" && !isAd(c);
export type StudioName = "ads" | "posts" | "pages";
export const studioFor = (c: Channel): StudioName => (c === "landing_page" ? "pages" : isAd(c) ? "ads" : "posts");
