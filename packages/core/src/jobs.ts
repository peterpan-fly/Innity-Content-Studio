import { randomUUID } from "node:crypto";
import { StoreKeys, openStore, sealedFor, unseal, type ConnectorOptions } from "@ics/commerce";
import { ModelError, analyseSite, writeBrief, writeContent, type Brief, type ImageModel, type Model } from "@ics/ai";
import { CrawlError, crawl, type CrawlOptions } from "@ics/crawler";
import { schema, type Tx, type WorkerDb } from "@ics/db";
import { and, eq } from "drizzle-orm";
import { LostLease, enqueue, type Handler, type JobContext } from "@ics/jobs";
import { CRAWL_CREDITS, NO_PICTURES, SALES_CHANNELS, entryFor, finishPicture, finishRun, finishSend, listingBlockers, listingId, mergeItems, queueRunPictures, refreshListing, blankState, policyOf, run, slotsFor, usageFor, type Command, type Context, type Effects, type Incoming, type State } from "@ics/prototype";
import { isAppError } from "@ics/schemas";
import { NO_AI, createAiSource } from "./ai-source.ts";
import { addWritten, applyProfile, assignmentFor, brandData, briefFaults, draftFaults, pictureAsk, questionsFor, saveBrief, savedBrief } from "./live.ts";
import { loadState, lockWorkspace, recordUsage, saveState, usageThisMonth } from "./state.ts";

export const GENERATE = "generate";
export const CRAWL = "crawl";
export const SYNC = "sync";
export const PICTURES = "pictures";

/** Hands what a command left for the background to the worker, in the same transaction as the command. */
export async function startWork(tx: Tx, w: { id: string; slug: string; website: string; name: string; demo: boolean }, effects: Pick<Effects, "runs" | "pictures" | "crawls" | "syncs">, createdBy?: string) {
  const at = { workspaceId: w.id, createdBy };
  for (const runId of effects.runs) await enqueue(tx, { ...at, type: GENERATE, input: { runId, slug: w.slug, live: !w.demo }, key: runId });
  for (const crawlId of effects.crawls) await enqueue(tx, { ...at, type: CRAWL, input: { crawlId, slug: w.slug, website: w.website, name: w.name }, key: crawlId });
  for (const syncId of effects.syncs) await enqueue(tx, { ...at, type: SYNC, input: { syncId }, key: syncId });
  if (effects.pictures.length) await enqueue(tx, { ...at, type: PICTURES, input: { pictureIds: effects.pictures, slug: w.slug, live: !w.demo }, key: effects.pictures[0]! });
}
/** Enough for a first version, and a stop for a store that never says it has finished. */
const MOST_PRODUCTS = 5000;

export interface JobServices {
  /** The AI service from the server's own settings, used while none is saved on the Settings screen. */
  model: Model | null;
  /** The same for pictures. */
  images?: ImageModel | null;
  crawl?: CrawlOptions;
  storeSecret?: string | null;
  stores?: ConnectorOptions;
}
const wordsFor = (e: unknown) => {
  if (e instanceof ModelError || e instanceof CrawlError) return e.message;
  console.error("job:", e);
  return "Something went wrong on our side. Try again.";
};

const system = { id: null, name: "Content Studio", permissions: ["edit"] } satisfies Context["actor"];
const newId = (p: string) => `${p}${randomUUID().replaceAll("-", "").slice(0, 12)}`;
const sourceFor = (services: JobServices) => createAiSource({ model: services.model, images: services.images, secret: services.storeSecret, allowPrivate: services.crawl?.allowPrivate });

/**
 * Starts what can start without a person: reading a new client's website, and writing accepted plans
 * that waited for an AI service, credits or the website. Nothing here approves or publishes.
 */
