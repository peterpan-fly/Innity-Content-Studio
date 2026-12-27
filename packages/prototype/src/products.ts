import { AppError, PRODUCT_KINDS, ProductKind, contentHash, type Issue, type Permission } from "@ics/schemas";
import { z } from "zod";
import { SALES_CHANNELS, SalesChannel } from "./channels.ts";
import { findClaims } from "./checks.ts";
import { matchProduct } from "./compose.ts";
import { approvalApplies, checkNumber, isRegulated } from "./approval.ts";
import { feedText, fileFor } from "./product-files.ts";
import { importProducts } from "./product-import.ts";
import type { Context, Effects, FeedEntry, Item, Listing, Shop, State, Sync } from "./types.ts";

// ---- Commands

const text = (max: number) => z.string().trim().min(1).max(max);
const optional = (max: number) => z.string().trim().max(max);
const web = z.union([z.literal(""), z.url({ protocol: /^https$/, error: "Use a full address that starts with https://" })]);
const sen = z.number().int().min(0).max(100_000_000);
export const ItemFields = z.object({
  sku: z.string().trim().regex(/^[\w./ -]{1,50}$/, "A product code can use letters, numbers, spaces, dots, dashes and slashes, up to 50 characters."),
  name: text(150), brand: optional(70), category: optional(120), description: optional(5000), highlights: z.array(text(200)).max(12), howTo: optional(1000), size: optional(60),
  group: optional(80), option: optional(60), price: sen.nullable(), salePrice: sen.nullable(), stock: z.number().int().min(0).max(9_999_999).nullable(),
  gtin: z.string().trim().refine((g) => !g || isGtin(g), "That barcode isn't valid. Check the digits on the pack, or leave it empty."),
  registration: z.string().trim().toUpperCase().refine((r) => !r || REGISTRATION.test(r), "Use the number on the label, such as MAL12345678TC for medicines and supplements or NOT123456789K for cosmetics."),
  link: web, images: z.array(web).max(9),
});
export type ItemFields = z.infer<typeof ItemFields>;
/** NPRA: MAL, eight digits, a category letter and codes. Cosmetics carry a notification number instead. */
export const REGISTRATION = /^(MAL\d{8}[AXNTH][A-Z]*|NOT\d{9}K[A-Z]*)$/;
/** GS1 check digit. */
export function isGtin(g: string) {
  if (!/^(\d{8}|\d{12,14})$/.test(g)) return false;
  const sum = [...g].reverse().slice(1).reduce((n, d, i) => n + Number(d) * (i % 2 ? 1 : 3), 0);
  return (10 - (sum % 10)) % 10 === Number(g.at(-1));
}

const c = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.object({ type: z.literal(type), ...shape });
const ids = z.array(z.string()).min(1).max(500);
export const PRODUCT_COMMANDS = [
  c("product.save", { id: z.string().optional(), item: ItemFields }),
  c("product.archive", { ids, archived: z.boolean() }),
  c("product.kind", { ids, kind: ProductKind.nullable() }),
  c("product.import", { text: z.string().trim().min(1).max(900_000) }),
  c("product.campaign", { ids, name: text(80), goal: text(200), offer: optional(80) }),
  c("listing.make", { ids, channels: z.array(SalesChannel).min(1) }),
  c("listing.edit", { id: z.string(), title: optional(500), description: optional(70_000) }),
  c("listing.rewrite", { id: z.string() }),
  c("listing.approve", { items: z.array(z.object({ id: z.string(), contentHash: z.string() })).min(1).max(500) }),
  c("listing.reject", { id: z.string(), reason: text(500) }),
  c("listing.regulatory", { id: z.string(), value: text(40) }),
  c("shop.connect", { channel: SalesChannel, connected: z.boolean() }),
  c("shop.send", { channel: SalesChannel }),
  c("shop.pull", { channel: SalesChannel }),
  c("shop.file", { channel: SalesChannel }),
] as const;
export type ProductCommand = z.infer<(typeof PRODUCT_COMMANDS)[number]>;
export const PRODUCT_NEEDS = {
  "listing.approve": "approve", "listing.reject": "approve", "shop.connect": "admin", "product.kind": "admin", "shop.send": "publish",
} satisfies Partial<Record<ProductCommand["type"], Permission>>;

