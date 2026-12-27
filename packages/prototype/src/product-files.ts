import { SALES_CHANNELS, type SalesChannel } from "./channels.ts";
import type { FeedEntry } from "./types.ts";

interface Seller { name: string; site: string }
const amount = (sen: number) => (sen / 100).toFixed(2);
/** A cell that starts like a formula is quoted as text, so opening the file can't run anything. */
const cell = (v: string | number) => {
  const s = /^[=+@\t\r-]/.test(String(v)) ? `'${v}` : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const csv = (rows: (string | number)[][]) => "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
const xml = (s: string) =>
  s.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
export const toHtml = (s: string) => s.split(/\n{2,}/).map((p) => `<p>${xml(p).replaceAll("\n", "<br>")}</p>`).join("\n");

/** Google's product data specification, as an RSS feed Merchant Center can read from an address. */
function googleXml(entries: FeedEntry[], seller: Seller) {
  const tag = (name: string, value: string | null | undefined) => (value ? `<g:${name}>${xml(value)}</g:${name}>` : "");
  const items = entries.map((e) => `<item>${[
    tag("id", e.id), tag("title", e.title), tag("description", e.description), tag("link", e.link), tag("image_link", e.images[0]), ...e.images.slice(1).map((i) => tag("additional_image_link", i)),
    tag("availability", e.inStock ? "in_stock" : "out_of_stock"), tag("price", `${amount(e.price)} MYR`), tag("sale_price", e.salePrice === null ? "" : `${amount(e.salePrice)} MYR`),
    tag("brand", e.brand), tag("gtin", e.gtin), tag("condition", "new"), tag("item_group_id", e.group), tag("product_type", e.category),
  ].join("")}</item>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${xml(seller.name)}</title><link>${xml(seller.site)}</link><description>Products from ${xml(seller.name)}</description>\n${items.join("\n")}\n</channel></rss>\n`;
}
const metaCsv = (entries: FeedEntry[]) => csv([
  ["id", "title", "description", "availability", "condition", "price", "sale_price", "link", "image_link", "additional_image_link", "brand", "gtin", "item_group_id", "product_type"],
  ...entries.map((e) => [e.id, e.title, e.description, e.inStock ? "in stock" : "out of stock", "new", `${amount(e.price)} MYR`, e.salePrice === null ? "" : `${amount(e.salePrice)} MYR`, e.link, e.images[0] ?? "", e.images.slice(1).join(","), e.brand, e.gtin, e.group, e.category]),
]);

/** What a platform gets when it opens the feed address. */
export const feedText = (channel: string, f: { entries: FeedEntry[]; brand: string; site: string }) =>
  channel === "google_merchant" ? { mime: "application/xml; charset=utf-8", text: googleXml(f.entries, { name: f.brand, site: f.site }) } : { mime: "text/csv; charset=utf-8", text: metaCsv(f.entries) };

const handle = (e: FeedEntry) => e.id.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** One file for each place, with the column names its own importer looks for. */
export function fileFor(channel: SalesChannel, entries: FeedEntry[], seller: Seller): { name: string; text: string; mime: string } {
  const named = (ext: string, text: string, mime = "text/csv") => ({ name: `${channel}-products.${ext}`, text, mime });
  switch (channel) {
    case "google_merchant": return named("xml", googleXml(entries, seller), "application/xml");
    case "meta_catalog": return named("csv", metaCsv(entries));
    // Shopify's price column holds what the shopper pays. The normal price goes in “compare at”.
    case "shopify": return named("csv", csv([
      ["Handle", "Title", "Body (HTML)", "Vendor", "Type", "Published", "Option1 Name", "Option1 Value", "Variant SKU", "Variant Inventory Tracker", "Variant Inventory Qty", "Variant Inventory Policy", "Variant Fulfillment Service", "Variant Price", "Variant Compare At Price", "Variant Barcode", "Image Src", "Status"],
      ...entries.map((e) => [handle(e), e.title, toHtml(e.description), e.brand, e.category, "FALSE", "Title", "Default Title", e.id, e.stock === null ? "" : "shopify", e.stock ?? "", "deny", "manual", amount(e.salePrice ?? e.price), e.salePrice === null ? "" : amount(e.price), e.gtin, e.images[0] ?? "", "draft"]),
    ]));
    // Published -1 means draft in WooCommerce's importer.
    case "woocommerce": return named("csv", csv([
      ["Type", "SKU", "GTIN, UPC, EAN, or ISBN", "Name", "Published", "Description", "In stock?", "Stock", "Regular price", "Sale price", "Categories", "Images"],
      ...entries.map((e) => ["simple", e.id, e.gtin, e.title, -1, toHtml(e.description), e.inStock ? 1 : 0, e.stock ?? "", amount(e.price), e.salePrice === null ? "" : amount(e.salePrice), e.category, e.images.join(", ")]),
    ]));
    // These places give each seller a template for each category, so this is a sheet to copy from.
    default: return named("csv", csv([
      ["Product name", "Product description", "Seller SKU", "Category", "Brand", "Option", "Size", "Price (RM)", "Sale price (RM)", "Stock", "Barcode", "Registration number", ...Array.from({ length: 9 }, (_, i) => `Image ${i + 1}`)],
      ...entries.map((e) => [e.title, e.description, e.id, e.category, e.brand, e.option, e.size, amount(e.price), e.salePrice === null ? "" : amount(e.salePrice), e.stock ?? "", e.gtin, e.registration, ...Array.from({ length: 9 }, (_, i) => e.images[i] ?? "")]),
    ]));
  }
}
export const channelName = (c: SalesChannel) => SALES_CHANNELS[c].name;
