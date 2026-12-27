import { beforeEach, describe, expect, test } from "vitest";
import { BRANDS, PEOPLE, imageOf, planCost, run, seedWorkspace, withoutPicture, type Command, type Context, type State } from "./index.ts";

const now = new Date("2026-12-27T04:00:00Z");
let n = 0;
let s: State;
const ctx = (over: Partial<Context> = {}): Context => ({ workspaceId: "w", slug: "iroro", now, newId: (p) => `${p}${++n}`, creditsLeft: 5000, suspended: false, needsVerifiedDomain: false, canWrite: true, canDraw: true, actor: { id: "me", name: "Me", permissions: ["view", "edit", "approve", "publish", "admin"] }, ...over });
const system = { actor: { id: null, name: "Content Studio", permissions: ["edit"] } } satisfies Partial<Context>;
const go = (cmd: Command, over: Partial<Context> = {}) => { const r = run(s, cmd, ctx(over)); s = r.state; return r; };
function plan(groups: number, channels: Extract<Command, { type: "plan.build" }>["channels"]) {
  const id = (go({ type: "campaign.create", name: "New", goal: "Sales", input: "Ad export" }).result as { campaignId: string }).campaignId;
  const names = ["Swimmers", "New mothers", "Office workers", "Cyclists", "Students", "Travellers", "Gardeners"].slice(0, groups);
  go({ type: "signals.import", campaignId: id, source: "ads", platform: "meta", text: `Ad group,Headline\n${names.map((x) => `${x},Hello`).join("\n")}` });
  go({ type: "plan.build", campaignId: id, channels });
  return id;
}
const finish = (runId: string) => { for (;;) { const r = go({ type: "run.advance", runId }, system); if ((r.result as { done: boolean }).done) return r.effects.pictures; } };
beforeEach(() => { s = seedWorkspace(BRANDS.at(-1)!, now, { approver: PEOPLE[3]!, maker: "Kumar" }); });

describe("work that starts by itself", () => {
  test("accepting a plan starts it, and five samples still come first in a large one", () => {
    const small = go({ type: "plan.accept", campaignId: plan(1, ["landing_page", "meta_ads"]) });
    expect(small.effects.runs).toHaveLength(1);
    const big = go({ type: "plan.accept", campaignId: plan(7, ["landing_page"]) });
    expect(s.run[big.effects.runs[0]!]).toMatchObject({ scope: "samples", items: { length: 5 } });
  });
  test("without a service or credits it waits and says why, and it stays off when the brand says so", () => {
    const id = plan(1, ["landing_page"]);
    go({ type: "plan.accept", campaignId: id }, { canWrite: false });
    expect(s.campaign[id]!.plan.waiting).toMatch(/No AI service/);
    go({ type: "plan.resume", campaignId: id }, { ...system, creditsLeft: 1 });
    expect(s.campaign[id]!.plan.waiting).toMatch(/credits/);
    expect(() => go({ type: "plan.resume", campaignId: id })).toThrow(/background worker/);
    expect(go({ type: "plan.resume", campaignId: id }, system).effects.runs).toHaveLength(1);
    expect(s.campaign[id]!.plan.waiting).toBeUndefined();
    go({ type: "workflow.update", changes: { auto: false } });
    expect(go({ type: "plan.accept", campaignId: plan(1, ["x"]) }).effects.runs).toEqual([]);
  });
});

