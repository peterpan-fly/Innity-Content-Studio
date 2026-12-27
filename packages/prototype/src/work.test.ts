import { describe, expect, test } from "vitest";
import { BRANDS, PEOPLE, STEPS, cards, isApproved, isLate, mergeBlocks, publishBlockers, run, seedWorkspace, stepOf, type Command, type Context, type State } from "./index.ts";

const now = new Date("2026-12-27T04:00:00Z");
const seed = (slug: string) => seedWorkspace(BRANDS.find((b) => b.slug === slug)!, now, { approver: PEOPLE[2]!, maker: "Aina Rahman" });
let n = 0;
const ctx = (over: Partial<Context> = {}): Context => ({ workspaceId: "w", slug: "s", now, newId: (p) => `${p}x${++n}`, creditsLeft: 1000, suspended: false, needsVerifiedDomain: false, actor: { id: "u", name: "Ann", permissions: ["view", "edit", "approve", "publish", "admin"] }, ...over });
const go = (s: State, cmd: Command, c?: Partial<Context>) => run(s, cmd, ctx(c));
const pick = (s: State, channel: string, step = "approve") => Object.values(s.variant).find((v) => v.channel === channel && stepOf(s, v) === step)!;
const item = (s: State, id: string) => ({ variantId: id, contentHash: s.variant[id]!.contentHash });