// ---- Rules

export const money = (n: number) => `RM ${(n / 100).toLocaleString("en-MY", { minimumFractionDigits: 2 })}`;
export const listingId = (itemId: string, channel: SalesChannel) => `${itemId}:${channel}`;
export const fullName = (i: Item) => [i.name, i.option].filter(Boolean).join(", ");

/** The details a complete product has, and which are missing. */
export function completeness(i: Item) {
  const parts: [string, boolean][] = [
    ["description", i.description.length >= 40], ["category", Boolean(i.category)], ["highlights", i.highlights.length >= 2], ["how to use", Boolean(i.howTo)], ["size", Boolean(i.size)],
    ["price", i.price !== null], ["stock", i.stock !== null], ["picture", i.images.length > 0], ["product page", Boolean(i.link)], ["barcode", Boolean(i.gtin)],
  ];
  const missing = parts.filter(([, ok]) => !ok).map(([n]) => n);
  return { percent: Math.round(((parts.length - missing.length) / parts.length) * 100), missing };
}

const clip = (s: string, max: number) => ([...s].length <= max ? s : [...s].slice(0, max + 1).join("").replace(/[\s,]+\S*$/, "").slice(0, max));
/** A first listing, put together from the product's own details. Nothing is added that they don't say. */
export function composeListing(state: State, i: Item, channel: SalesChannel): { title: string; description: string } {
  const rule = SALES_CHANNELS[channel];
  const brand = i.brand && !i.name.toLowerCase().includes(i.brand.toLowerCase()) ? `${i.brand} ` : "";
  const extra = [i.option, i.size].filter((x) => x && !i.name.toLowerCase().includes(x.toLowerCase()));
  const market = rule.group === "Malaysian marketplaces";
  const long = `${brand}${[i.name, ...extra].join(market ? " " : ", ")}`;
  const title = market && i.category && [...long].length < (rule.title.min ?? 25) ? `${long} ${i.category}` : long;
  const parts = [
    i.description,
    i.highlights.map((h) => `• ${h}`).join("\n"),
    i.howTo && `How to use: ${i.howTo}`,
    state.brand.brand!.disclaimer,
    market && i.registration && `Registration number: ${i.registration}`,
  ];
  return { title: clip(title, rule.title.max), description: clip(parts.filter(Boolean).join("\n\n"), rule.description.max) };
}

/** Every check here runs in code (AGENT-03). */
export function listingIssues(state: State, i: Item, l: Pick<Listing, "channel" | "title" | "description">): Issue[] {
  const out: Issue[] = [];
  const rule = SALES_CHANNELS[l.channel];
  const brand = state.brand.brand!;
  const block = (code: string, message: string) => out.push({ code, severity: "block", message });
  const warn = (code: string, message: string) => out.push({ code, severity: "warn", message });
  for (const [label, value, limit] of [["The title", l.title, rule.title], ["The description", l.description, rule.description]] as const) {
    const n = [...value.trim()].length;
    if (!n) block("empty", `${label} is empty.`);
    else if (n > limit.max) block("limit", `${label} is ${n} characters. The limit is ${limit.max}.`);
    else if (limit.min && n < limit.min) block("limit", `${label} is ${n} characters. It needs at least ${limit.min}.`);
  }
  if (rule.needs.includes("price") && !i.price) block("price", "The product has no price.");
  if (i.salePrice !== null && (!i.price || i.salePrice >= i.price)) block("price", "The sale price must be lower than the normal price.");
  if (rule.needs.includes("image") && !i.images.length) block("image", "The product has no picture.");
  if (rule.needs.includes("link") && !i.link) block("link", "The product has no product page address.");
  if (rule.needs.includes("brand") && !i.brand) block("brand", "The product has no brand.");
  const all = `${l.title}\n${l.description}`;
  for (const word of brand.bannedWords)
    if (new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "iu").test(all)) block("banned_word", `“${word}” is on the brand's banned list.`);
  // Numbers on the product record itself, its registration number included, need no second source. Anything else does (INV-3).
  const own = [i.name, i.size, i.option, i.price !== null ? money(i.price) : "", i.salePrice !== null ? money(i.salePrice) : ""].join(" ").toLowerCase().replace(/[\s,]/g, "");
  for (const claim of findClaims(state, { type: "ad", format: "image", fields: { all: i.registration ? all.replaceAll(i.registration, "") : all }, destination: "/" }))
    if (!claim.evidenceId && !own.includes(claim.text.replace(/[\s,]/g, ""))) block("unsupported_claim", `“${claim.text}” has no source in the evidence library.`);
  if (/\b(free shipping|free delivery|sale|promo|discount|% off|best price|cheap(est)?)\b/i.test(l.title)) block("promo", "Platforms refuse offers in a product title. Use the sale price instead.");
  if (l.title.length > 12 && /[A-Z]/.test(l.title) && l.title === l.title.toUpperCase()) block("capitals", "The title is all in capitals.");
  if (/https?:\/\/|www\./i.test(l.description)) warn("link", "Google, Meta and most marketplaces don't allow links in a description.");
  if (!i.gtin && rule.link === "feed") warn("barcode", "Add the barcode number if the pack has one. It helps the platform match the product.");
  return out;
}

