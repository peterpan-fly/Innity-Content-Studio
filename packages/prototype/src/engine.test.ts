import { describe, expect, test } from "vitest";
import { APPROVAL_RULES, DEFAULT_POLICY, type ApprovalRules } from "@ics/schemas";
import { specs } from "@ics/platform-specs";
import { BRANDS, PEOPLE, findClaims, findIssues, lift, mergeBlocks, needsNumber, planCost, productOf, publishBlockers, run, seedWorkspace, slotsFor, textFields, wordCount, type Command, type Context, type State } from "./index.ts";

const now = new Date("2026-12-27T04:00:00Z");
const seed = (slug: string) => seedWorkspace(BRANDS.find((b) => b.slug === slug)!, now, { approver: PEOPLE[2]!, maker: "Aina" });
let n = 0;
const ctx = (over: Partial<Context> = {}): Context => ({ workspaceId: "w", slug: "s", now, newId: (p) => `${p}-${++n}`, creditsLeft: 1000, suspended: false, needsVerifiedDomain: false, actor: { id: "u", name: "Ann", permissions: ["view", "edit", "approve", "publish", "admin"] }, ...over });
const go = (s: State, cmd: Command, c?: Partial<Context>) => run(s, cmd, ctx(c));
const waiting = (s: State, channel?: string) => Object.values(s.variant).find((v) => v.status === "needs_review" && !v.issues.some((i) => i.severity === "block") && (!channel || v.channel === channel))!;
const approve = (s: State, id: string) => go(s, { type: "variant.approve", items: [{ variantId: id, contentHash: s.variant[id]!.contentHash }] });

describe("sample data", () => {
  test.each(BRANDS.map((b) => b.slug))("AD-01 %s: every generated text fits its platform", (slug) => {
    const s = seed(slug);
    expect(Object.values(s.variant).flatMap((v) => v.issues.filter((i) => i.code === "limit"))).toEqual([]);
    expect(Object.values(s.variant).length).toBeGreaterThan(20);
  });
  test.each(BRANDS.map((b) => b.slug))("AEO-02 %s: every prompt has one outcome", (slug) => {
    const prompts = Object.values(seed(slug).unit).filter((u) => u.kind === "prompt");
    expect(prompts.every((u) => u.promptOutcome?.reason)).toBe(true);
  });
  test("AEO-04 answers are 40 to 80 words", () => {
    for (const b of BRANDS) for (const c of b.campaigns) for (const u of c.units) if (u.brief?.answer) expect(wordCount(u.brief.answer), u.name).toSatisfy((x: number) => x >= 40 && x <= 80);
  });
  test("SOC-01 posts for two platforms are not the same text", () => {
    const s = seed("iroro");
    const texts = Object.values(s.variant).filter((v) => v.packId === "pack-uia1" && v.content.type === "post").map((v) => JSON.stringify(textFields(v.content)));
    expect(new Set(texts).size).toBe(texts.length);
  });
});

