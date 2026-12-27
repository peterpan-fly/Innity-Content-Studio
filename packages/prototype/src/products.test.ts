import { describe, expect, test } from "vitest";
import { BRANDS, EMPTY_ITEM, PEOPLE, blankState, feedText, importProducts, isGtin, listingId, listingStage, readMoney, run, seedWorkspace, type Command, type Context, type State } from "./index.ts";

const all = ["view", "edit", "approve", "publish", "admin"] as unknown as Context["actor"]["permissions"];
function setup(regulated = false, live = false) {
  let n = 0;
  const ctx: Context = { workspaceId: "w", slug: "shop", now: new Date("2026-12-27T04:00:00Z"), newId: (p) => `${p}${++n}`, creditsLeft: 100, suspended: false, needsVerifiedDomain: false, live, actor: { id: "u1", name: "Tester", permissions: all } };
  let state: State = blankState({ id: "w", name: "Kopi", website: "https://kopi.example" }, ctx.now);
  state.brand.brand!.adApproval.required = regulated;
  const go = <T = unknown>(cmd: Command, over: Partial<Context> = {}) => { const r = run(state, cmd, { ...ctx, ...over }); state = r.state; return { result: r.result as T, effects: r.effects }; };
  const add = (over = {}) => go<{ id: string }>({ type: "product.save", item: { ...EMPTY_ITEM, sku: "K-1", name: "Kopi drip bags", brand: "Kopi", description: "Ground coffee in a paper filter that sits on a cup.", price: 2990, stock: 5, link: "https://kopi.example/drip", images: ["https://kopi.example/drip.jpg"], ...over } }).result.id;
  const listing = (id: string, channel: "shopify" | "google_merchant" | "meta_catalog" = "google_merchant") => state.listing[listingId(id, channel)]!;
  const approve = (id: string, channel?: "shopify" | "google_merchant" | "meta_catalog") => { const l = listing(id, channel); return go<{ approved: number }>({ type: "listing.approve", items: [{ id: l.id, contentHash: l.contentHash }] }).result.approved; };
  return { go, add, listing, approve, get state() { return state; } };
}

describe("importing products", () => {
  test("reads a Shopify export, and keeps words already written here", () => {
    const t = setup();
    t.add({ sku: "K-1", description: "Our own words about this coffee, kept." });
    const csv = 'Handle,Title,Body (HTML),Vendor,Variant SKU,Variant Price,Variant Inventory Qty\ndrip,Drip bags,"<p>From the store</p>",Kopi,K-1,31.50,9\ntin,Coffee tin,"<p>A tin, with ""lid""</p>",Kopi,K-2,45.00,3';
    const { result } = t.go<{ added: number; updated: number; problems: string[] }>({ type: "product.import", text: csv });
    expect(result).toMatchObject({ added: 1, updated: 1, problems: [] });
    const [a, b] = ["K-1", "K-2"].map((sku) => Object.values(t.state.item).find((i) => i.sku === sku)!);
    expect(a).toMatchObject({ name: "Kopi drip bags", description: "Our own words about this coffee, kept.", price: 3150, stock: 9 });
    expect(b).toMatchObject({ name: "Coffee tin", description: 'A tin, with "lid"', price: 4500 });
  });
  test("says which rows it left out", () => {
    const r = importProducts("SKU,Name,Price\n,No code,1.00\nA-1,Good,2.00");
    expect(r.items).toHaveLength(1);
    expect(r.problems).toHaveLength(1);
  });
  test("reads money and checks barcodes", () => {
    expect([readMoney("RM 1,234.50"), readMoney("9.9"), readMoney("abc")]).toEqual([123450, 990, null]);
    expect([isGtin("4006381333931"), isGtin("4006381333932"), isGtin("123")]).toEqual([true, false, false]);
  });
  test("two products can't share a code", () => {
    const t = setup();
    t.add();
    expect(() => t.add({ sku: "k-1" })).toThrow(/already uses/);
  });
});

