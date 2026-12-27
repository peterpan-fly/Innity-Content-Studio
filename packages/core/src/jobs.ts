import { randomUUID } from "node:crypto";
import { ModelError, analyseSite, writeBrief, writeContent, type Brief, type Model } from "@ics/ai";
import { CrawlError, crawl, type CrawlOptions } from "@ics/crawler";
import { schema, type Tx } from "@ics/db";
import { LostLease, type Handler, type JobContext } from "@ics/jobs";
import { CRAWL_CREDITS, finishRun, run, slotsFor, usageFor, type Context, type Effects, type State } from "@ics/prototype";
import { addWritten, applyProfile, assignmentFor, brandData, briefFaults, draftFaults, questionsFor, saveBrief, savedBrief } from "./live.ts";
import { loadState, lockWorkspace, recordUsage, saveState } from "./state.ts";

export const GENERATE = "generate";
export const CRAWL = "crawl";

export interface JobServices {
  /** null when no AI service is set up. Demo clients never use it. */
  model: Model | null;
  crawl?: CrawlOptions;
}
const NOT_SET_UP = "No AI service is set up on this server. An administrator needs to add one in the server settings.";
const wordsFor = (e: unknown) => {
  if (e instanceof ModelError || e instanceof CrawlError) return e.message;
  console.error("job:", e);
  return "Something went wrong on our side. Try again.";
};