/** The saved checks, and the registration number, which depends on settings that can change at any time. */
export const issuesOf = (state: State, l: Listing): Issue[] => {
  const i = state.item[l.itemId];
  return i && !i.registration && isRegulated(state, i.kind) ? [...l.issues, { code: "registration", severity: "block", message: "The product has no registration number. Health products need the MAL or NOT number from the label." }] : l.issues;
};
export function refreshListing(state: State, l: Listing) {
  const i = state.item[l.itemId]!;
  l.issues = listingIssues(state, i, l);
  // Stock moves all day, so it isn't part of what a person approves. Everything a shopper reads is.
  const { sku, price, salePrice, images, link, registration, gtin, option, size, brand } = i;
  l.contentHash = contentHash({ channel: l.channel, title: l.title, description: l.description, sku, price, salePrice, images, link, registration, gtin, option, size, brand });
  if (l.status === "approved" && l.approval?.contentHash !== l.contentHash) l.status = "needs_review";
  if (l.status === "rejected" && l.approval?.contentHash !== l.contentHash) l.status = "needs_review";
}
const refreshItem = (state: State, itemId: string) => { for (const l of Object.values(state.listing)) if (l.itemId === itemId) refreshListing(state, l); };

/** What still stops a listing from going out. Empty means it can. */
export function listingBlockers(state: State, l: Listing): string[] {
  const rule = state.brand.brand!.adApproval;
  return [
    ...(rule.asked ? [`A workspace admin needs to say whether this brand needs ${rule.label} numbers. The question is in the brand brain.`] : []),
    ...issuesOf(state, l).filter((x) => x.severity === "block").map((x) => x.message),
    ...(l.status !== "approved" || l.approval?.contentHash !== l.contentHash ? ["This exact version hasn't been approved."] : []),
    ...(l.regulatoryRef?.contentHash !== l.contentHash && approvalApplies(state, "listings", state.item[l.itemId]?.kind) ? [`It needs a ${rule.label} number.`] : []),
  ];
}
export type ListingStage = "none" | "fix" | "review" | "rejected" | "number" | "ready" | "sent" | "changed" | "failed";
export function listingStage(state: State, l: Listing | undefined): ListingStage {
  if (!l) return "none";
  if (issuesOf(state, l).some((x) => x.severity === "block")) return "fix";
  if (l.status === "rejected") return "rejected";
  if (l.status !== "approved") return l.sent ? "changed" : "review";
  if (listingBlockers(state, l).length) return "number";
  if (l.problem) return "failed";
  return l.sent?.contentHash === l.contentHash ? "sent" : "ready";
}
export const activeListings = (state: State, channel: SalesChannel) => Object.values(state.listing).filter((l) => l.channel === channel && state.item[l.itemId]?.status === "active");
export const readyListings = (state: State, channel: SalesChannel) => activeListings(state, channel).filter((l) => !listingBlockers(state, l).length);
/** A sync that has run for 20 minutes has died, so it no longer blocks a new one. */
export const syncingNow = (state: State, channel: SalesChannel | null, now: Date) => Object.values(state.sync).find((s) => (!channel || s.channel === channel) && s.status === "running" && now.getTime() - new Date(s.startedAt).getTime() < 20 * 60_000);