describe("pictures", () => {
  test("the price of a plan includes them, and a finished run asks for one each", () => {
    const id = plan(1, ["landing_page", "meta_ads", "google_ads", "x"]);
    const c = s.campaign[id]!;
    // One page and three Meta ads have room for a picture, at 2 credits each.
    expect(planCost(s, c, true).credits - planCost(s, c).credits).toBe(8);
    const pictures = finish(go({ type: "plan.accept", campaignId: id }).effects.runs[0]!);
    expect(pictures).toHaveLength(4);
    const done = go({ type: "picture.advance", pictureIds: pictures }, system);
    expect(done.effects.usage.reduce((x, u) => x + u.credits, 0)).toBe(8);
    const mine = Object.values(s.variant).filter((v) => v.campaignId === id);
    expect(mine.filter((v) => imageOf(s, v))).toHaveLength(4);
    expect(withoutPicture(s, now).filter((v) => v.campaignId === id)).toEqual([]);
    expect(mine.every((v) => v.status === "needs_review")).toBe(true);
  });
  test("INV-1: a new picture sends an approved output back to review, but one made by itself leaves it alone", () => {
    const id = plan(1, ["facebook"]);
    const pictures = finish(go({ type: "plan.accept", campaignId: id }).effects.runs[0]!);
    const v = () => Object.values(s.variant).find((x) => x.campaignId === id)!;
    const approve = () => go({ type: "variant.approve", items: [{ variantId: v().id, contentHash: v().contentHash }] });
    expect(approve().result).toMatchObject({ approved: 1 });
    go({ type: "picture.advance", pictureIds: pictures }, system);
    expect(v().status).toBe("approved");
    expect(imageOf(s, v())).toBeUndefined();
    const asked = go({ type: "picture.make", variantIds: [v().id] }).effects.pictures;
    go({ type: "picture.advance", pictureIds: asked }, system);
    expect(v().status).toBe("needs_review");
    expect(imageOf(s, v())!.id).toBe(asked[0]);
    approve();
    go({ type: "picture.describe", variantId: v().id, alt: "Hair in the wind" });
    expect(v().status).toBe("needs_review");
    // Words nobody sees on the screen are checked too.
    go({ type: "picture.describe", variantId: v().id, alt: "The number one shampoo" });
    expect(v().issues.map((i) => i.code)).toContain("unsupported_claim");
    go({ type: "picture.remove", variantId: v().id });
    expect(imageOf(s, v())).toBeUndefined();
  });
  test("filling the gaps in a campaign leaves out what has been approved", () => {
    const v = withoutPicture(s, now)[0]!;
    v.status = "approved";
    expect(withoutPicture(s, now).map((x) => x.id)).not.toContain(v.id);
  });
  test("they reach the published page, and a real client never gets a simulated one", () => {
    const id = plan(1, ["landing_page"]);
    const pictures = finish(go({ type: "plan.accept", campaignId: id }).effects.runs[0]!);
    expect(() => go({ type: "picture.advance", pictureIds: pictures }, { ...system, live: true })).toThrow(/simulated/);
    go({ type: "picture.advance", pictureIds: pictures }, system);
    const v = Object.values(s.variant).find((x) => x.campaignId === id)!;
    go({ type: "variant.approve", items: [{ variantId: v.id, contentHash: v.contentHash }] });
    go({ type: "page.publish", variantId: v.id });
    expect(Object.values(s.published).find((p) => p.variantId === v.id)!.blocks.find((b) => b.type === "hero")!.data.image!.id).toBe(pictures[0]);
  });
  test("they need a service, credits and a place to show", () => {
    const v = withoutPicture(s, now)[0]!;
    expect(() => go({ type: "picture.make", variantIds: [v.id] }, { canDraw: false })).toThrow(/No picture service/);
    expect(() => go({ type: "picture.make", variantIds: [v.id] }, { creditsLeft: 1 })).toThrow(/credits/);
    const text = Object.values(s.variant).find((x) => x.channel === "tiktok" || x.channel === "google_ads" || x.channel === "tiktok_ads");
    if (text) expect(() => go({ type: "picture.make", variantIds: [text.id] })).toThrow(/no place/);
    go({ type: "workflow.update", changes: { pictures: false } });
    expect(finish(go({ type: "plan.accept", campaignId: plan(1, ["facebook"]) }).effects.runs[0]!)).toEqual([]);
  });
});
