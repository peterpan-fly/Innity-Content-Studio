import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.ts";

export type Db = NodePgDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export interface AppDb {
  /** Runs as a signed-in person, outside any workspace. */
  asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Runs with nobody signed in: public pages and invitation links. */
  asVisitor<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}
export interface WorkerDb {
  claimJob(leaseSeconds: number): Promise<typeof schema.job.$inferSelect | null>;
  inWorkspace<T>(workspaceId: string, fn: (tx: Tx) => Promise<T>): Promise<T>;
  /** Workspaces where something can start by itself: a website nobody has read, or an accepted plan that waits. */
  waiting(): Promise<WaitingWorkspace[]>;
  close(): Promise<void>;
}

export interface WaitingWorkspace { id: string; slug: string; name: string; website: string; demo: boolean; monthlyCredits: number }

/** Limits every later query in the transaction to one workspace. The policies still check access. */
export const enterWorkspace = (tx: Tx, workspaceId: string) =>
  tx.execute(sql`select set_config('app.workspace_id', ${workspaceId}, true)`);

function open(url: string, expectedRole: string) {
  const pool = new Pool({ connectionString: url, max: 10 });
  pool.on("error", (e) => console.error("database connection lost:", e.message));
  const db = drizzle({ client: pool, schema });
  let checked: Promise<void> | undefined;
  // Fail at start-up when somebody points the app at the owner, which would switch isolation off.
  const check = () =>
    (checked ??= (async () => {
      const { rows } = await pool.query(
        "select current_user as name, rolsuper or rolbypassrls as unsafe from pg_roles where rolname = current_user",
      );
      if (rows[0].name !== expectedRole || rows[0].unsafe)
        throw new Error(`Expected the database role ${expectedRole}, got ${rows[0].name}`);
    })().catch((e) => {
      checked = undefined;
      throw e;
    }));
  return { pool, db, check };
}

export function createAppDb(url: string): AppDb {
  const { pool, db, check } = open(url, "ics_app");
  return {
    async asUser(userId, fn) {
      await check();
      return db.transaction(async (tx) => {
        await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
        return fn(tx);
      });
    },
    async asVisitor(fn) {
      await check();
      return db.transaction(fn);
    },
    close: () => pool.end(),
  };
}

export function createWorkerDb(url: string): WorkerDb {
  const { pool, db, check } = open(url, "ics_worker");
  return {
    async claimJob(leaseSeconds) {
      await check();
      const { rows } = await db.execute<{ id: string; workspace_id: string }>(
        sql`select id, workspace_id from app.claim_job(${leaseSeconds})`,
      );
      const row = rows[0];
      if (!row) return null;
      return db.transaction(async (tx) => {
        await enterWorkspace(tx, row.workspace_id);
        const [job] = await tx.select().from(schema.job).where(sql`id = ${row.id}`);
        return job ?? null;
      });
    },
    async inWorkspace(workspaceId, fn) {
      await check();
      return db.transaction(async (tx) => {
        await enterWorkspace(tx, workspaceId);
        return fn(tx);
      });
    },
    async waiting() {
      await check();
      const { rows } = await db.execute<{ id: string; slug: string; name: string; website: string; demo: boolean; monthly_credits: number }>(sql`select * from app.waiting_workspaces()`);
      return rows.map(({ monthly_credits, ...r }) => ({ ...r, monthlyCredits: monthly_credits }));
    },
    close: () => pool.end(),
  };
}

/** For Better Auth only. This role can reach the sign-in tables and nothing else. */
export function createAuthDb(url: string) {
  const { db, pool } = open(url, "ics_auth");
  return Object.assign(db, { close: () => pool.end() });
}

/** For migrations, seeds and tests only. The owner is not limited by policies. */
export function createOwnerDb(url: string) {
  const pool = new Pool({ connectionString: url, max: 4 });
  return Object.assign(drizzle({ client: pool, schema }), { pool, close: () => pool.end() });
}
