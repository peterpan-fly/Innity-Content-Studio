import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { createAppDb, createOwnerDb, createWorkerDb, enterWorkspace } from "@ics/db";
import { createCore } from "@ics/core";
import { PEOPLE, workspaceIdOf } from "@ics/prototype";
import { urls } from "./database.ts";

const owner = createOwnerDb(urls.owner);
const app = createAppDb(urls.app);
const worker = createWorkerDb(urls.worker);
const core = createCore({ db: app, inviteSecret: "test-secret", baseUrl: "http://localhost" });
const [farah, aina, meiling, kumar, daniel, jason] = PEOPLE.map((p) => p.id) as [string, string, string, string, string, string];
const A = workspaceIdOf("iroro");
const B = workspaceIdOf("flavettes");
afterAll(() => Promise.all([owner.close(), app.close(), worker.close()]));

const tables = async () => (await owner.pool.query("select table_name as name from information_schema.columns where table_schema='public' and column_name='workspace_id' order by 1")).rows.map((r) => r.name as string);

describe("NFR-04 tenant isolation", () => {
  beforeAll(async () => {
    // One row for each client in every table, so an empty table can't pass by accident.
    for (const ws of [A, B]) {
      const { rows } = await owner.pool.query("insert into job (workspace_id, type, input, idempotency_key, status) values ($1,'t','{}','iso','succeeded') returning id", [ws]);
      await owner.pool.query("insert into job_step (job_id, workspace_id, name, status) values ($1,$2,'s','done')", [rows[0].id, ws]);
      await owner.pool.query("insert into invitation (workspace_id, email, role, invited_by) values ($1,'x@client.example','approver',$2)", [ws, farah]);
      await owner.pool.query("insert into access_grant (workspace_id, staff_user_id, level, reason, granted_by, revoked_at) values ($1,$2,'view','test',$3, now())", [ws, jason, farah]);
      await owner.pool.query("insert into store_key (workspace_id, channel, sealed) values ($1,'shopify','x')", [ws]);
      await owner.pool.query("insert into picture (workspace_id, id, mime, bytes) values ($1,'g1','image/png','x')", [ws]);
      await owner.pool.query("insert into staff_assignment (workspace_id, user_id) values ($1,$2) on conflict do nothing", [ws, aina]);
    }
  });

  test("every public table has row-level security and a policy", async () => {
    const { rows } = await owner.pool.query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and (not c.relrowsecurity or not exists (select 1 from pg_policy p where p.polrelid = c.oid))`);
    expect(rows).toEqual([]);
  });

  test("M0 exit check: a user in workspace A cannot read any row of workspace B, in any table", async () => {
    const names = await tables();
    expect(names).toContain("workspace_record");
    for (const t of names) {
      const total = await owner.pool.query(`select count(*)::int as n from ${t} where workspace_id = $1`, [B]);
      expect(total.rows[0].n, `${t} has no sample row for B`).toBeGreaterThan(0);
      const seen = async (context: string | null) =>
        app.asUser(kumar, async (tx) => {
          if (context) await enterWorkspace(tx, context);
          return (await tx.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(t)} where workspace_id = ${B}`)).rows[0]!.n;
        });
      expect(await seen(A), t).toBe(0);
      expect(await seen(null), t).toBe(0);
      // Even an app bug that enters the wrong workspace shows nothing.
      expect(await seen(B), t).toBe(0);
    }
  });

  test("a person in both workspaces still sees one at a time", async () => {
    await app.asUser(farah, async (tx) => {
      await enterWorkspace(tx, A);
      const { rows } = await tx.execute<{ workspace_id: string }>(sql`select distinct workspace_id from workspace_record`);
      expect(rows.map((r) => r.workspace_id)).toEqual([A]);
    });
  });

  test("nobody can write into another workspace", async () => {
    await expect(app.asUser(kumar, async (tx) => {
      await enterWorkspace(tx, B);
      await tx.execute(sql`insert into workspace_record (workspace_id, kind, id, data) values (${B}, 'note', 'x', '{}')`);
    })).rejects.toThrow();
    await app.asUser(kumar, async (tx) => {
      await enterWorkspace(tx, B);
      expect((await tx.execute(sql`update workspace_record set data = '{}' where workspace_id = ${B}`)).rowCount).toBe(0);
    });
  });

  test("a picture opens only for its own workspace, and for visitors only on a live page that shows it", async () => {
    await expect(core.picture(kumar, B, "g1")).rejects.toMatchObject({ code: "not_found" });
    await expect(core.picture(kumar, A, "nothing")).rejects.toMatchObject({ code: "not_found" });
    expect((await core.picture(kumar, A, "g1")).mime).toBe("image/png");
    const slug = Object.values((await core.workspace(kumar, A)).state.published).find((p) => !p.fallback)!.id;
    expect(await core.publicPicture("iroro", slug, "g1")).toBeNull();
    await owner.pool.query("update workspace_record set data = jsonb_set(data, '{blocks,0,data,image}', '{\"id\":\"g1\",\"alt\":\"\"}') where workspace_id = $1 and kind = 'published' and id = $2", [A, slug]);
    expect((await core.publicPicture("iroro", slug, "g1"))?.mime).toBe("image/png");
    expect(await core.publicPicture("flavettes", slug, "g1")).toBeNull();
    await expect(app.asUser(kumar, async (tx) => { await enterWorkspace(tx, A); await tx.execute(sql`insert into picture (workspace_id, id, mime, bytes) values (${A}, 'g2', 'image/png', 'x')`); })).rejects.toThrow();
    await owner.pool.query("update workspace_record set data = data #- '{blocks,0,data,image}' where workspace_id = $1 and kind = 'published' and id = $2", [A, slug]);
  });

  test("the worker sees only the workspace of its job", async () => {
    await worker.inWorkspace(A, async (tx) => {
      const { rows } = await tx.execute<{ workspace_id: string }>(sql`select distinct workspace_id from workspace_record`);
      expect(rows.map((r) => r.workspace_id)).toEqual([A]);
    });
  });

  test("the app can't read passwords or sessions", async () => {
    for (const t of ["account", "session", "verification"]) await expect(app.asUser(farah, (tx) => tx.execute(sql`select * from ${sql.identifier(t)}`))).rejects.toThrow();
  });

  test("the audit log can't be changed or erased", async () => {
    for (const q of [sql`delete from audit_log`, sql`update audit_log set detail = ''`]) await expect(app.asUser(farah, async (tx) => (await enterWorkspace(tx, B), tx.execute(q)))).rejects.toThrow();
  });
});