// ---- From stores and files into the catalogue

export type Incoming = Partial<ItemFields> & Pick<ItemFields, "sku" | "name">;
/**
 * Adds products, or updates the ones with the same code. A store owns its prices and stock.
 * Words somebody has already written here are never overwritten.
 */
export function mergeItems(state: State, ctx: Pick<Context, "newId" | "now">, incoming: Incoming[], from: string) {
  const bySku = new Map(Object.values(state.item).map((i) => [i.sku.toLowerCase(), i]));
  const at = ctx.now.toISOString();
  let [added, updated] = [0, 0];
  const problems: string[] = [];
  for (const raw of incoming) {
    const parsed = ItemFields.safeParse({ ...EMPTY_ITEM, ...raw, brand: raw.brand || state.brand.brand!.name });
    if (!parsed.success) { problems.push(`${raw.name || raw.sku || "A row with no name"}: ${parsed.error.issues[0]!.message}`); continue; }
    const item = parsed.data;
    const old = bySku.get(item.sku.toLowerCase());
    if (!old) {
      const id = ctx.newId("p");
      const made: Item = { ...item, id, status: "active", from, updatedAt: at };
      state.item[id] = made;
      bySku.set(item.sku.toLowerCase(), made);
      added++;
      continue;
    }
    const next: Record<string, unknown> = {};
    const now = old as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(item)) {
      const empty = v === "" || v === null || (Array.isArray(v) && !v.length);
      const mine = now[k] === "" || now[k] === null || (Array.isArray(now[k]) && !(now[k] as unknown[]).length);
      if (k === "salePrice" ? raw.salePrice !== undefined && v !== now[k] : !empty && v !== now[k] && (mine || k === "price" || k === "stock")) next[k] = v;
    }
    if (!Object.keys(next).length) continue;
    Object.assign(old, next, { updatedAt: at });
    refreshItem(state, old.id);
    updated++;
  }
  refreshFeedStock(state);
  return { added, updated, problems };
}
export const EMPTY_ITEM: ItemFields = { sku: "", name: "", brand: "", category: "", description: "", highlights: [], howTo: "", size: "", group: "", option: "", price: null, salePrice: null, stock: null, gtin: "", registration: "", link: "", images: [] };

// ---- Feeds

const inStock = (i: Item) => i.stock === null || i.stock > 0;
export const entryFor = (i: Item, l: Pick<Listing, "title" | "description">): FeedEntry => ({
  id: i.sku, title: l.title, description: l.description, link: i.link, images: i.images, price: i.price ?? 0, salePrice: i.salePrice, inStock: inStock(i), stock: i.stock, brand: i.brand, gtin: i.gtin, group: i.group, option: i.option, size: i.size, category: i.category, registration: i.registration,
});
/** Stock in a feed follows the catalogue without a new approval. Words and prices wait for one. */
function refreshFeedStock(state: State) {
  for (const f of Object.values(state.feed)) for (const e of f.entries) {
    const i = Object.values(state.item).find((x) => x.sku === e.id);
    if (i) Object.assign(e, { inStock: inStock(i) && i.status === "active", stock: i.stock });
  }
}
export const feedPath = (slug: string, f: { id: string; token: string }) => `/feeds/${slug}/${f.id}/${f.token}`;
export { feedText };

// ---- Applying a command

const get = <T>(record: Record<string, T>, id: string, what: string): T => {
  const found = record[id];
  if (!found) throw new AppError("not_found", `That ${what} no longer exists.`);
  return found;
};
export const shopOf = (state: State, channel: SalesChannel): Shop => state.shop[channel] ?? { id: channel, status: "off", account: "", since: null };

