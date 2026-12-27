import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { sql } from "drizzle-orm";
import { StoreKeys, openStore, seal, unseal } from "@ics/commerce";
import { createCore, createJobHandlers } from "@ics/core";
import { safeSend } from "@ics/crawler";
import { createAppDb, createOwnerDb, createWorkerDb, enterWorkspace } from "@ics/db";
import { createWorker } from "@ics/jobs";
import { EMPTY_ITEM, PEOPLE, listingId, workspaceIdOf, type SalesChannel } from "@ics/prototype";
import { urls } from "./database.ts";

const owner = createOwnerDb(urls.owner);
const app = createAppDb(urls.app);
const workerDb = createWorkerDb(urls.worker);
const [farah, aina] = PEOPLE.map((p) => p.id) as [string, string];
const daniel = PEOPLE.find((p) => p.platformRole === "platform_admin")!.id;
const SECRET = "a-test-secret-that-is-long-enough-0123";

interface Asked { method: string; path: string; auth?: string; body: string }
/** Acts as both stores. It answers from what it holds, so sending twice shows up. */
async function fakeStore() {
  const asked: Asked[] = [];
  const woo: Record<string, unknown>[] = [
    { id: 7, type: "simple", name: "Coffee &amp; cup", sku: "W-7", permalink: "https://s.example/7", description: "<p>From the store</p>", short_description: "", regular_price: "25.00", sale_price: "", stock_quantity: 4, stock_status: "instock", images: [], categories: [], parent_id: 0 },
    { id: 8, type: "variable", name: "Shirt", sku: "W-8", permalink: "", description: "", short_description: "", regular_price: "", sale_price: "", stock_quantity: null, stock_status: "instock", images: [], categories: [], parent_id: 0 },
  ];
  const shop: { id: string; sku: string; input: Record<string, unknown> }[] = [];
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const url = new URL(req.url!, "http://x");
      asked.push({ method: req.method!, path: url.pathname + url.search, auth: (req.headers.authorization ?? req.headers["x-shopify-access-token"]) as string | undefined, body });
      const answer = (data: unknown, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
      if (url.pathname === "/moved") return void res.writeHead(302, { location: "http://169.254.169.254/" }).end();
      if (url.pathname === "/admin/oauth/access_token") return void (body.includes("right-secret") ? answer({ access_token: "tok", expires_in: 86399 }) : answer({ error: "no" }, 400));
      if (url.pathname.endsWith("/graphql.json")) {
        const { query, variables } = JSON.parse(body) as { query: string; variables: { q?: string; input?: { variants: { sku: string }[] }; product?: { id: string } } };
        if (query.includes("shop {")) return void answer({ data: { shop: { name: "Kopi Store" } } });
        if (query.includes("Find")) return void answer({ data: { productVariants: { nodes: shop.filter((p) => variables.q!.includes(p.sku)).map((p) => ({ sku: p.sku, product: { id: p.id, variantsCount: { count: 1 } } })) } } });
        if (query.includes("productSet")) { const id = `gid://shopify/Product/${shop.length + 1}`; shop.push({ id, sku: variables.input!.variants[0]!.sku, input: variables.input! }); return void answer({ data: { productSet: { product: { id }, userErrors: [] } } }); }
        return void answer({ data: { productUpdate: { product: { id: variables.product!.id }, userErrors: [] } } });
      }
      if (url.pathname === "/wp-json/wc/v3/products") {
        if (req.headers.authorization !== `Basic ${Buffer.from("ck_right_key:cs_right_key").toString("base64")}`) return void answer({ message: "no" }, 401);
        if (req.method === "POST") { const made = { id: 100 + woo.length, parent_id: 0, permalink: "", short_description: "", sale_price: "", stock_quantity: null, stock_status: "instock", categories: [], ...(JSON.parse(body) as object) }; woo.push(made); return void answer(made, 201); }
        const sku = url.searchParams.get("sku");
        return void answer(sku ? woo.filter((p) => p.sku === sku) : woo);
      }
      const id = Number(url.pathname.split("/").pop());
      const found = woo.find((p) => p.id === id);
      return void (found && req.method === "PUT" ? answer(Object.assign(found, JSON.parse(body))) : answer({}, 404));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const host = `127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { asked, woo, shop, options: { origin: `http://${host}`, limits: { allowPrivate: [host] } }, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

let store: Awaited<ReturnType<typeof fakeStore>>;
let core: ReturnType<typeof createCore>;
let ws: string;
const kumar = PEOPLE[3]!.id;
const go = async <T = unknown>(cmd: object, who = kumar) => (await core.command(who, ws, cmd)).result as T;
const state = async () => (await core.workspace(kumar, ws)).state;
const work = async () => { const w = createWorker(workerDb, createJobHandlers({ model: null, storeSecret: SECRET, stores: store.options })); while (await w.runOnce()); };
const WOO = { channel: "woocommerce", site: "https://shop.kopi.example", consumerKey: "ck_right_key", consumerSecret: "cs_right_key" };
const SHOPIFY = { channel: "shopify", shop: "kopi.myshopify.com", clientId: "client-id-1", clientSecret: "right-secret" };

beforeAll(async () => {
  await owner.pool.query("delete from job");
  store = await fakeStore();
  core = createCore({ db: app, inviteSecret: "x", baseUrl: "", storeSecret: SECRET, stores: store.options });
  const made = (await core.account(daniel, { type: "client.create", organisation: "Kopi Sdn Bhd", brand: "Kopi", website: "https://kopi.example", serviceMode: "managed", ownerEmail: "x@kopi.example" })) as { workspaceId: string };
  ws = made.workspaceId;
  await owner.pool.query("insert into workspace_membership (workspace_id, user_id, role) values ($1,$2,'workspace_admin')", [ws, kumar]);
  await core.account(daniel, { type: "staff.assign", workspaceId: ws, userId: aina });
});
afterAll(async () => {
  await owner.pool.query("delete from workspace where id = $1", [ws]).catch(() => {});
  await Promise.all([store.close(), owner.close(), app.close(), workerDb.close()]);
});

async function ready(sku: string, channel: SalesChannel, over = {}) {
  const { id } = await go<{ id: string }>({ type: "product.save", item: { ...EMPTY_ITEM, sku, name: `Drip bags ${sku}`, brand: "Kopi", description: "Ground coffee in a paper filter that sits on a cup.", price: 2990, stock: 3, link: "https://kopi.example/d", images: ["https://kopi.example/d.jpg"], ...over } });
  await go({ type: "listing.make", ids: [id], channels: [channel] });
  const l = (await state()).listing[listingId(id, channel)]!;
  expect(await go({ type: "listing.approve", items: [{ id: l.id, contentHash: l.contentHash }] })).toMatchObject({ approved: 1 });
  return id;
}

describe("a real client's own store", () => {
  test("only a client admin connects it, wrong keys are refused, and keys never come back", async () => {
    await expect(core.connectStore(aina, ws, WOO)).rejects.toMatchObject({ code: "forbidden" });
    await expect(core.connectStore(PEOPLE[5]!.id, ws, WOO)).rejects.toMatchObject({ code: "not_found" });
    await expect(core.connectStore(kumar, ws, { ...WOO, consumerSecret: "cs_wrong_key" })).rejects.toThrow(/didn't accept these keys/);
    expect((await state()).shop.woocommerce).toBeUndefined();
    await core.connectStore(kumar, ws, WOO);
    expect(await core.connectStore(kumar, ws, SHOPIFY)).toEqual({ account: "Kopi Store" });
    const all = JSON.stringify(await core.workspace(kumar, ws));
    expect(all).not.toMatch(/cs_right_key|right-secret|v1\./);
    const { rows } = await owner.pool.query("select sealed from store_key where workspace_id = $1", [ws]);
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toMatch(/right/);
    await expect(app.asUser(kumar, async (tx) => (await enterWorkspace(tx, ws), tx.execute(sql`select sealed from store_key`)))).rejects.toThrow();
  });

  test("WooCommerce: new products are drafts, a second send updates, and price and stock are left alone", async () => {
    const id = await ready("W-1", "woocommerce");
    await go({ type: "shop.send", channel: "woocommerce" });
    await expect(go({ type: "shop.send", channel: "woocommerce" })).rejects.toThrow(/already being updated/);
    await work();
    expect(store.woo.filter((p) => p.sku === "W-1")).toEqual([expect.objectContaining({ status: "draft", regular_price: "29.90" })]);
    let l = (await state()).listing[listingId(id, "woocommerce")]!;
    expect(l.sent).toMatchObject({ contentHash: l.contentHash, externalId: expect.any(String) });
    await go({ type: "listing.edit", id: l.id, title: "Drip bags W-1, new words", description: l.description });
    await expect(go({ type: "shop.send", channel: "woocommerce" })).rejects.toThrow(/approval/);
    l = (await state()).listing[l.id]!;
    await go({ type: "listing.approve", items: [{ id: l.id, contentHash: l.contentHash }] });
    await go({ type: "shop.send", channel: "woocommerce" });
    await work();
    expect(store.woo.filter((p) => p.sku === "W-1")).toHaveLength(1);
    const put = store.asked.filter((a) => a.method === "PUT").at(-1)!;
    expect(Object.keys(JSON.parse(put.body)).sort()).toEqual(["description", "name"]);
  });

  test("something edited after the button was pressed doesn't go out", async () => {
    const id = await ready("W-2", "woocommerce");
    await go({ type: "shop.send", channel: "woocommerce" });
    const l = (await state()).listing[listingId(id, "woocommerce")]!;
    await go({ type: "listing.edit", id: l.id, title: "Unapproved words", description: l.description });
    await work();
    expect(JSON.stringify(store.woo)).not.toContain("W-2");
    expect(Object.values((await state()).sync).flatMap((s) => s.items).find((i) => i.itemId === id)).toMatchObject({ status: "failed", message: expect.stringMatching(/changed/) });
  });

  test("bringing products in adds new ones", async () => {
    await go({ type: "shop.pull", channel: "woocommerce" });
    await work();
    const s = await state();
    expect(Object.values(s.item).find((i) => i.sku === "W-7")).toMatchObject({ name: "Coffee & cup", description: "From the store", price: 2500, stock: 4, from: "WooCommerce" });
    expect(Object.values(s.item).some((i) => i.sku === "W-8")).toBe(false);
  });

  test("Shopify: a draft is made once, then updated", async () => {
    const id = await ready("S-1", "shopify", { gtin: "4006381333931" });
    await go({ type: "shop.send", channel: "shopify" });
    await work();
    expect(store.shop).toHaveLength(1);
    expect(store.shop[0]!.input).toMatchObject({ status: "DRAFT", variants: [{ sku: "S-1", price: "29.90", barcodes: [{ value: "4006381333931" }] }] });
    const l = (await state()).listing[listingId(id, "shopify")]!;
    await go({ type: "listing.edit", id: l.id, title: "Drip bags, again", description: l.description });
    const next = (await state()).listing[l.id]!;
    await go({ type: "listing.approve", items: [{ id: l.id, contentHash: next.contentHash }] });
    await go({ type: "shop.send", channel: "shopify" });
    await work();
    expect(store.shop).toHaveLength(1);
    expect(JSON.parse(store.asked.at(-1)!.body).variables.product).toEqual({ id: "gid://shopify/Product/1", title: "Drip bags, again", descriptionHtml: expect.any(String) });
  });

  test("disconnecting deletes the keys and stops what was waiting", async () => {
    await ready("W-3", "woocommerce");
    await go({ type: "shop.send", channel: "woocommerce" });
    await core.disconnectStore(kumar, ws, "woocommerce");
    await work();
    expect((await owner.pool.query("select 1 from store_key where workspace_id = $1 and channel = 'woocommerce'", [ws])).rowCount).toBe(0);
    expect(JSON.stringify(store.woo)).not.toContain("W-3");
    expect(Object.values((await state()).sync).some((s) => s.status === "failed" && /no longer connected/.test(s.note ?? ""))).toBe(true);
  });
});

test("a feed opens only with its whole address, and never while empty", async () => {
  const slug = (await core.workspace(kumar, ws)).summary.slug;
  await ready("G-1", "google_merchant");
  await go({ type: "shop.connect", channel: "google_merchant", connected: true });
  const { token } = (await state()).feed.google_merchant!;
  expect(await core.publicFeed(slug, "google_merchant", token)).toBeNull();
  await go({ type: "shop.send", channel: "google_merchant" });
  expect((await core.publicFeed(slug, "google_merchant", token))!.text).toContain("G-1");
  for (const [a, b, c] of [[slug, "google_merchant", "wrong"], [slug, "meta_catalog", token], ["iroro", "google_merchant", token]] as const) expect(await core.publicFeed(a, b, c)).toBeNull();
});

test("a demo client never reaches a real store", async () => {
  const before = store.asked.length;
  const demo = workspaceIdOf("iroro");
  await expect(core.connectStore(kumar, demo, WOO)).rejects.toThrow(/demo client/);
  await core.command(farah, demo, { type: "shop.pull", channel: "shopify" });
  expect((await owner.pool.query("select 1 from job where workspace_id = $1 and type = 'sync'", [demo])).rowCount).toBe(0);
  expect(store.asked).toHaveLength(before);
});

describe("safety of store requests", () => {
  test("private addresses, plain http and redirects are refused", async () => {
    await expect(safeSend("https://127.0.0.1/", { method: "GET" })).rejects.toThrow();
    await expect(safeSend("https://localhost/", { method: "GET" })).rejects.toThrow();
    await expect(safeSend("http://shop.example.com/", { method: "GET" })).rejects.toThrow(/https/);
    await expect(safeSend(`${store.options.origin}/moved`, { method: "GET" }, store.options.limits)).rejects.toThrow(/another address/);
  });
  test("a Shopify address must be a Shopify address", () => {
    for (const shop of ["evil.com", "a.myshopify.com.evil.com", "evil.com/x.myshopify.com"]) expect(StoreKeys.safeParse({ ...SHOPIFY, shop }).success, shop).toBe(false);
    expect(StoreKeys.parse({ ...SHOPIFY, shop: "https://Kopi.myshopify.com/admin" })).toMatchObject({ shop: "kopi.myshopify.com" });
  });
  test("sealed keys open only for their own brand and channel", () => {
    const s = seal(SECRET, "a:shopify", { k: 1 });
    expect(unseal(SECRET, "a:shopify", s)).toEqual({ k: 1 });
    expect(() => unseal(SECRET, "b:shopify", s)).toThrow();
  });
  test("both stores can be opened", () => expect([WOO, SHOPIFY].map((k) => typeof openStore(StoreKeys.parse(k)).send)).toEqual(["function", "function"]));
});