describe("approval", () => {
  test("INV-1 an edit voids the approval and stops publishing", () => {
    let s = seed("iroro");
    const id = waiting(s, "landing_page").id;
    s = approve(s, id).state;
    expect(publishBlockers(s, s.variant[id]!)).toEqual([]);
    s = go(s, { type: "variant.edit", variantId: id, path: ["blocks", "hero", "headline"], value: "Something new" }).state;
    expect(s.variant[id]!.status).toBe("needs_review");
    expect(() => go(s, { type: "page.publish", variantId: id })).toThrow(/hasn't been approved/);
  });
  test("REV-04 approving an old version is skipped", () => {
    const s = seed("iroro");
    const id = waiting(s).id;
    expect(go(s, { type: "variant.approve", items: [{ variantId: id, contentHash: "old" }] }).result).toMatchObject({ approved: 0, skipped: [{ variantId: id }] });
  });
  test("REV-02 bulk approve leaves out blocked items and lists them", () => {
    const s = seed("flavettes");
    const list = Object.values(s.variant).filter((v) => v.status === "needs_review");
    const r = go(s, { type: "variant.approve", items: list.map((v) => ({ variantId: v.id, contentHash: v.contentHash })) }).result as { approved: number; skipped: unknown[] };
    expect(r.skipped).toHaveLength(2);
    expect(r.approved).toBe(list.length - 2);
  });
  test("ACC-04 a role without approval can't approve", () => {
    const s = seed("iroro");
    expect(() => run(s, { type: "variant.approve", items: [{ variantId: waiting(s).id, contentHash: "" }] }, ctx({ actor: { id: "o", name: "Op", permissions: ["view", "edit", "publish"] } }))).toThrow(/can't approve/);
  });
  test("a regulated brand can't publish without its advertising number", () => {
    let s = seed("flavettes");
    const id = waiting(s, "landing_page").id;
    s = approve(s, id).state;
    expect(() => go(s, { type: "page.publish", variantId: id })).toThrow(/KKLIU/);
    s = go(s, { type: "variant.regulatory", variantId: id, value: "KKLIU 0001/2026" }).state;
    expect(go(s, { type: "page.publish", variantId: id }).state.variant[id]!.status).toBe("live");
  });
  test("a brand in any other industry never hears about advertising numbers", () => {
    const s = seed("iroro");
    const page = waiting(s, "landing_page");
    for (const kind of [undefined, "supplement", "cosmetic"] as const) {
      productOf(s, s.unit[page.signalUnitId]!).kind = kind;
      expect(needsNumber(s, page)).toBe(false);
    }
  });
  test("a health-looking website waits for a person's answer, and either answer settles it", () => {
    const s = seed("iroro");
    const page = waiting(s, "landing_page");
    const ready = approve(s, page.id).state;
    ready.brand.brand!.adApproval.asked = true;
    expect(publishBlockers(ready, ready.variant[page.id]!)[0]).toMatch(/needs to say/);
    expect(publishBlockers(go(ready, { type: "brand.regulated", required: false }).state, ready.variant[page.id]!)).toEqual([]);
    const yes = go(ready, { type: "brand.regulated", required: true }).state;
    expect(yes.brand.brand!.adApproval).toMatchObject({ required: true, asked: false, decided: true });
  });
  test("inside a regulated brand, only the kinds in Innity's rules need a number, and a product with no kind does", () => {
    const s = seed("champs");
    const page = waiting(s, "landing_page");
    const product = productOf(s, s.unit[page.signalUnitId]!);
    const rules = (over: Partial<ApprovalRules>) => { s.policy.policy = { ...DEFAULT_POLICY, approval: { ...APPROVAL_RULES, ...over } }; };
    expect(needsNumber(s, page)).toBe(true);
    product.kind = "supplement";
    expect(needsNumber(s, page)).toBe(true);
    product.kind = "cosmetic";
    expect(needsNumber(s, page)).toBe(false);
    product.kind = undefined;
    rules({ content: ["ads"] });
    expect(needsNumber(s, page)).toBe(false);
    rules({ format: "KKLIU-####" });
    const done = approve(s, page.id).state;
    expect(() => go(done, { type: "variant.regulatory", variantId: page.id, value: "KKLIU 0001/2026" })).toThrow(/KKLIU-1234/);
    expect(go(done, { type: "variant.regulatory", variantId: page.id, value: "KKLIU-0001" }).state.variant[page.id]!.regulatoryRef).toBeDefined();
  });
});

describe("evidence and checks", () => {
  test("INV-3 a number without a source blocks approval, and one with a source doesn't", () => {
    const s = seed("flavettes");
    const post = (caption: string) => ({ type: "post" as const, format: "image" as const, caption, hashtags: [], disclosure: { ai: true, commercial: true } });
    expect(findClaims(s, post("Vitamin C 1000mg in each tablet"))).toEqual([{ text: "1000mg", evidenceId: "f4" }]);
    expect(findClaims(s, post("Loved by 90% of women. Number one!")).every((c) => c.evidenceId === null)).toBe(true);
  });
  test("BRAND-04 a banned word blocks", () => {
    let s = seed("champs");
    const id = waiting(s, "facebook").id;
    s = go(s, { type: "variant.edit", variantId: id, path: ["caption"], value: "Makes kids smarter" }).state;
    expect(findIssues(s, s.variant[id]!, now)).toContainEqual(expect.objectContaining({ code: "banned_word", severity: "block" }));
  });
  test("INV-6 two prices in one pack block", () => {
    let s = seed("champs");
    const [a, b] = Object.values(s.variant).filter((v) => v.packId === "pack-uca3" && v.content.type !== "page");
    const path = (v: typeof a) => (v!.content.type === "ad" ? ["fields", Object.keys(v!.content.fields)[0]!] : ["caption"]);
    s = go(s, { type: "variant.edit", variantId: a!.id, path: path(a), value: "Now RM 35.90" }).state;
    s = go(s, { type: "variant.edit", variantId: b!.id, path: path(b), value: "Only RM 20" }).state;
    expect(s.variant[b!.id]!.issues.map((i) => i.code)).toContain("promise");
  });
  test("BRAND-02 evidence without a source can't be saved", async () => {
    const { Command } = await import("./commands.ts");
    expect(Command.safeParse({ type: "evidence.save", evidence: { type: "stat", statement: "x", quote: "y" } }).success).toBe(false);
  });
});

describe("pages", () => {
  test("INV-5 locked blocks can't be changed, and base layout changes reach every variant", () => {
    let s = seed("iroro");
    const v = waiting(s, "landing_page");
    expect(() => go(s, { type: "variant.edit", variantId: v.id, path: ["blocks", "legal", "text"], value: "x" })).toThrow(/locked/);
    s = go(s, { type: "base.move", basePageId: "base", blockId: "steps", by: -1 }).state;
    if (v.content.type !== "page") throw new Error();
    expect(mergeBlocks(s.base_page.base!, v.content.blocks).map((b) => b.id).slice(0, 4)).toEqual(["hero", "benefits", "steps", "proof"]);
  });
  test("editing can't reach object internals", () => {
    const s = seed("iroro");
    expect(() => go(s, { type: "variant.edit", variantId: waiting(s, "landing_page").id, path: ["blocks", "hero", "__proto__", "x"], value: "x" })).toThrow();
  });
  test("REV-05 unpublish falls back to the original page, and rollback restores", () => {
    let s = seed("iroro");
    const slug = Object.keys(s.published)[0]!;
    const live = s.published[slug]!.contentHash;
    s = go(s, { type: "page.unpublish", slug }).state;
    expect(s.published[slug]).toMatchObject({ fallback: true, indexing: "noindex" });
    expect(s.published[slug]!.blocks[0]!.data.headline).toBe(s.base_page.base!.blocks[0]!.data.headline);
    s = go(s, { type: "page.rollback", slug }).state;
    expect(s.published[slug]).toMatchObject({ fallback: false, contentHash: live });
  });
  test("PAGE-09 ad pages are never indexed", () => {
    for (const b of BRANDS) for (const v of Object.values(seed(b.slug).variant)) if (v.content.type === "page" && v.content.purpose !== "answer") expect(v.content.indexing).toBe("noindex");
  });
  test("ACC-11 self-service needs a verified domain for an indexed page", () => {
    let s = seed("iroro");
    const v = Object.values(s.variant).find((x) => x.content.type === "page" && x.content.indexing === "index" && x.status === "needs_review")!;
    s = approve(s, v.id).state;
    expect(() => go(s, { type: "page.publish", variantId: v.id }, { needsVerifiedDomain: true })).toThrow(/domain/);
  });
});

describe("prompts", () => {
  test("AEO-03 a near-duplicate can't get its own page", () => {
    const s = seed("flavettes");
    expect(s.unit.ufp4!.promptOutcome).toMatchObject({ type: "section", targetPageId: "ufp1" });
    expect(() => go(s, { type: "prompt.set_outcome", unitId: "ufp4", outcome: "own_page" })).toThrow();
    expect(() => go(s, { type: "prompt.allow_indexing", unitId: "ufp4", allowed: true })).toThrow();
  });
  test("SIG-02 a thousand prompts import and exact duplicates merge", () => {
    const text = ["prompt,volume", ...Array.from({ length: 1000 }, (_, i) => `question ${i} topic${i * 7},10`), "Question 5 topic35,1"].join("\n");
    expect(go(seed("iroro"), { type: "signals.import", campaignId: "cip", source: "prompts", text }).result).toMatchObject({ added: 1000, merged: 1 });
  });
});

describe("campaigns", () => {
  test("SIG-01 an ad export keeps its hierarchy and lists bad rows", () => {
    const r = go(seed("eyeglo"), { type: "signals.import", campaignId: "cya", source: "ads", platform: "google", text: 'Campaign,Ad group,Keyword,Headline\nRaya,"Dry eyes, long drive",driving eye drops,"Say ""hi"""\nRaya,,x,y' });
    expect(r.result).toMatchObject({ added: 3, problems: ["Row 3 has no ad group, so it was left out."] });
    const g = Object.values(r.state.unit).find((u) => u.name === "Dry eyes, long drive")!;
    expect(g).toMatchObject({ rawText: 'Say "hi"', kind: "ad_group", productId: "moist" });
    expect(r.state.unit[g.parentId!]!.name).toBe("Raya");
  });
  test("SIG-03 a brief with gaps asks instead of guessing", () => {
    const r = go(seed("iroro"), { type: "signals.import", campaignId: "cib", source: "brief", text: "Goal: more serum sales" });
    expect(r.state.campaign.cib!.questions.map((q) => q.field)).toEqual(["audience", "offer"]);
    expect(() => go(r.state, { type: "plan.build", campaignId: "cib", channels: ["landing_page"] })).toThrow(/questions/);
  });
  test("PLAN-01, 02 and 05: needs a plan, stays in budget and samples five first", () => {
    let s = seed("iroro");
    s = go(s, { type: "campaign.create", name: "Big", goal: "g", input: "ads" }).state;
    const id = Object.values(s.campaign).find((c) => c.name === "Big")!.id;
    s = go(s, { type: "signals.import", campaignId: id, source: "accounts", text: "account\nAlpha\nBravo\nCharlie\nDelta\nEcho\nFoxtrot\nGolf" }).state;
    s = go(s, { type: "plan.build", campaignId: id, channels: ["landing_page", "meta_ads"] }).state;
    expect(() => go(s, { type: "plan.generate", campaignId: id, scope: "samples" })).toThrow(/Accept the plan/);
    s = go(s, { type: "plan.accept", campaignId: id }).state;
    expect(planCost(s, s.campaign[id]!)).toEqual({ units: 7, outputs: 14, credits: 77 });
    expect(() => go(s, { type: "plan.generate", campaignId: id, scope: "samples" }, { creditsLeft: 10 })).toThrow(/credits/);
    expect(() => go(s, { type: "plan.generate", campaignId: id, scope: "rest" })).toThrow(/samples/);
    const r = go(s, { type: "plan.generate", campaignId: id, scope: "samples" });
    expect(r.state.run[r.effects.runs[0]!]!.items).toHaveLength(10);
  });
  test("PLAN-04 near-identical ad groups share one page", () => {
    let s = seed("eyeglo");
    s = go(s, { type: "signals.import", campaignId: "cya", source: "ads", text: "Campaign,Ad group\nX,Eye drops for the dry eyes" }).state;
    s = go(s, { type: "plan.build", campaignId: "cya", channels: ["landing_page"] }).state;
    expect(s.campaign.cya!.plan.merges).toHaveLength(1);
  });
  test("AD-08 ads wait for their landing page, and exports leave them out", () => {
    let s = seed("iroro");
    const ad = Object.values(s.variant).find((v) => v.channel === "meta_ads" && v.packId === "pack-uia3")!;
    expect(publishBlockers(s, ad)).toContain("Its landing page isn't live yet.");
    const r = go(s, { type: "export.create", campaignId: "cia", channel: "meta_ads" });
    expect(Object.values(r.state.export)[0]).toMatchObject({ count: 6, skipped: 6 });
    expect(slotsFor("meta_ads")).toBe(3);
    s = r.state;
    expect(Object.values(s.export)[0]!.files[0]!.text).toContain("Paused");
  });
  test("XHS-04 no more than three notes a week", () => {
    let s = seed("iroro");
    let refused = 0;
    for (const v of Object.values(s.variant).filter((x) => x.channel === "xhs")) {
      if (v.status === "needs_review") s = approve(s, v.id).state;
      try { s = go(s, { type: "post.schedule", variantId: v.id, at: now.toISOString() }).state; } catch { refused++; }
    }
    expect(refused).toBeGreaterThan(0);
  });
});

describe("measurement", () => {
  test("MEAS-01 no lift is shown until both arms have enough data", () => {
    expect(lift({ sessions: 999, conversions: 60 }, { sessions: 5000, conversions: 300 }, 1000, 25)).toEqual({ enough: false });
    const r = lift({ sessions: 1840, conversions: 61 }, { sessions: 1865, conversions: 88 }, 1000, 25);
    if (!r.enough) throw new Error();
    expect(r.lift).toBeCloseTo(42.3, 0);
    expect(r.low).toBeGreaterThan(0);
    expect(r.high).toBeGreaterThan(r.lift);
  });
});
test("PLAT-01 every platform limit has a source", () => {
  for (const s of Object.values(specs)) expect(s.source_url).toMatch(/^https:/);
});