export function isProductCommand(cmd: { type: string }): cmd is ProductCommand {
  return /^(product|listing|shop)\./.test(cmd.type);
}
export function runProduct(state: State, cmd: ProductCommand, ctx: Context, effects: Effects): unknown {
  const at = ctx.now.toISOString();
  const log = (action: string, detail: string) => effects.audit.push({ action, detail });
  const label = (l: Listing) => `${fullName(state.item[l.itemId]!)} on ${SALES_CHANNELS[l.channel].name}`;
  switch (cmd.type) {
    case "product.save": {
      const twin = Object.values(state.item).find((i) => i.sku.toLowerCase() === cmd.item.sku.toLowerCase() && i.id !== cmd.id);
      if (twin) throw new AppError("conflict", `${fullName(twin)} already uses that product code.`);
      const old = cmd.id ? get(state.item, cmd.id, "product") : null;
      const id = old?.id ?? ctx.newId("p");
      state.item[id] = { ...cmd.item, images: cmd.item.images.filter(Boolean), id, status: old?.status ?? "active", from: old?.from ?? "Added by hand", ...(old?.kind && { kind: old.kind }), updatedAt: at };
      refreshItem(state, id);
      refreshFeedStock(state);
      log(old ? "product.updated" : "product.added", fullName(state.item[id]));
      return { id };
    }
    case "product.archive": {
      for (const id of cmd.ids) Object.assign(get(state.item, id, "product"), { status: cmd.archived ? "archived" : "active", updatedAt: at });
      refreshFeedStock(state);
      log(cmd.archived ? "product.archived" : "product.restored", `${cmd.ids.length} ${cmd.ids.length === 1 ? "product" : "products"}`);
      return null;
    }
    case "product.kind": {
      for (const id of cmd.ids) get(state.item, id, "product").kind = cmd.kind ?? undefined;
      log("product.kind", `${cmd.ids.length} ${cmd.ids.length === 1 ? "product" : "products"}: ${cmd.kind ? PRODUCT_KINDS[cmd.kind] : "not set"}`);
      return null;
    }
    case "product.import": {
      const read = importProducts(cmd.text);
      const done = mergeItems(state, ctx, read.items, "File");
      log("product.imported", `${done.added} added, ${done.updated} updated`);
      return { ...done, problems: [...read.problems, ...done.problems] };
    }
    case "product.campaign": {
      const base = Object.values(state.base_page)[0]!;
      const id = ctx.newId("c");
      state.campaign[id] = {
        id, name: cmd.name, goal: cmd.goal, input: "Products", basePageId: base.id, locale: "en-MY", channels: ["landing_page", "meta_ads", "instagram"], offer: cmd.offer || Object.values(state.campaign)[0]?.offer || `Find ${state.brand.brand!.name} near you`,
        plan: { accepted: false, units: [], merges: [], sampled: false }, questions: [], createdAt: at,
      };
      // Each product becomes one signal, so it goes through the same plan, checks and review as everything else.
      for (const itemId of new Set(cmd.ids)) {
        const i = get(state.item, itemId, "product");
        const rawText = [i.description, ...i.highlights].join("\n") || i.name;
        const u = ctx.newId("u");
        state.unit[u] = { id: u, workspaceId: ctx.workspaceId, campaignId: id, kind: "brief_angle", name: fullName(i), rawText, locale: "en-MY", intent: { summary: i.name, stage: "buy" }, status: "active", selected: true, productId: matchProduct(state, `${i.name} ${i.description}`).id };
      }
      log("campaign.created", `${cmd.name}, from ${cmd.ids.length} ${cmd.ids.length === 1 ? "product" : "products"}`);
      return { campaignId: id };
    }

    case "listing.make": {
      let made = 0;
      for (const itemId of new Set(cmd.ids)) for (const channel of new Set(cmd.channels)) {
        const id = listingId(itemId, channel);
        if (state.listing[id]) continue;
        const l: Listing = { id, itemId, channel, ...composeListing(state, get(state.item, itemId, "product"), channel), version: 1, contentHash: "", issues: [], status: "needs_review", updatedAt: at, updatedBy: ctx.actor.name };
        state.listing[id] = l;
        refreshListing(state, l);
        made++;
      }
      log("listing.prepared", `${made} ${made === 1 ? "listing" : "listings"}`);
      return { made };
    }
    case "listing.edit":
    case "listing.rewrite": {
      const l = get(state.listing, cmd.id, "listing");
      const next = cmd.type === "listing.edit" ? { title: cmd.title, description: cmd.description } : composeListing(state, state.item[l.itemId]!, l.channel);
      if (next.title === l.title && next.description === l.description) return null;
      Object.assign(l, next, { version: l.version + 1, status: "needs_review", problem: undefined, updatedAt: at, updatedBy: ctx.actor.name });
      refreshListing(state, l);
      log("listing.edited", `${label(l)}, version ${l.version}`);
      return null;
    }
    case "listing.approve": {
      const skipped: { id: string; reason: string }[] = [];
      let approved = 0;
      for (const { id, contentHash: hash } of cmd.items) {
        const l = get(state.listing, id, "listing");
        refreshListing(state, l);
        const stop = issuesOf(state, l).find((x) => x.severity === "block");
        if (l.contentHash !== hash) skipped.push({ id, reason: "It changed after you opened it." });
        else if (stop) skipped.push({ id, reason: stop.message });
        else if (l.status !== "needs_review") skipped.push({ id, reason: `It is already ${l.status}.` });
        else {
          l.status = "approved";
          l.approval = { contentHash: hash, userId: ctx.actor.id!, by: ctx.actor.name, at };
          approved++;
          log("listing.approved", `${label(l)}, ${hash.slice(0, 10)}`);
        }
      }
      return { approved, skipped };
    }
    case "listing.reject": {
      const l = get(state.listing, cmd.id, "listing");
      l.status = "rejected";
      l.approval = { contentHash: l.contentHash, userId: ctx.actor.id!, by: ctx.actor.name, at, reason: cmd.reason };
      log("listing.rejected", `${label(l)}: ${cmd.reason}`);
      return null;
    }
    case "listing.regulatory": {
      const l = get(state.listing, cmd.id, "listing");
      checkNumber(state, cmd.value);
      if (l.status !== "approved") throw new AppError("conflict", "Get the listing approved first. The number belongs to the final version.");
      l.regulatoryRef = { value: cmd.value, contentHash: l.contentHash };
      log("regulatory.recorded", `${cmd.value}: ${label(l)}`);
      return null;
    }

    case "shop.connect": {
      const rule = SALES_CHANNELS[cmd.channel];
      if (ctx.live && rule.link !== "feed") throw new AppError("conflict", rule.link === "keys" ? "Connect this store with its own keys." : `${rule.name} works by file for now.`);
      const { [cmd.channel]: feed } = state.feed;
      if (cmd.connected) {
        state.shop[cmd.channel] = { id: cmd.channel, status: "on", account: rule.link === "feed" ? "Product feed" : `${state.brand.brand!.name} on ${rule.name}`, since: at };
        // A new address each time, so an old one that leaked stops working.
        if (rule.link === "feed") state.feed[cmd.channel] = { id: cmd.channel, token: contentHash([ctx.newId("f"), ctx.newId("f")]).slice(0, 40), brand: state.brand.brand!.name, site: state.brand.brand!.website, entries: [], publishedAt: null };
      } else {
        state.shop[cmd.channel] = { ...shopOf(state, cmd.channel), status: "off", since: null };
        if (feed) delete state.feed[cmd.channel];
      }
      log(cmd.connected ? "shop.connected" : "shop.disconnected", rule.name);
      return null;
    }
    case "shop.send": {
      const rule = SALES_CHANNELS[cmd.channel];
      if (shopOf(state, cmd.channel).status !== "on") throw new AppError("conflict", rule.link === "file" && ctx.live ? `${rule.name} works by file for now. Download the file instead.` : `Connect ${rule.name} first, or download the file.`);
      if (syncingNow(state, cmd.channel, ctx.now)) throw new AppError("conflict", `${rule.name} is already being updated.`);
      for (const l of activeListings(state, cmd.channel)) refreshListing(state, l);
      const ready = readyListings(state, cmd.channel);
      const todo = rule.link === "feed" ? ready : ready.filter((l) => l.sent?.contentHash !== l.contentHash || l.problem);
      if (!ready.length) throw new AppError("conflict", "No listing is ready to send. Each one needs approval first.");
      if (!todo.length) throw new AppError("conflict", `${rule.name} already has the latest version of every approved listing.`);
      const sync = startSync(state, ctx, cmd.channel, "send", todo.map((l) => ({ itemId: l.itemId, name: fullName(state.item[l.itemId]!), status: "queued" })));
      log("shop.send_started", `${todo.length} to ${rule.name}`);
      if (rule.link === "feed") {
        // The feed is a fixed copy of what was approved, like a published page.
        const feed = state.feed[cmd.channel]!;
        const sending = new Set(ready.map((l) => state.item[l.itemId]!.sku));
        // Platforms delete whatever a feed leaves out. A product being edited keeps its last approved entry.
        const kept = feed.entries.filter((e) => !sending.has(e.id) && activeListings(state, cmd.channel).some((l) => state.item[l.itemId]!.sku === e.id && l.status !== "rejected"));
        Object.assign(feed, { entries: [...ready.map((l) => entryFor(state.item[l.itemId]!, l)), ...kept], publishedAt: at });
      } else if (ctx.live) {
        effects.syncs.push(sync.id);
        return { syncId: sync.id, count: todo.length, waiting: true };
      }
      for (const l of todo) finishSend(state, sync, l.itemId, { ok: true, externalId: rule.link === "feed" ? undefined : `demo-${state.item[l.itemId]!.sku}`, contentHash: l.contentHash }, at);
      return { syncId: sync.id, count: todo.length, waiting: false };
    }
    case "shop.pull": {
      const rule = SALES_CHANNELS[cmd.channel];
      if (rule.link === "feed") throw new AppError("conflict", `${rule.name} reads products from here, so there is nothing to bring in.`);
      if (shopOf(state, cmd.channel).status !== "on") throw new AppError("conflict", `Connect ${rule.name} first, or import a file.`);
      if (syncingNow(state, cmd.channel, ctx.now)) throw new AppError("conflict", `${rule.name} is already being updated.`);
      const sync = startSync(state, ctx, cmd.channel, "bring_in", []);
      if (ctx.live) effects.syncs.push(sync.id);
      else Object.assign(sync, { status: "done", finishedAt: at, note: "Every price and stock level already matched. This is a demo client, so nothing was really read." });
      log("shop.read", rule.name);
      return { syncId: sync.id, waiting: Boolean(ctx.live) };
    }
    case "shop.file": {
      for (const l of activeListings(state, cmd.channel)) refreshListing(state, l);
      const ready = readyListings(state, cmd.channel);
      if (!ready.length) throw new AppError("conflict", "No listing is ready yet. Only approved listings go into a file.");
      log("shop.file_made", `${ready.length} for ${SALES_CHANNELS[cmd.channel].name}`);
      return { ...fileFor(cmd.channel, ready.map((l) => entryFor(state.item[l.itemId]!, l)), { name: state.brand.brand!.name, site: state.brand.brand!.website }), count: ready.length, left: activeListings(state, cmd.channel).length - ready.length };
    }
  }
}

