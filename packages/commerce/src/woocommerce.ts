import { CrawlError, safeSend } from "@ics/crawler";
import { plainText, readMoney, toHtml, type Incoming } from "@ics/prototype";
import type { StoreConnector } from "./contract.ts";
import type { ConnectorOptions, StoreKeys } from "./index.ts";
import { read } from "./shopify.ts";

interface WooProduct { id: number; type: string; name: string; sku: string; permalink: string; description: string; short_description: string; regular_price: string; sale_price: string; stock_quantity: number | null; stock_status: string; global_unique_id?: string; images: { src: string }[]; categories: { name: string }[]; parent_id: number }
const PAGE = 50;

/** https://developer.woocommerce.com/docs/apis/rest-api/v3/products/ */
export function woocommerce(keys: Extract<StoreKeys, { channel: "woocommerce" }>, { limits, origin = keys.site }: ConnectorOptions): StoreConnector {
  const authorization = `Basic ${Buffer.from(`${keys.consumerKey}:${keys.consumerSecret}`).toString("base64")}`;
  async function ask<T>(method: "GET" | "POST" | "PUT", path: string, body?: unknown): Promise<T> {
    const r = await safeSend(`${origin}/wp-json/wc/v3/${path}`, { method, headers: { authorization, ...(body !== undefined && { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) }, limits);
    if (r.status === 401 || r.status === 403) throw new CrawlError("WooCommerce didn't accept these keys. They need read and write permission.");
    const got = read<T & { message?: string }>(r.body);
    if (r.status === 404 || got === null) throw new CrawlError("No WooCommerce store answered at this address. Check the address, and that permalinks are switched on in WordPress.");
    if (r.status >= 400) throw new CrawlError(`WooCommerce said: ${plainText(got.message ?? "something went wrong").slice(0, 200)}`);
    return got;
  }
  const incoming = (p: WooProduct): Incoming => ({
    sku: p.sku, name: plainText(p.name), category: plainText(p.categories[0]?.name ?? ""), description: plainText(p.description || p.short_description).slice(0, 5000), price: readMoney(p.regular_price), salePrice: p.sale_price ? readMoney(p.sale_price) : null,
    stock: p.stock_quantity !== null ? Math.max(0, p.stock_quantity) : p.stock_status === "outofstock" ? 0 : null, gtin: p.global_unique_id?.replace(/\D/g, "") ?? "", link: p.permalink.startsWith("https://") ? p.permalink : "", images: p.images.map((i) => i.src).filter((s) => s.startsWith("https://")).slice(0, 9),
  });
  return {
    async check() {
      if (!Array.isArray(await ask<WooProduct[]>("GET", "products?per_page=1"))) throw new CrawlError("No WooCommerce store answered at this address.");
      return new URL(keys.site).hostname;
    },
    async read(cursor = "1") {
      const found = await ask<WooProduct[]>("GET", `products?per_page=${PAGE}&page=${Number(cursor)}`);
      // A product with options keeps its codes and prices on the options, which this doesn't read yet.
      return { items: found.filter((p) => p.sku && p.type === "simple").map(incoming), next: found.length === PAGE ? String(Number(cursor) + 1) : undefined };
    },
    async send(e) {
      const [found] = await ask<WooProduct[]>("GET", `products?sku=${encodeURIComponent(e.id)}`);
      const words = { name: e.title, description: toHtml(e.description) };
      if (found) {
        if (found.parent_id) throw new CrawlError("This is one option of a larger product in WooCommerce. Change its words there.");
        await ask("PUT", `products/${found.id}`, words);
        return { externalId: String(found.id), note: "Updated the title and description" };
      }
      const made = await ask<WooProduct>("POST", "products", {
        ...words, type: "simple", status: "draft", sku: e.id, regular_price: (e.price / 100).toFixed(2), ...(e.salePrice !== null && { sale_price: (e.salePrice / 100).toFixed(2) }), ...(e.gtin && { global_unique_id: e.gtin }), images: e.images.map((src) => ({ src })),
        ...(e.stock !== null && { manage_stock: true, stock_quantity: e.stock }),
      });
      return { externalId: String(made.id), note: "Added as a draft" };
    },
  };
}
