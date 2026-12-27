import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { schema, type Tx, type WorkerDb } from "@ics/db";

const { job, jobStep } = schema;
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** Adds a job in the caller's own transaction. The same key never adds a second one (INV-10). */
export async function enqueue(tx: Tx, j: { workspaceId: string; type: string; input: Json; key: string; createdBy?: string; maxAttempts?: number }) {
  await tx
    .insert(job)
    .values({ workspaceId: j.workspaceId, type: j.type, input: j.input, idempotencyKey: j.key, createdBy: j.createdBy, maxAttempts: j.maxAttempts })
    .onConflictDoNothing();
  const [row] = await tx.select().from(job).where(and(eq(job.workspaceId, j.workspaceId), eq(job.type, j.type), eq(job.idempotencyKey, j.key)));
  return row!;
}

/** Answers a job that is waiting for a person, and lets it continue. */
export async function decide(tx: Tx, d: { jobId: string; step: string; decision: Json; userId: string }): Promise<boolean> {
  const changed = await tx
    .update(jobStep)
    .set({ status: "done", output: d.decision, decidedBy: d.userId })
    .where(and(eq(jobStep.jobId, d.jobId), eq(jobStep.name, d.step), eq(jobStep.status, "waiting")))
    .returning({ name: jobStep.name });
  if (!changed.length) return false;
  await tx.update(job).set({ status: "queued", runAt: new Date(), attempts: 0 }).where(and(eq(job.id, d.jobId), eq(job.status, "waiting")));
  return true;
}

export interface JobContext {
  job: typeof job.$inferSelect;
  /** Runs once. After a crash or retry the saved answer is returned instead. */
  step<T extends Json>(name: string, fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Reads or writes without saving an answer, so it runs again after a restart. */
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Runs slow outside work, such as a model call, and keeps the job ours meanwhile. Never hold a transaction open for this. */
  keepAlive<T>(work: () => Promise<T>): Promise<T>;
  /** Stops the job until a person answers. */
  waitForPerson(name: string): Promise<Json>;
}
export type Handler = (input: Json, ctx: JobContext) => Promise<Json>;

class Paused extends Error {}
/** Somebody else has taken the job over. Let it pass through. */
export class LostLease extends Error {}

export function createWorker(db: WorkerDb, handlers: Record<string, Handler>, opts = { leaseSeconds: 60, retryMs: 2000 }) {
  /** Takes one job and runs it. Returns false when there was nothing to do. */
  async function runOnce(): Promise<boolean> {
    const claimed = await db.claimJob(opts.leaseSeconds);
    if (!claimed) return false;
    const token = claimed.lockToken!;
    const mine = and(eq(job.id, claimed.id), eq(job.lockToken, token), eq(job.status, "running"));
    const inJob = <T>(fn: (tx: Tx) => Promise<T>) =>
      db.inWorkspace(claimed.workspaceId, async (tx) => {
        // Renews the lease, and stops a slow worker whose job somebody else has taken over.
        const held = await tx.update(job).set({ leaseUntil: sql`now() + make_interval(secs => ${opts.leaseSeconds})` }).where(mine).returning({ id: job.id });
        if (!held.length) throw new LostLease();
        return fn(tx);
      });
    const saved = (tx: Tx, name: string) => tx.select().from(jobStep).where(and(eq(jobStep.jobId, claimed.id), eq(jobStep.name, name)));
    const ctx: JobContext = {
      job: claimed,
      step: (name, fn) =>
        inJob(async (tx) => {
          const [done] = await saved(tx, name);
          if (done) return done.output as never;
          const output = await fn(tx);
          await tx.insert(jobStep).values({ jobId: claimed.id, workspaceId: claimed.workspaceId, name, status: "done", output });
          return output;
        }),
      tx: inJob,
      async keepAlive(work) {
        const timer = setInterval(() => void inJob(async () => {}).catch(() => {}), (opts.leaseSeconds * 1000) / 3);
        try {
          return await work();
        } finally {
          clearInterval(timer);
        }
      },
      async waitForPerson(name) {
        const found = await inJob(async (tx) => {
          const [row] = await saved(tx, name);
          if (row?.status === "done") return row;
          if (!row) await tx.insert(jobStep).values({ jobId: claimed.id, workspaceId: claimed.workspaceId, name, status: "waiting" });
          await tx.update(job).set({ status: "waiting", lockToken: null, leaseUntil: null }).where(mine);
          return null;
        });
        if (!found) throw new Paused();
        return found.output as Json;
      },
    };
    try {
      const handler = handlers[claimed.type];
      if (!handler) throw new Error(`Nothing here can run a “${claimed.type}” job`);
      const output = await handler(claimed.input as Json, ctx);
      await inJob((tx) => tx.update(job).set({ status: "succeeded", output, finishedAt: new Date(), lockToken: null }).where(mine));
    } catch (e) {
      if (e instanceof Paused || e instanceof LostLease) return true;
      const final = claimed.attempts >= claimed.maxAttempts;
      const wait = opts.retryMs * 2 ** (claimed.attempts - 1);
      await inJob((tx) =>
        tx
          .update(job)
          .set({ status: final ? "failed" : "queued", error: e instanceof Error ? e.message : String(e), runAt: new Date(Date.now() + wait), finishedAt: final ? new Date() : null, lockToken: null, leaseUntil: null })
          .where(mine),
      ).catch((x) => {
        if (!(x instanceof LostLease)) throw x;
      });
    }
    return true;
  }
  return { runOnce, id: randomUUID() };
}