export function createAutopilot(db: WorkerDb, services: JobServices) {
  const ai = sourceFor(services);
  return async function sweep(): Promise<number> {
    let begun = 0;
    for (const w of await db.waiting())
      await db.inWorkspace(w.id, async (tx) => {
        const [canWrite, canDraw] = w.demo ? [true, true] : [Boolean(await ai.forWorker(tx)), Boolean(await ai.imagesForWorker(tx))];
        if (!canWrite) return;
        await lockWorkspace(tx, w.id);
        const before = await loadState(tx, w.id);
        let state: State = before.brand.brand ? before : { ...blankState(w, new Date(), policyOf(before).clients), policy: before.policy };
        const { creditsUsed } = await usageThisMonth(tx, w.id);
        const ctx: Context = { workspaceId: w.id, slug: w.slug, now: new Date(), creditsLeft: w.monthlyCredits - creditsUsed, suspended: false, needsVerifiedDomain: false, live: !w.demo, canWrite, canDraw, newId, actor: system };
        const brand = state.brand.brand!;
        const commands: Command[] = [
          ...(!w.demo && !brand.crawledAt && !Object.keys(state.crawl).length ? [{ type: "brand.recrawl" } as const] : []),
          ...Object.values(state.campaign).filter((c) => c.plan.waiting).map((c) => ({ type: "plan.resume", campaignId: c.id }) as const),
        ];
        for (const cmd of commands) {
          try {
            const { state: next, effects } = run(state, cmd, ctx);
            state = next;
            begun += effects.runs.length + effects.crawls.length;
            for (const a of effects.audit) await tx.insert(schema.auditLog).values({ workspaceId: w.id, actorLabel: system.name, ...a });
            await startWork(tx, w, effects);
          } catch (e) {
            // No credits, for example. It is tried again on a later round.
            if (!isAppError(e)) throw e;
          }
        }
        if (state !== before) await saveState(tx, w.id, before, state);
      }).catch((e: Error) => console.error("autopilot:", e.message));
    return begun;
  };
}