describe("listings and approval", () => {
  test("approval covers one exact version: words and price reset it, stock doesn't", () => {
    const t = setup();
    const id = t.add();
    t.go({ type: "listing.make", ids: [id], channels: ["google_merchant"] });
    expect(t.approve(id)).toBe(1);
    const item = t.state.item[id]!;
    const { id: _i, status: _s, from: _f, updatedAt: _u, ...fields } = item;
    t.go({ type: "product.save", id, item: { ...fields, stock: 1 } });
    expect(t.listing(id).status).toBe("approved");
    t.go({ type: "product.save", id, item: { ...fields, price: 3500 } });
    expect(t.listing(id).status).toBe("needs_review");
    t.approve(id);
    t.go({ type: "listing.edit", id: t.listing(id).id, title: "Kopi drip coffee bags", description: t.listing(id).description });
    expect(t.listing(id).status).toBe("needs_review");
  });
  test("an old hash can't be approved, and a role without approval can't approve", () => {
    const t = setup();
    const id = t.add();
    t.go({ type: "listing.make", ids: [id], channels: ["shopify"] });
    const { id: lid, contentHash } = t.listing(id, "shopify");
    expect(() => t.go({ type: "listing.approve", items: [{ id: lid, contentHash }] }, { actor: { id: "u2", name: "Maker", permissions: ["view", "edit"] as never } })).toThrow();
    t.go({ type: "listing.edit", id: lid, title: "Another title", description: "Something new to read here." });
    expect(t.go<{ approved: number }>({ type: "listing.approve", items: [{ id: lid, contentHash }] }).result.approved).toBe(0);
  });
  test("unproven claims, offers and missing details block a listing", () => {
    const t = setup();
    const id = t.add({ images: [] });
    t.go({ type: "listing.make", ids: [id], channels: ["google_merchant"] });
    t.go({ type: "listing.edit", id: t.listing(id).id, title: "Best price drip bags", description: "Loved by 95% of people who try it at home every day." });
    const codes = t.listing(id).issues.filter((i) => i.severity === "block").map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(["image", "promo", "unsupported_claim"]));
    expect(t.approve(id)).toBe(0);
  });
  test("a regulated brand needs a registration number, then a KKLIU number for the exact version", () => {
    const t = setup(true);
    const id = t.add();
    t.go({ type: "listing.make", ids: [id], channels: ["google_merchant"] });
    expect(listingStage(t.state, t.listing(id))).toBe("fix");
    const { id: _i, status: _s, from: _f, updatedAt: _u, ...fields } = t.state.item[id]!;
    t.go({ type: "product.save", id, item: { ...fields, registration: "MAL00000001X" } });
    t.approve(id);
    expect(listingStage(t.state, t.listing(id))).toBe("number");
    t.go({ type: "shop.connect", channel: "google_merchant", connected: true });
    expect(() => t.go({ type: "shop.send", channel: "google_merchant" })).toThrow(/No listing is ready/);
    t.go({ type: "listing.regulatory", id: t.listing(id).id, value: "KKLIU 1234/2026" });
    expect(listingStage(t.state, t.listing(id))).toBe("ready");
  });
  test("a snack in the same shop needs neither number", () => {
    const t = setup(true);
    const id = t.add();
    t.go({ type: "listing.make", ids: [id], channels: ["google_merchant"] });
    expect(listingStage(t.state, t.listing(id))).toBe("fix");
    t.go({ type: "product.kind", ids: [id], kind: "food" });
    expect(listingStage(t.state, t.listing(id))).toBe("review");
    t.approve(id);
    expect(listingStage(t.state, t.listing(id))).toBe("ready");
  });
});

describe("feeds and files", () => {
  test("a feed keeps the last approved entry while a listing is being edited", () => {
    const t = setup();
    const id = t.add({ name: "Drip & <brew>" });
    t.go({ type: "listing.make", ids: [id], channels: ["google_merchant"] });
    t.go({ type: "shop.connect", channel: "google_merchant", connected: true });
    expect(() => t.go({ type: "shop.send", channel: "google_merchant" })).toThrow(/approval/);
    t.approve(id);
    t.go({ type: "shop.send", channel: "google_merchant" });
    const xml = feedText("google_merchant", t.state.feed.google_merchant!).text;
    expect(xml).toContain("Drip &amp; &lt;brew&gt;");
    expect(xml).toContain("29.90 MYR");
    const other = t.add({ sku: "K-2", name: "Coffee tin" });
    t.go({ type: "listing.make", ids: [other], channels: ["google_merchant"] });
    t.approve(other);
    t.go({ type: "listing.edit", id: t.listing(id).id, title: "New words nobody approved", description: t.listing(id).description });
    t.go({ type: "shop.send", channel: "google_merchant" });
    const { entries } = t.state.feed.google_merchant!;
    expect(entries.map((e) => e.id).sort()).toEqual(["K-1", "K-2"]);
    expect(JSON.stringify(entries)).not.toContain("nobody approved");
  });
  test("reconnecting a feed changes its address", () => {
    const t = setup();
    t.go({ type: "shop.connect", channel: "meta_catalog", connected: true });
    const first = t.state.feed.meta_catalog!.token;
    t.go({ type: "shop.connect", channel: "meta_catalog", connected: false });
    expect(t.state.feed.meta_catalog).toBeUndefined();
    t.go({ type: "shop.connect", channel: "meta_catalog", connected: true });
    expect(t.state.feed.meta_catalog!.token).not.toBe(first);
  });
  test("a file can't carry a spreadsheet formula", () => {
    const t = setup();
    const id = t.add({ name: "=HYPERLINK(1)" });
    t.go({ type: "listing.make", ids: [id], channels: ["shopify"] });
    t.approve(id, "shopify");
    const { result } = t.go<{ text: string }>({ type: "shop.file", channel: "shopify" });
    expect(result.text).not.toMatch(/(^|,|")=HYPERLINK/m);
  });
  test("a real client's marketplaces are never pretended", () => {
    const t = setup(false, true);
    expect(() => t.go({ type: "shop.connect", channel: "shopee", connected: true })).toThrow(/by file/);
    expect(() => t.go({ type: "shop.connect", channel: "shopify", connected: true })).toThrow(/own keys/);
  });
});

test("every sample brand has products in several states", () => {
  for (const b of BRANDS) {
    const s = seedWorkspace(b, new Date(), { approver: PEOPLE[2]!, maker: "Maker" });
    expect(Object.keys(s.item).length).toBeGreaterThan(2);
    expect(new Set(Object.values(s.listing).map((l) => listingStage(s, l))).size).toBeGreaterThan(2);
  }
});
