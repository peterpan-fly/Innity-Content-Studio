import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { createCore, createJobHandlers } from "@ics/core";
import { createAppDb, createOwnerDb, createWorkerDb } from "@ics/db";
import { createWorker } from "@ics/jobs";
import { PEOPLE, workspaceIdOf } from "@ics/prototype";
import { APPROVAL_RULES, CLIENT_DEFAULTS } from "@ics/schemas";
import { urls } from "./database.ts";
import { startFixtureSite } from "./fixture-site.ts";

const owner = createOwnerDb(urls.owner);
const app = createAppDb(urls.app);
const workerDb = createWorkerDb(urls.worker);
const [farah, aina, , kumar, daniel] = PEOPLE.map((p) => p.id) as [string, string, string, string, string];
const SECRET = "a-test-secret-of-32-characters-or-more";
const PIXEL = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]).toString("base64");
const KEY = "sk-test-0123456789-WXYZ";

/** An AI service of the kind anybody can run: it speaks the chat protocol and checks the key. */
const asked: { path: string; key?: string; body: string }[] = [];
const service = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    asked.push({ path: req.url!, key: req.headers.authorization, body });
    const reply = (status: number, out: unknown) => res.writeHead(status, { "content-type": "application/json", "x-should-retry": "false" }).end(JSON.stringify(out));
    if (req.headers.authorization !== `Bearer ${KEY}`) return reply(401, { error: { message: "wrong key" } });
    if (req.url === "/v1/models") return reply(200, { data: [{ id: "kopi-large" }] });
    if (req.url === "/v1/images/generations") return reply(200, { data: [{ b64_json: PIXEL }] });
    const profile = { evidence: [], tagline: "", tone: "Warm", legalText: null, sellsRegulatedHealthProducts: true, valueProps: [], competitors: [], products: [] };
    reply(200, { model: "kopi-large", choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify(body.includes("connection check") ? { ready: true, word: "kopi" } : profile) } }], usage: { prompt_tokens: 1, completion_tokens: 1 } });
  });
});
let site: Awaited<ReturnType<typeof startFixtureSite>>;
let host = "";
let core: ReturnType<typeof createCore>;
const service1 = () => ({ type: "ai.save", provider: "other", baseUrl: `http://${host}/v1`, model: "kopi-large", key: KEY, acceptAbroad: true });
beforeAll(async () => {
  await new Promise<void>((r) => service.listen(0, "127.0.0.1", r));
  host = `127.0.0.1:${(service.address() as AddressInfo).port}`;
  site = await startFixtureSite();
  core = createCore({ db: app, inviteSecret: "x", baseUrl: "", storeSecret: SECRET, allowPrivate: [host] });
});
// Other files share this database, so nothing may stay behind.
afterAll(async () => {
  await owner.pool.query("delete from platform_setting; delete from platform_log");
  service.close();
  await Promise.all([site.close(), owner.close(), app.close(), workerDb.close()]);
});

describe("who can reach the settings", () => {
  test("only a platform admin. To everyone else they don't exist", async () => {
    for (const who of [farah, aina, kumar]) {
      await expect(core.settings(who)).rejects.toMatchObject({ code: "not_found" });
      for (const cmd of [service1(), { type: "ai.remove" }, { type: "nonsense" }, { type: "approval.save", rules: APPROVAL_RULES }]) await expect(core.changeSettings(who, cmd)).rejects.toMatchObject({ code: "not_found" });
    }
    expect(asked).toHaveLength(0);
  });
  test("the database says the same, even if the app has a bug", async () => {
    await owner.pool.query("insert into platform_setting (key, value, sealed, updated_by) values ('partner:lazada', '{\"id\":\"1\"}', 'sealed', 'x')");
    const count = (who: string) => app.asUser(who, async (tx) => (await tx.execute<{ n: number }>(sql`select count(*)::int as n from platform_setting where key like 'partner%'`)).rows[0]!.n);
    expect([await count(kumar), await count(aina), await count(daniel)]).toEqual([0, 0, 1]);
    await expect(app.asUser(kumar, (tx) => tx.execute(sql`insert into platform_setting (key, value, updated_by) values ('approval', '{}', 'x')`))).rejects.toThrow();
    // Not even a platform admin can read a sealed key through the app.
    await expect(app.asUser(daniel, (tx) => tx.execute(sql`select sealed from platform_setting`))).rejects.toThrow();
    await expect(app.asUser(daniel, (tx) => tx.execute(sql`delete from platform_log`))).rejects.toThrow();
    await owner.pool.query("delete from platform_setting");
  });
});