/** Background work. Each step commits on its own, so a restart carries on where it stopped. */
export function createJobHandlers(services: JobServices): Record<string, Handler> {
  const contextFor = (job: JobContext["job"], slug: string, live: boolean): Context => ({
    workspaceId: job.workspaceId, slug, now: new Date(), creditsLeft: 0, suspended: false, needsVerifiedDomain: false, live,
    newId: (p) => `${p}${randomUUID().replaceAll("-", "").slice(0, 12)}`, actor: { id: null, name: "Content Studio", permissions: ["edit"] },
  });
  /** Loads the newest state under a lock, changes it and saves it, all in one transaction. */
  async function change<T>(tx: Tx, workspaceId: string, fn: (state: State, note: Pick<Effects, "audit" | "usage">) => T): Promise<T> {
    await lockWorkspace(tx, workspaceId);
    const before = await loadState(tx, workspaceId);
    const state = structuredClone(before);
    const note: Pick<Effects, "audit" | "usage"> = { audit: [], usage: [] };
    const out = fn(state, note);
    await saveState(tx, workspaceId, before, state);
    await recordUsage(tx, workspaceId, note.usage);
    for (const a of note.audit) await tx.insert(schema.auditLog).values({ workspaceId, actorLabel: "Content Studio", ...a });
    return out;
  }

  return {
    async [GENERATE](input, ctx) {
      const { runId, slug, live } = input as { runId: string; slug: string; live?: boolean };
      if (live) return writeForReal(runId, slug, ctx);
      for (let i = 0; ; i++) {
        const done = await ctx.step(`batch-${i}`, async (tx) => {
          await lockWorkspace(tx, ctx.job.workspaceId);
          const before = await loadState(tx, ctx.job.workspaceId);
          const { state, effects, result } = run(before, { type: "run.advance", runId }, contextFor(ctx.job, slug, false));
          await saveState(tx, ctx.job.workspaceId, before, state);
          await recordUsage(tx, ctx.job.workspaceId, effects.usage);
          for (const a of effects.audit) await tx.insert(schema.auditLog).values({ workspaceId: ctx.job.workspaceId, actorLabel: "Content Studio", ...a });
          return (result as { done: boolean }).done;
        });
        if (done) return { runId };
        await new Promise((r) => setTimeout(r, 400));
      }
    },

    /** Reads a real client's website into its brand brain (BRAND-01, BRAND-02). */
    async [CRAWL](input, ctx) {
      const { crawlId, slug, website, name } = input as { crawlId: string; slug: string; website: string; name: string };
      const { workspaceId } = ctx.job;
      const update = (fn: (c: State["crawl"][string]) => void) => ctx.tx((tx) => change(tx, workspaceId, (s) => { const c = s.crawl[crawlId]; if (c) fn(c); }));
      try {
        return await ctx.keepAlive(async () => {
          if (!services.model) throw new ModelError("setup", NOT_SET_UP);
          const site = await crawl(website, { ...services.crawl, onPage: (n) => (n % 5 === 1 ? update((c) => { c.pages = n; }) : undefined) });
          if (site.pages.reduce((n, p) => n + p.text.length, 0) < 200) throw new CrawlError("The website shows almost no words until its scripts run, and this reader doesn't run scripts yet. Add evidence by hand for now.");
          await update((c) => Object.assign(c, { pages: site.pages.length, stage: "understanding" }));
          const { profile, read, made } = await analyseSite(services.model, { name, website: site.website }, site.pages);
          return ctx.step("save", (tx) => change(tx, workspaceId, (state, note) => {
            const found = { ...applyProfile(state, contextFor(ctx.job, slug, true), site, profile), unread: site.pages.length - read };
            const c = state.crawl[crawlId];
            if (c) Object.assign(c, { status: "done", finishedAt: new Date().toISOString(), found, made });
            note.usage.push({ kind: "crawl", quantity: site.pages.length, credits: CRAWL_CREDITS, key: crawlId });
            note.audit.push({ action: "brand.crawled", detail: `${site.pages.length} pages, ${found.facts} facts kept, ${found.dropped} dropped` });
            return found;
          }));
        });
      } catch (e) {
        if (e instanceof LostLease) throw e;
        const error = wordsFor(e);
        await ctx.step("failed", (tx) => change(tx, workspaceId, (state, note) => {
          const c = state.crawl[crawlId];
          if (c) Object.assign(c, { status: "failed", finishedAt: new Date().toISOString(), error });
          note.audit.push({ action: "brand.crawl_failed", detail: error });
          return null;
        }));
        return { error };
      }
    },
  };

  /** Writes a run with a real model: a few outputs at a time, each saved as soon as it is ready. */
  async function writeForReal(runId: string, slug: string, ctx: JobContext) {
    const { workspaceId } = ctx.job;
    const { model } = services;
    const start = await ctx.tx((tx) => loadState(tx, workspaceId));
    const queue = (start.run[runId]?.items ?? []).filter((i) => i.status === "queued");
    const briefs = new Map<string, Promise<Brief>>();
    let setup: ModelError | null = model ? null : new ModelError("setup", NOT_SET_UP);

    const makeOne = async ({ unitId, channel }: (typeof queue)[number]) => {
      const finish = (fn: (state: State, note: Pick<Effects, "audit" | "usage">, item: (typeof queue)[number]) => void) =>
        ctx.step(`item:${unitId}:${channel}`, (tx) => change(tx, workspaceId, (state, note) => {
          const r = state.run[runId];
          const item = r?.items.find((i) => i.unitId === unitId && i.channel === channel && i.status === "queued");
          if (!r || !item) return null;
          fn(state, note, item);
          const finished = finishRun(r, state.campaign[r.campaignId]);
          if (finished) note.audit.push(finished);
          return null;
        }));
      try {
        if (setup) throw setup;
        const state = await ctx.tx((tx) => loadState(tx, workspaceId));
        const campaign = state.campaign[state.run[runId]!.campaignId];
        const unit = state.unit[unitId];
        if (!campaign || !unit) throw new CrawlError("This campaign or signal was removed.");
        const brand = brandData(state);
        const saved = savedBrief(state, campaign, unit);
        if (!briefs.has(unitId))
          briefs.set(unitId, saved ? Promise.resolve(saved) : writeBrief(model!, brand, assignmentFor(campaign, unit), (b) => briefFaults(state, unit, b)).then(({ brief }) => {
            if (briefFaults(state, unit, brief).some((f) => f.startsWith("“"))) throw new ModelError("unusable", "The AI couldn't write a brief without claims that have no source. Add evidence, then try again.");
            return brief;
          }));
        const brief = await briefs.get(unitId)!;
        const { written, made } = await writeContent(model!, brand, { ...assignmentFor(campaign, unit, channel), channel, brief, versions: slotsFor(channel), questions: channel === "landing_page" ? questionsFor(state, unit) : undefined },
          (draft) => draftFaults(state, contextFor(ctx.job, slug, true), campaign, unit, channel, draft));
        await finish((now, note, item) => {
          const [c, u] = [now.campaign[campaign.id], now.unit[unitId]];
          if (!c || !u) return void Object.assign(item, { status: "failed", error: "This campaign or signal was removed." });
          if (!savedBrief(now, c, u)) saveBrief(now, c, u, brief);
          const variants = addWritten(now, contextFor(ctx.job, slug, true), c, u, channel, written, made);
          Object.assign(item, { status: "done", variantId: variants[0]!.id });
          note.usage.push(usageFor(now.run[runId]!, item, variants.length));
        });
      } catch (e) {
        if (e instanceof LostLease) throw e;
        // One failure never stops the rest (AGENT-06), unless every request would fail the same way.
        if (e instanceof ModelError && e.kind === "setup") setup = e;
        const error = wordsFor(e);
        await finish((_s, _n, item) => void Object.assign(item, { status: "failed", error }));
      }
    };
    await ctx.keepAlive(() => Promise.all(Array.from({ length: 3 }, async () => {
      for (let item = queue.shift(); item; item = queue.shift()) await makeOne(item);
    })));
    return { runId };
  }
}