function startSync(state: State, ctx: Context, channel: SalesChannel, direction: Sync["direction"], items: Sync["items"]): Sync {
  const id = ctx.newId("y");
  // The last 30 are enough to explain what happened. The audit log keeps the rest.
  const old = Object.values(state.sync).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(29);
  for (const s of old) delete state.sync[s.id];
  return (state.sync[id] = { id, channel, direction, status: "running", startedAt: ctx.now.toISOString(), by: ctx.actor.name, items });
}
/** Records what a store answered for one product, and closes the sync after the last one. */
export function finishSend(state: State, sync: Sync, itemId: string, r: { ok: true; externalId?: string; note?: string; contentHash: string } | { ok: false; error: string }, at: string) {
  const row = sync.items.find((x) => x.itemId === itemId && x.status === "queued");
  const l = state.listing[listingId(itemId, sync.channel)];
  if (row) Object.assign(row, r.ok ? { status: "done", message: r.note } : { status: "failed", message: r.error });
  if (l && r.ok) { l.sent = { contentHash: r.contentHash, at, externalId: r.externalId }; l.problem = undefined; }
  else if (l && !r.ok) l.problem = r.error;
  if (sync.items.every((x) => x.status !== "queued")) Object.assign(sync, { status: "done", finishedAt: at });
}