describe("workflow", () => {
  test.each(BRANDS.map((b) => b.slug))("%s: every pack stands at the earliest step of its outputs", (slug) => {
    const s = seed(slug);
    const list = cards(s);
    expect(list.length).toBeGreaterThan(5);
    for (const c of list) for (const v of c.all) expect(STEPS.indexOf(stepOf(s, v)!)).toBeGreaterThanOrEqual(STEPS.indexOf(c.step));
  });
  test("with the internal check on, nothing is approved before it, and an edit voids it", () => {
    let s = seed("champs");
    const id = pick(s, "facebook", "check").id;
    expect(go(s, { type: "variant.approve", items: [item(s, id)] }).result).toMatchObject({ approved: 0, skipped: [{ reason: expect.stringMatching(/internal check/) }] });
    s = go(s, { type: "workflow.check", items: [item(s, id)] }).state;
    expect(stepOf(s, s.variant[id]!)).toBe("approve");
    expect(isApproved(s, s.variant[id]!)).toBe(false);
    expect(go(s, { type: "variant.approve", items: [item(s, id)] }).result).toMatchObject({ approved: 1 });
    s = go(s, { type: "variant.edit", variantId: id, path: ["caption"], value: "Something else" }).state;
    expect(stepOf(s, s.variant[id]!)).toBe("check");
  });
  test("a viewer or approver can't pass the internal check, and only an admin changes the workflow", () => {
    const s = seed("champs");
    const id = pick(s, "facebook", "check").id;
    const as = (...permissions: ("view" | "edit" | "approve" | "publish")[]) => ({ actor: { id: "x", name: "X", permissions } });
    expect(() => go(s, { type: "workflow.check", items: [item(s, id)] }, as("view", "approve", "publish"))).toThrow(/can't do this/);
    expect(() => go(s, { type: "workflow.update", changes: { internalCheck: false } }, as("view", "edit"))).toThrow(/admin/);
  });
  test("owners and due dates: a past date is late until the pack is out, and accepting a plan fills them in", () => {
    let s = seed("iroro");
    const unitId = cards(s).find((c) => c.step === "approve")!.unitId;
    s = go(s, { type: "task.set", unitIds: [unitId], due: "2026-12-26" }).state;
    const card = cards(s).find((c) => c.unitId === unitId)!;
    expect(isLate(card, "2026-12-27")).toBe(true);
    expect(isLate({ ...card, step: "out" }, "2026-12-27")).toBe(false);
    s = go(s, { type: "workflow.update", changes: { ownerId: "me", dueDays: 3 } }).state;
    const c = Object.values(s.campaign).find((x) => !x.plan.accepted)!;
    s = go(s, { type: "plan.build", campaignId: c.id, channels: ["x"] }).state;
    s = go(s, { type: "plan.accept", campaignId: c.id }).state;
    expect(s.task[s.campaign[c.id]!.plan.units[0]!]).toMatchObject({ assigneeId: "me", due: "2026-12-30" });
  });
  test("only what failed is tried again, once", () => {
    const s = seed("flavettes");
    const r = go(s, { type: "run.retry", runId: "r0" });
    expect(r.state.run[r.effects.runs[0]!]!.items).toHaveLength(1);
    expect(() => go(r.state, { type: "run.retry", runId: "r0" })).toThrow(/another try/);
    expect(() => go(s, { type: "run.retry", runId: "r0" }, { creditsLeft: 0 })).toThrow(/credits/);
  });
  test("one output can be asked for, but not outside a plan or twice", () => {
    const s = seed("iroro");
    const have = pick(s, "x") ?? Object.values(s.variant)[0]!;
    expect(() => go(s, { type: "output.request", unitId: have.signalUnitId, channel: have.channel })).toThrow(/already has/);
    expect(go(s, { type: "output.request", unitId: have.signalUnitId, channel: "linkedin" }).effects.runs).toHaveLength(1);
    const outside = Object.values(s.campaign).find((c) => !c.plan.accepted)!;
    const u = Object.values(s.unit).find((x) => x.campaignId === outside.id)!;
    expect(() => go(s, { type: "output.request", unitId: u.id, channel: "x" })).toThrow(/plan/);
  });
});

describe("studios", () => {
  test("INV-1 list, picture and section edits all void the approval", () => {
    const brands = BRANDS.map((b) => seed(b.slug));
    const edits: [string, (id: string) => Command][] = [
      ["instagram", (id) => ({ type: "variant.list", variantId: id, path: ["slides"], op: "move", index: 0, to: 1 })],
      ["meta_ads", (id) => ({ type: "variant.design", variantId: id, design: { background: "deep" } })],
      ["landing_page", (id) => ({ type: "variant.list", variantId: id, path: ["blocks", "benefits", "items"], op: "add", index: 0 })],
    ];
    for (const [channel, edit] of edits) {
      const base = brands.find((s) => pick(s, channel))!;
      const id = pick(base, channel).id;
      const approved = go(base, { type: "variant.approve", items: [item(base, id)] }).state;
      const s = go(approved, edit(id)).state;
      expect(s.variant[id]!.status, channel).toBe("needs_review");
      expect(publishBlockers(s, s.variant[id]!), channel).toContain("This exact version hasn't been approved.");
    }
  });
  test("INV-1 an edit to the original page sends approved pages back to review, and live pages keep what was approved", () => {
    let s = seed("iroro");
    const live = Object.values(s.published)[0]!;
    const before = structuredClone(live.blocks);
    s = go(s, { type: "base.edit", basePageId: "base", blockId: "steps", data: { title: "A new title for everyone" } }).state;
    // This page shows its own steps, but the title comes from the original.
    const v = s.variant[live.variantId]!;
    expect(v.status).toBe("needs_review");
    expect(() => go(s, { type: "page.publish", variantId: v.id })).toThrow(/hasn't been approved/);
    expect(s.published[live.id]!.blocks).toEqual(before);
  });
  test("locking a section that changes nothing visible keeps approvals", () => {
    const s = seed("iroro");
    const live = Object.values(s.published)[0]!;
    expect(go(s, { type: "base.lock", basePageId: "base", blockId: "faq", locked: true }).state.variant[live.variantId]!.status).toBe("live");
  });
  test("sections can be added and removed, but not the opening or the legal text", () => {
    let s = seed("iroro");
    const v = pick(s, "landing_page");
    const r = go(s, { type: "base.add_block", basePageId: "base", block: "proof", after: "hero" });
    s = r.state;
    const id = (r.result as { blockId: string }).blockId;
    if (v.content.type !== "page") throw new Error();
    expect(mergeBlocks(s.base_page.base!, v.content.blocks)[1]!.id).toBe(id);
    expect(go(s, { type: "base.remove_block", basePageId: "base", blockId: id }).state.base_page.base!.blocks).toHaveLength(s.base_page.base!.blocks.length - 1);
    expect(() => go(s, { type: "base.remove_block", basePageId: "base", blockId: "hero" })).toThrow(/opening/);
  });
  test("INV-3 a claim on the picture or on the original page needs a source too", () => {
    let s = seed("iroro");
    const ad = pick(s, "meta_ads").id;
    s = go(s, { type: "variant.design", variantId: ad, design: { text: "Loved by 90% of women" } }).state;
    expect(s.variant[ad]!.issues.map((i) => i.code)).toContain("unsupported_claim");
    const page = pick(s, "landing_page").id;
    s = go(s, { type: "base.edit", basePageId: "base", blockId: "steps", data: { title: "The No. 1 routine" } }).state;
    expect(s.variant[page]!.issues.map((i) => i.code)).toContain("unsupported_claim");
  });
  test("AD-01 lists stay inside the platform's limits", () => {
    let s = seed("flavettes");
    const ad = Object.values(s.variant).find((v) => v.channel === "google_ads" && v.content.type === "ad" && [v.content.fields.headlines].flat().length === 3);
    const id = (ad ?? Object.values(s.variant).find((v) => v.channel === "google_ads")!).id;
    const count = () => { const c = s.variant[id]!.content; return c.type === "ad" ? [c.fields.headlines].flat().length : 0; };
    while (count() > 3) s = go(s, { type: "variant.list", variantId: id, path: ["fields", "headlines"], op: "remove", index: 0 }).state;
    expect(() => go(s, { type: "variant.list", variantId: id, path: ["fields", "headlines"], op: "remove", index: 0 })).toThrow(/at least 3/);
    while (count() < 15) s = go(s, { type: "variant.list", variantId: id, path: ["fields", "headlines"], op: "add", index: 99 }).state;
    expect(() => go(s, { type: "variant.list", variantId: id, path: ["fields", "headlines"], op: "add", index: 0 })).toThrow(/15 at most/);
  });
  test("a copy starts without its original's approval, and a page can't be copied", () => {
    let s = seed("iroro");
    const id = pick(s, "meta_ads").id;
    s = go(s, { type: "variant.approve", items: [item(s, id)] }).state;
    const r = go(s, { type: "variant.duplicate", variantId: id });
    const copy = r.state.variant[(r.result as { variantId: string }).variantId]!;
    expect(copy.status).toBe("needs_review");
    expect(isApproved(r.state, copy)).toBe(false);
    expect(() => go(s, { type: "variant.duplicate", variantId: pick(s, "landing_page").id })).toThrow(/one landing page/);
  });
  test("a live page can't be archived, and an edit can't break the shape of an output", () => {
    const s = seed("iroro");
    expect(() => go(s, { type: "variant.archive", variantId: Object.values(s.published)[0]!.variantId, archived: true })).toThrow(/Unpublish/);
    const id = pick(s, "meta_ads").id;
    expect(() => go(s, { type: "variant.edit", variantId: id, path: ["design"], value: "red" })).toThrow(/doesn't fit/);
    expect(() => go(s, { type: "variant.edit", variantId: id, path: ["fields", "headline"], value: 5 })).toThrow(/doesn't fit/);
    expect(() => go(s, { type: "variant.list", variantId: id, path: ["fields", "constructor"], op: "add", index: 0 })).toThrow(/can't be edited/);
  });
});