describe("ACC-03 staff access", () => {
  test("M0 exit check: an unassigned operator cannot open either workspace", async () => {
    for (const ws of [A, B]) await expect(core.workspace(jason, ws)).rejects.toMatchObject({ code: "not_found" });
    expect((await core.session(jason)).workspaces).toEqual([]);
  });
  test("an assignment opens managed workspaces only", async () => {
    await expect(core.workspace(aina, A)).rejects.toMatchObject({ code: "not_found" });
    expect((await core.workspace(aina, B)).summary.access).toMatchObject({ via: "assignment", role: "operator" });
  });
  test("each staff visit is in the client's audit log", async () => {
    await core.workspace(aina, B);
    const { account } = await core.workspace(farah, B);
    expect(account.audit).toContainEqual(expect.objectContaining({ action: "workspace.opened", actor: "Aina Rahman", actorIsStaff: true }));
  });
  test("a grant lasts 24 hours by default, is view only, and ends when it is revoked", async () => {
    await core.account(kumar, { type: "grant.create", workspaceId: A, staffEmail: "jason@innity.example", level: "view", reason: "Help with an import" });
    const { summary } = await core.workspace(jason, A);
    const hours = (new Date(summary.access!.expiresAt!).getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(23.9);
    expect(hours).toBeLessThanOrEqual(24);
    await expect(core.command(jason, A, { type: "note.add", text: "hello" })).rejects.toMatchObject({ code: "forbidden" });
    const grant = (await core.workspace(kumar, A)).account.grants.find((g) => !g.revokedAt)!;
    await core.account(kumar, { type: "grant.revoke", workspaceId: A, grantId: grant.id });
    await expect(core.workspace(jason, A)).rejects.toMatchObject({ code: "not_found" });
  });
  test("an expired grant opens nothing", async () => {
    await owner.pool.query("insert into access_grant (workspace_id, staff_user_id, level, reason, granted_by, created_at, expires_at) values ($1,$2,'edit','old',$3, now() - interval '2 days', now() - interval '1 day')", [A, jason, kumar]);
    await expect(core.workspace(jason, A)).rejects.toMatchObject({ code: "not_found" });
  });
  test("a platform admin sees that clients exist but no content", async () => {
    const s = await core.session(daniel);
    expect(s.workspaces).toHaveLength(4);
    expect(s.workspaces.every((w) => w.access === null)).toBe(true);
    await expect(core.workspace(daniel, B)).rejects.toMatchObject({ code: "not_found" });
  });
  test("only a platform admin assigns staff, and never to a self-service client", async () => {
    await expect(core.account(farah, { type: "staff.assign", workspaceId: B, userId: jason })).rejects.toMatchObject({ code: "not_found" });
    await expect(core.account(daniel, { type: "staff.assign", workspaceId: A, userId: jason })).rejects.toMatchObject({ code: "conflict" });
    await expect(app.asUser(aina, (tx) => tx.execute(sql`insert into staff_assignment (workspace_id, user_id) values (${B}, ${jason})`))).rejects.toThrow();
  });
});

describe("ACC-04 and ACC-06 approval and service mode", () => {
  test("an operator can't approve until the client delegates it", async () => {
    const ws = workspaceIdOf("champs");
    const { state } = await core.workspace(aina, ws);
    const v = Object.values(state.variant).find((x) => x.status === "needs_review" && !x.issues.some((i) => i.severity === "block"))!;
    const approve = { type: "variant.approve", items: [{ variantId: v.id, contentHash: v.contentHash }] };
    await expect(core.command(aina, ws, approve)).rejects.toMatchObject({ code: "forbidden" });
    await core.account(farah, { type: "delegation.set", workspaceId: ws, userId: aina, canApprove: true });
    expect(await core.command(aina, ws, approve)).toMatchObject({ result: { approved: 1 } });
  });
  test("switching to self-service ends staff access at once and keeps the content", async () => {
    const ws = workspaceIdOf("eyeglo");
    const before = Object.keys((await core.workspace(farah, ws)).state.variant).length;
    await core.account(farah, { type: "mode.switch", workspaceId: ws, serviceMode: "self_service" });
    await expect(core.workspace(aina, ws)).rejects.toMatchObject({ code: "not_found" });
    expect(Object.keys((await core.workspace(farah, ws)).state.variant)).toHaveLength(before);
    await core.account(farah, { type: "mode.switch", workspaceId: ws, serviceMode: "managed" });
    await expect(core.workspace(aina, ws)).rejects.toMatchObject({ code: "not_found" });
  });
  test("a platform admin can't switch a client's mode in the database either", async () => {
    await expect(app.asUser(daniel, (tx) => tx.execute(sql`update workspace set service_mode = 'managed' where id = ${A}`))).rejects.toThrow();
  });
});

describe("invitations and new clients", () => {
  test("a new client gets an owner invitation that only its email address can use", async () => {
    const made = (await core.account(daniel, { type: "client.create", organisation: "New Co", brand: "Newbrand", website: "https://new.example", serviceMode: "self_service", ownerEmail: "jason@innity.example" })) as { workspaceId: string; invitationId: string };
    const { inviteToken } = await import("@ics/core");
    const token = inviteToken("test-secret", made.invitationId);
    expect(await core.invitation(token)).toMatchObject({ role: "owner", workspace: "Newbrand", hasAccount: true });
    expect(await core.invitation(token.slice(0, -2) + "zz")).toBeNull();
    await expect(core.acceptInvitation(kumar, token)).rejects.toMatchObject({ code: "not_found" });
    await core.acceptInvitation(jason, token);
    await expect(core.acceptInvitation(jason, token)).rejects.toMatchObject({ code: "not_found" });
    expect((await core.workspace(jason, made.workspaceId)).summary.access).toMatchObject({ role: "owner" });
    // The first command also saves the starting profile.
    await core.command(jason, made.workspaceId, { type: "campaign.create", name: "First", goal: "Try it", input: "Brief" });
    expect((await core.workspace(jason, made.workspaceId)).state.brand.brand!.name).toBe("Newbrand");
  });
  test("a client admin can't invite an organisation owner", async () => {
    await expect(app.asUser(kumar, async (tx) => (await enterWorkspace(tx, A), tx.execute(sql`insert into invitation (workspace_id, email, role, invited_by) values (${A}, 'x@x.example', 'owner', ${kumar})`)))).rejects.toThrow();
  });
  test("an approver can't manage people", async () => {
    await expect(core.account(meiling, { type: "member.remove", workspaceId: B, userId: farah })).rejects.toMatchObject({ code: "forbidden" });
  });
});
