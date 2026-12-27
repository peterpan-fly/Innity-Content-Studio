import { and, eq, inArray, sql } from "drizzle-orm";
import { schema, type Tx } from "@ics/db";
import { KINDS, emptyState, type Kind, type State } from "@ics/prototype";
import { ApprovalRules, ClientDefaults, DEFAULT_POLICY, canonicalJson, type Policy } from "@ics/schemas";

const { workspaceRecord: record, usageEvent, platformSetting } = schema;

/** The settings every brand follows. A row this version can't read counts as the strict default. */
export async function loadPolicy(tx: Tx): Promise<Policy> {
  const rows = await tx.select({ key: platformSetting.key, value: platformSetting.value }).from(platformSetting).where(inArray(platformSetting.key, ["approval", "clients"]));
  const value = (key: string) => rows.find((r) => r.key === key)?.value;
  const [approval, clients] = [ApprovalRules.safeParse(value("approval")), ClientDefaults.safeParse(value("clients"))];
  return { id: "policy", approval: approval.success ? approval.data : DEFAULT_POLICY.approval, clients: clients.success ? clients.data : DEFAULT_POLICY.clients };
}

export async function loadState(tx: Tx, workspaceId: string): Promise<State> {
  const state = emptyState();
  for (const row of await tx.select().from(record).where(eq(record.workspaceId, workspaceId)))
    if (row.kind !== "policy" && KINDS.includes(row.kind as Kind)) (state[row.kind as Kind] as Record<string, unknown>)[row.id] = row.data;
  state.policy.policy = await loadPolicy(tx);
  return state;
}

/** One writer at a time in each workspace, so two edits can't overwrite each other. */
export const lockWorkspace = (tx: Tx, workspaceId: string) => tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${workspaceId}, 0))`);

/** Writes only the records that changed. */
export async function saveState(tx: Tx, workspaceId: string, before: State, after: State) {
  for (const kind of KINDS) {
    if (kind === "policy") continue;
    const [old, now] = [before[kind] as Record<string, unknown>, after[kind] as Record<string, unknown>];
    const changed = Object.entries(now).filter(([id, data]) => !(id in old) || canonicalJson(old[id]) !== canonicalJson(data));
    const gone = Object.keys(old).filter((id) => !(id in now));
    if (changed.length)
      await tx
        .insert(record)
        .values(changed.map(([id, data]) => ({ workspaceId, kind, id, data })))
        .onConflictDoUpdate({ target: [record.workspaceId, record.kind, record.id], set: { data: sql`excluded.data`, updatedAt: new Date() } });
    if (gone.length) await tx.delete(record).where(and(eq(record.workspaceId, workspaceId), eq(record.kind, kind), inArray(record.id, gone)));
  }
}

const monthStart = sql`date_trunc('month', now() at time zone 'Asia/Kuala_Lumpur') at time zone 'Asia/Kuala_Lumpur'`;
export async function usageThisMonth(tx: Tx, workspaceId: string) {
  const rows = await tx
    .select({ kind: usageEvent.kind, quantity: sql<number>`sum(${usageEvent.quantity})::int`, credits: sql<number>`sum(${usageEvent.credits})::int` })
    .from(usageEvent)
    .where(and(eq(usageEvent.workspaceId, workspaceId), sql`${usageEvent.createdAt} >= ${monthStart}`))
    .groupBy(usageEvent.kind)
    .orderBy(usageEvent.kind);
  return { rows, creditsUsed: rows.reduce((n, r) => n + r.credits, 0) };
}
export async function recordUsage(tx: Tx, workspaceId: string, usage: { kind: string; quantity: number; credits: number; key: string }[]) {
  if (usage.length) await tx.insert(usageEvent).values(usage.map(({ key, ...u }) => ({ ...u, workspaceId, idempotencyKey: key }))).onConflictDoNothing();
}