describe("the AI service", () => {
  test("a wrong key, a private address and an unaccepted country are refused, and nothing is kept", async () => {
    await expect(core.changeSettings(daniel, { ...service1(), key: "sk-the-wrong-key" })).rejects.toMatchObject({ message: expect.stringMatching(/refused the key/) });
    await expect(core.changeSettings(daniel, { ...service1(), acceptAbroad: false })).rejects.toMatchObject({ message: expect.stringMatching(/outside Malaysia/) });
    for (const baseUrl of ["https://169.254.169.254/v1", "http://127.0.0.1:1/v1", "http://ai.example.com/v1", "https://user:pw@ai.example.com/v1"]) await expect(core.changeSettings(daniel, { ...service1(), baseUrl })).rejects.toMatchObject({ code: "invalid" });
    await expect(core.changeSettings(daniel, { ...service1(), provider: "azure" })).rejects.toMatchObject({ code: "invalid" });
    expect((await core.settings(daniel)).ai).toBeNull();
  });
  test("it lists models, tests the choice, keeps the key encrypted and never shows it", async () => {
    expect(await core.changeSettings(daniel, { ...service1(), type: "ai.models" })).toEqual({ models: ["kopi-large"] });
    await core.changeSettings(daniel, service1());
    const view = await core.settings(daniel);
    expect(view.ai).toMatchObject({ provider: "other", model: "kopi-large", keyEnd: "WXYZ", by: "Daniel Wong", broken: false });
    const { rows } = await owner.pool.query("select * from platform_setting");
    for (const x of [view, rows, (await owner.pool.query("select * from platform_log")).rows]) expect(JSON.stringify(x)).not.toContain(KEY);
    expect(view.log[0]).toMatchObject({ by: "Daniel Wong", what: expect.stringMatching(/kopi-large/) });
    await expect(core.changeSettings(daniel, { type: "ai.check" })).resolves.toEqual({ ok: true });
  });
  test("a saved key only ever goes to the address it was saved for", async () => {
    const n = asked.length;
    const { key: _, ...noKey } = service1();
    await expect(core.changeSettings(daniel, { ...noKey, baseUrl: "https://elsewhere.example/v1" })).rejects.toMatchObject({ message: "Enter the API key." });
    await expect(core.changeSettings(daniel, { ...noKey, provider: "openai" })).rejects.toMatchObject({ message: "Enter the API key." });
    expect(asked).toHaveLength(n);
    await core.changeSettings(daniel, noKey);
    expect(asked.at(-1)!.key).toBe(`Bearer ${KEY}`);
  });
  test("real clients use it at once, without a restart, and demo clients never do", async () => {
    const ws = await core.account(daniel, { type: "client.create", organisation: "Settings test", brand: "Settings Kopi", website: site.url, serviceMode: "self_service", ownerEmail: "kumar@iroro.example" }) as { workspaceId: string };
    await owner.pool.query("insert into workspace_membership (workspace_id, user_id, role) values ($1, $2, 'workspace_admin')", [ws.workspaceId, kumar]);
    expect((await core.workspace(kumar, ws.workspaceId)).summary.writing).toBe("real");
    expect((await core.workspace(kumar, workspaceIdOf("iroro"))).summary.writing).toBe("demo");
    await core.command(kumar, ws.workspaceId, { type: "brand.recrawl" });
    const before = asked.length;
    const w = createWorker(workerDb, createJobHandlers({ model: null, storeSecret: SECRET, crawl: { allowPrivate: [site.host, host] } }));
    while (await w.runOnce());
    expect(asked.length).toBe(before + 1);
    const { state } = await core.workspace(kumar, ws.workspaceId);
    expect(Object.values(state.crawl)[0]).toMatchObject({ status: "done", made: { model: "kopi-large" } });
    expect(state.brand.brand!.tone).toBe("Warm");
    // Off for a new client. A health-looking website asks a person, and an answer is never asked again.
    expect(state.brand.brand!.adApproval).toMatchObject({ required: false, asked: true });
    await core.command(kumar, ws.workspaceId, { type: "brand.regulated", required: false });
    await core.command(kumar, ws.workspaceId, { type: "brand.recrawl" });
    while (await w.runOnce());
    expect((await core.workspace(kumar, ws.workspaceId)).state.brand.brand!.adApproval).toMatchObject({ required: false, asked: false });
    // A different server secret makes the key unreadable. AI stops instead of going somewhere else.
    const changed = createCore({ db: app, inviteSecret: "x", baseUrl: "", storeSecret: `${SECRET}2`, model: {} as never });
    expect((await changed.settings(daniel)).ai).toMatchObject({ broken: true });
    expect((await changed.workspace(kumar, ws.workspaceId)).summary.writing).toBe("off");
    await core.changeSettings(daniel, { type: "ai.remove" });
    expect((await core.workspace(kumar, ws.workspaceId)).summary.writing).toBe("off");
    await owner.pool.query("delete from workspace where id = $1", [ws.workspaceId]);
  });
  test("pictures have their own service, which can use the same key and be turned off", async () => {
    await core.changeSettings(daniel, service1());
    // Nobody knows which models an unnamed service draws with, so pictures aren't turned on by themselves.
    expect((await core.settings(daniel)).images).toBeNull();
    const { key: _, ...noKey } = { ...service1(), type: "image.save", model: "kopi-draws" };
    await expect(core.changeSettings(daniel, { ...noKey, provider: "anthropic" })).rejects.toMatchObject({ message: expect.stringMatching(/can't make pictures/) });
    await expect(core.changeSettings(daniel, { ...noKey, acceptAbroad: false })).rejects.toMatchObject({ message: expect.stringMatching(/outside Malaysia/) });
    await core.changeSettings(daniel, noKey);
    expect(asked.at(-1)).toMatchObject({ path: "/v1/images/generations", key: `Bearer ${KEY}` });
    const view = await core.settings(daniel);
    expect(view.images).toMatchObject({ provider: "other", model: "kopi-draws", keyEnd: "WXYZ", broken: false });
    expect(JSON.stringify([view, (await owner.pool.query("select * from platform_setting")).rows])).not.toContain(KEY);
    // The web app can tell that pictures are on, but only a platform admin's request gets the encrypted key.
    const ask = (who: string) => app.asUser(who, async (tx) => (await tx.execute<{ on: string; key: string | null }>(sql`select app.image_setting() as on, app.image_key() as key`)).rows[0]!);
    expect(await ask(kumar)).toEqual({ on: "on", key: null });
    expect((await ask(daniel)).key).toBeTruthy();
    await core.changeSettings(daniel, { type: "image.remove" });
    expect(await core.settings(daniel)).toMatchObject({ images: null, imagesOff: true });
    expect(await ask(kumar)).toEqual({ on: "off", key: null });
    // Off stays off when the AI key is saved again.
    await core.changeSettings(daniel, service1());
    expect(await core.settings(daniel)).toMatchObject({ images: null, imagesOff: true });
    await core.changeSettings(daniel, { type: "ai.remove" });
    await owner.pool.query("delete from platform_setting where key = 'image'");
  });
  test("without a server secret, no key is taken", async () => {
    await expect(createCore({ db: app, inviteSecret: "x", baseUrl: "" }).changeSettings(daniel, service1())).rejects.toMatchObject({ message: expect.stringMatching(/CHANNEL_SECRET_KEY/) });
  });
});

describe("REG-01 KKLIU rules", () => {
  const champs = workspaceIdOf("champs");
  test("asking for fewer numbers needs a name and a date", async () => {
    const less = { ...APPROVAL_RULES, products: APPROVAL_RULES.products.filter((k) => k !== "supplement") };
    await expect(core.changeSettings(daniel, { type: "approval.save", rules: less })).rejects.toMatchObject({ message: expect.stringMatching(/who confirmed/) });
    await core.changeSettings(daniel, { type: "approval.save", rules: { ...less, confirmedBy: "Test adviser", confirmedOn: "2026-12-27" } });
    // Every brand follows it, and it isn't saved with the brand.
    expect((await core.workspace(farah, champs)).state.policy.policy!.approval.products).not.toContain("supplement");
    expect((await owner.pool.query("select 1 from workspace_record where kind = 'policy'")).rowCount).toBe(0);
  });
  test("only a workspace admin says what kind a product is", async () => {
    const { state } = await core.workspace(farah, champs);
    const cmd = { type: "brand.product_kind", productId: state.brand.brand!.products[0]!.id, kind: "cosmetic" };
    await expect(core.command(aina, champs, cmd)).rejects.toMatchObject({ code: "forbidden" });
    await core.command(farah, champs, cmd);
    await core.command(farah, champs, { ...cmd, kind: null });
  });
});

describe("clients and partner accounts", () => {
  test("a new client starts with the defaults, and support access has a limit", async () => {
    await core.changeSettings(daniel, { type: "clients.save", defaults: { ...CLIENT_DEFAULTS, monthlyCredits: 250, xhsPerWeek: 1, internalCheck: true, supportHours: 12, inviteDays: 2 } });
    const { workspaceId } = await core.account(daniel, { type: "client.create", organisation: "Defaults test", brand: "Defaults", website: "https://defaults.example", serviceMode: "self_service", ownerEmail: "x@defaults.example" }) as { workspaceId: string };
    await owner.pool.query("insert into workspace_membership (workspace_id, user_id, role) values ($1, $2, 'workspace_admin')", [workspaceId, kumar]);
    const { summary, state, account } = await core.workspace(kumar, workspaceId);
    expect(summary.monthlyCredits).toBe(250);
    expect(state.settings.settings!.xhsPerWeek).toBe(1);
    expect(state.workflow.workflow!.internalCheck).toBe(true);
    expect((new Date(account.invitations[0]!.expiresAt).getTime() - Date.now()) / 86_400_000).toBeCloseTo(2, 1);
    const grant = { type: "grant.create", workspaceId, staffEmail: "jason@innity.example", level: "view", reason: "Testing", hours: 24 };
    await expect(core.account(kumar, grant)).rejects.toMatchObject({ message: expect.stringMatching(/12 hours at most/) });
    await owner.pool.query("delete from workspace where id = $1", [workspaceId]);
  });
  test("a partner key is encrypted, and a new ID needs its own key", async () => {
    const shopee = { type: "partner.save", channel: "shopee", mode: "live", id: "2001234", key: "partner-key-9999-ABCD" };
    await core.changeSettings(daniel, shopee);
    expect((await core.settings(daniel)).partners).toEqual([expect.objectContaining({ channel: "shopee", id: "2001234", keyEnd: "ABCD" })]);
    expect(JSON.stringify((await owner.pool.query("select * from platform_setting")).rows)).not.toContain(shopee.key);
    await expect(core.changeSettings(daniel, { ...shopee, id: "777", key: undefined })).rejects.toMatchObject({ code: "invalid" });
    await expect(core.changeSettings(daniel, { ...shopee, channel: "tiktok_shop" })).rejects.toMatchObject({ message: "Enter the service ID." });
    await core.changeSettings(daniel, { type: "partner.remove", channel: "shopee" });
    expect((await core.settings(daniel)).partners).toEqual([]);
  });
});
