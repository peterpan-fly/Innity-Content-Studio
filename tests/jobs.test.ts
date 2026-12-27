import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { createAppDb, createOwnerDb, createWorkerDb, enterWorkspace } from "@ics/db";
import { createCore, createJobHandlers } from "@ics/core";
import { createWorker, decide, enqueue, type Handler } from "@ics/jobs";
import { PEOPLE, workspaceIdOf } from "@ics/prototype";
import { urls } from "./database.ts";

const owner = createOwnerDb(urls.owner);
const app = createAppDb(urls.app);
const workerDb = createWorkerDb(urls.worker);
const farah = PEOPLE[0]!.id;
const ws = workspaceIdOf("flavettes");
afterAll(() => Promise.all([owner.close(), app.close(), workerDb.close()]));
beforeEach(() => owner.pool.query("delete from job"));

const add = (key: string) => app.asUser(farah, async (tx) => (await enterWorkspace(tx, ws), enqueue(tx, { workspaceId: ws, type: "t", input: {}, key, createdBy: farah })));
const status = async (id: string) => (await owner.pool.query("select status, attempts, error, output from job where id = $1", [id])).rows[0];
const worker = (h: Handler, leaseSeconds = 60) => createWorker(workerDb, { t: h }, { leaseSeconds, retryMs: 0 });

describe("durable jobs", () => {
  test("INV-10 the same key adds one job", async () => {
    expect((await add("k")).id).toBe((await add("k")).id);
  });
  test("a retry doesn't repeat finished steps", async () => {
    const j = await add("retry");
    let first = 0;
    let tries = 0;
    const w = worker(async (_i, { step }) => {
      await step("one", async () => ++first);
      if (++tries === 1) throw new Error("network");
      return "ok";
    });
    await w.runOnce();
    expect(await status(j.id)).toMatchObject({ status: "queued", error: "network" });
    await w.runOnce();
    expect(await status(j.id)).toMatchObject({ status: "succeeded", output: "ok" });
    expect(first).toBe(1);
  });
  test("it stops after three attempts", async () => {
    const j = await add("fail");
    const w = worker(async () => { throw new Error("no"); });
    for (let i = 0; i < 5; i++) await w.runOnce();
    expect(await status(j.id)).toMatchObject({ status: "failed", attempts: 3 });
  });
  test("it waits for a person, then carries on", async () => {
    const j = await add("wait");
    const w = worker(async (_i, { waitForPerson }) => waitForPerson("go-ahead"));
    await w.runOnce();
    expect(await status(j.id)).toMatchObject({ status: "waiting" });
    expect(await w.runOnce()).toBe(false);
    const answer = () => app.asUser(farah, async (tx) => (await enterWorkspace(tx, ws), decide(tx, { jobId: j.id, step: "go-ahead", decision: "yes", userId: farah })));
    expect(await answer()).toBe(true);
    expect(await answer()).toBe(false);
    await w.runOnce();
    expect(await status(j.id)).toMatchObject({ status: "succeeded", output: "yes" });
  });
  test("a second worker takes over a dead one, and the first can't finish it", async () => {
    const j = await add("lease");
    let release!: () => void;
    const slow = worker(async () => { await new Promise<void>((r) => (release = r)); return "late"; }, 0).runOnce();
    await expect.poll(() => typeof release).toBe("function");
    await worker(async () => "second").runOnce();
    release();
    await slow;
    expect(await status(j.id)).toMatchObject({ status: "succeeded", output: "second" });
  });
  test("generation runs in the background, records usage once and respects the credit limit", async () => {
    const core = createCore({ db: app, inviteSecret: "x", baseUrl: "" });
    const go = (cmd: object, key?: string) => core.command(farah, ws, cmd, key);
    // This one is about starting a run by hand. tests/live.test.ts covers what starts by itself.
    await go({ type: "workflow.update", changes: { auto: false, pictures: false } });
    await go({ type: "plan.build", campaignId: "cfw", channels: ["landing_page", "linkedin"] });
    await go({ type: "plan.accept", campaignId: "cfw" });
    const before = (await core.workspace(farah, ws)).account.creditsUsed;
    const generate = { type: "plan.generate", campaignId: "cfw", scope: "samples" };
    // The same request twice with one key starts one run.
    expect(await go(generate, "gen-1")).toEqual(await go(generate, "gen-1"));
    await expect(go({ ...generate, scope: "rest" }, "gen-1")).rejects.toMatchObject({ code: "conflict" });
    await createWorker(workerDb, createJobHandlers({ model: null })).runOnce();
    const after = await core.workspace(farah, ws);
    expect(Object.values(after.state.variant).filter((v) => v.campaignId === "cfw")).toHaveLength(4);
    expect(after.account.creditsUsed - before).toBe(14);
    await owner.pool.query("update workspace set monthly_credits = 1 where id = $1", [ws]);
    await go({ type: "plan.build", campaignId: "cfw", channels: ["landing_page", "linkedin", "facebook"] });
    await go({ type: "plan.accept", campaignId: "cfw" });
    await expect(go(generate)).rejects.toMatchObject({ code: "limit" });
    await owner.pool.query("update workspace set monthly_credits = 2000 where id = $1", [ws]);
    await go({ type: "workflow.update", changes: { auto: true, pictures: true } });
  });
});