/** Background work. Each step commits on its own, so a restart carries on where it stopped. */
export function createJobHandlers(services: JobServices): Record<string, Handler> {
  const ai = sourceFor(services);
  const contextFor = (job: JobContext["job"], slug: string, live: boolean): Context => ({
    workspaceId: job.workspaceId, slug, now: new Date(), creditsLeft: 0, suspended: false, needsVerifiedDomain: false, live,
    newId, actor: system, canWrite: true, canDraw: !live,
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
          await startWork(tx, { id: ctx.job.workspaceId, slug, website: "", name: "", demo: true }, effects);
          return (result as { done: boolean }).done;
        });
        if (done) return { runId };
        await new Promise((r) => setTimeout(r, 400));
      }
    },

    /** Makes pictures, a few at a time, each saved as soon as it is ready. */
    async [PICTURES](input, ctx) {
      const { pictureIds, slug, live } = input as { pictureIds: string[]; slug: string; live: boolean };
      const { workspaceId } = ctx.job;
      if (!live) {
        await new Promise((r) => setTimeout(r, 400));
        return ctx.step("demo", async (tx) => {
          await lockWorkspace(tx, workspaceId);
          const before = await loadState(tx, workspaceId);
          const { state, effects } = run(before, { type: "picture.advance", pictureIds }, contextFor(ctx.job, slug, false));
          await saveState(tx, workspaceId, before, state);
          await recordUsage(tx, workspaceId, effects.usage);
          for (const a of effects.audit) await tx.insert(schema.auditLog).values({ workspaceId, actorLabel: system.name, ...a });
          return null;
        });
      }
      const images = await ctx.tx((tx) => ai.imagesForWorker(tx));
      let setup: ModelError | null = images ? null : new ModelError("setup", NO_PICTURES);
      const drawOne = async (id: string) => {
        const finish = (result: Parameters<typeof finishPicture>[3], save?: (tx: Tx) => Promise<unknown>) =>
          ctx.step(`picture:${id}`, async (tx) => {
            await change(tx, workspaceId, (state, note) => { finishPicture(state, contextFor(ctx.job, slug, true), id, result, note); return null; });
            await save?.(tx);
            return null;
          });
        try {
          const state = await ctx.tx((tx) => loadState(tx, workspaceId));
          if (state.picture[id]?.status !== "queued") return;
          if (setup) throw setup;
          const ask = pictureAsk(state, state.picture[id].variantId);
          if (!ask) throw new CrawlError("The output was removed before its picture was ready.");
          const { bytes, mime, made } = await images!.draw(ask);
          await finish({ made }, (tx) => tx.insert(schema.picture).values({ workspaceId, id, mime, bytes }).onConflictDoNothing());
        } catch (e) {
          if (e instanceof LostLease) throw e;
          if (e instanceof ModelError && e.kind === "setup") setup = e;
          await finish({ error: wordsFor(e) });
        }
      };
      const queue = [...pictureIds];
      await ctx.keepAlive(() => Promise.all(Array.from({ length: 3 }, async () => {
        for (let id = queue.shift(); id; id = queue.shift()) await drawOne(id);
      })));
      return null;
    },

    /** Reads a real client's website into its brand brain (BRAND-01, BRAND-02). */
    async [CRAWL](input, ctx) {
      const { crawlId, slug, website, name } = input as { crawlId: string; slug: string; website: string; name: string };
      const { workspaceId } = ctx.job;
      const update = (fn: (c: State["crawl"][string]) => void) => ctx.tx((tx) => change(tx, workspaceId, (s) => { const c = s.crawl[crawlId]; if (c) fn(c); }));
      try {
        return await ctx.keepAlive(async () => {
          const model = await ctx.tx((tx) => ai.forWorker(tx));
          if (!model) throw new ModelError("setup", NO_AI);
          const site = await crawl(website, { ...services.crawl, onPage: (n) => (n % 5 === 1 ? update((c) => { c.pages = n; }) : undefined) });
          if (site.pages.reduce((n, p) => n + p.text.length, 0) < 200) throw new CrawlError("The website shows almost no words until its scripts run, and this reader doesn't run scripts yet. Add evidence by hand for now.");
          await update((c) => Object.assign(c, { pages: site.pages.length, stage: "understanding" }));
          const { profile, read, made } = await analyseSite(model, { name, website: site.website }, site.pages);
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

    /** Sends approved listings to a real client's store, or brings its products in. */
    async [SYNC](input, ctx) {
      const { syncId } = input as { syncId: string };
      const { workspaceId } = ctx.job;
      const at = () => new Date().toISOString();
      const sync = (await ctx.tx((tx) => loadState(tx, workspaceId))).sync[syncId];
      if (!sync || sync.status !== "running") return null;
      const { channel } = sync;
      const shop = SALES_CHANNELS[channel].name;
      try {
        return await ctx.keepAlive(async () => {
          const [row] = await ctx.tx((tx) => tx.select().from(schema.storeKey).where(and(eq(schema.storeKey.workspaceId, workspaceId), eq(schema.storeKey.channel, channel))));
          if (!row || !services.storeSecret) throw new CrawlError(`${shop} is no longer connected.`);
          const store = openStore(StoreKeys.parse(unseal(services.storeSecret, sealedFor(workspaceId, channel), row.sealed)), services.stores);
          if (sync.direction === "bring_in") {
            const found: Incoming[] = [];
            let next: string | undefined;
            do {
              const page = await store.read(next);
              found.push(...page.items);
              next = page.next;
            } while (next && found.length < MOST_PRODUCTS);
            return ctx.step("save", (tx) => change(tx, workspaceId, (state, note) => {
              const done = mergeItems(state, { newId: contextFor(ctx.job, "", true).newId, now: new Date() }, found, shop);
              const left = done.problems.length ? ` ${done.problems.length} left out. The first: ${done.problems[0]}` : "";
              if (state.sync[syncId]) Object.assign(state.sync[syncId], { status: "done", finishedAt: at(), note: `Read ${found.length} products with a product code: ${done.added} added, ${done.updated} updated.${left}${next ? ` Only the first ${MOST_PRODUCTS} were read.` : ""}` });
              note.audit.push({ action: "shop.brought_in", detail: `${done.added} added, ${done.updated} updated from ${shop}` });
              return null;
            }));
          }
          // A wrong key fails once here, instead of once for every product.
          await store.check();
          for (const { itemId } of sync.items.filter((i) => i.status === "queued")) {
            // Read again just before sending: only the exact version somebody approved may go out.
            const ready = await ctx.tx(async (tx) => {
              const state = await loadState(tx, workspaceId);
              const [item, l] = [state.item[itemId], state.listing[listingId(itemId, channel)]];
              if (!item || !l || item.status !== "active") return null;
              refreshListing(state, l);
              return listingBlockers(state, l).length ? null : { entry: entryFor(item, l), contentHash: l.contentHash };
            });
            const result = !ready ? { ok: false as const, error: "It changed after you pressed send. Approve it again." }
              : await store.send(ready.entry).then((r) => ({ ok: true as const, ...r, contentHash: ready.contentHash }), (e: unknown) => ({ ok: false as const, error: wordsFor(e) }));
            await ctx.step(`send:${itemId}`, (tx) => change(tx, workspaceId, (state) => {
              if (state.sync[syncId]) finishSend(state, state.sync[syncId], itemId, result, at());
              return null;
            }));
          }
          return ctx.step("done", (tx) => change(tx, workspaceId, (state, note) => {
            const items = state.sync[syncId]?.items ?? [];
            const failed = items.filter((i) => i.status === "failed").length;
            note.audit.push({ action: "shop.sent", detail: `${items.length - failed} sent to ${shop}, ${failed} failed` });
            return null;
          }));
        });
      } catch (e) {
        if (e instanceof LostLease) throw e;
        const error = wordsFor(e);
        await ctx.step("failed", (tx) => change(tx, workspaceId, (state, note) => {
          const now = state.sync[syncId];
          if (now) Object.assign(now, { status: "failed", finishedAt: at(), note: error, items: now.items.map((i) => (i.status === "queued" ? { ...i, status: "failed", message: "Not sent" } : i)) });
          note.audit.push({ action: "shop.sync_failed", detail: `${shop}: ${error}` });
          return null;
        }));
        return { error };
      }
    },
  };

  /** Writes a run with a real model: a few outputs at a time, each saved as soon as it is ready. */
  async function writeForReal(runId: string, slug: string, ctx: JobContext) {
    const { workspaceId } = ctx.job;
    const model = await ctx.tx((tx) => ai.forWorker(tx));
    const canDraw = Boolean(await ctx.tx((tx) => ai.imagesForWorker(tx)));
    const start = await ctx.tx((tx) => loadState(tx, workspaceId));
    const queue = (start.run[runId]?.items ?? []).filter((i) => i.status === "queued");
    const briefs = new Map<string, Promise<Brief>>();
    let setup: ModelError | null = model ? null : new ModelError("setup", NO_AI);

    const makeOne = async ({ unitId, channel }: (typeof queue)[number]) => {
      const finish = (fn: (state: State, note: Pick<Effects, "audit" | "usage">, item: (typeof queue)[number]) => void) =>
        ctx.step(`item:${unitId}:${channel}`, async (tx) => {
          const pictures = await change(tx, workspaceId, (state, note): string[] => {
          const r = state.run[runId];
          const item = r?.items.find((i) => i.unitId === unitId && i.channel === channel && i.status === "queued");
          if (!r || !item) return [];
          fn(state, note, item);
          const finished = finishRun(r, state.campaign[r.campaignId]);
          if (!finished) return [];
          note.audit.push(finished);
          return queueRunPictures(state, { ...contextFor(ctx.job, slug, true), canDraw }, r);
          });
          await startWork(tx, { id: workspaceId, slug, website: "", name: "", demo: false }, { runs: [], crawls: [], syncs: [], pictures });
          return null;
        });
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
