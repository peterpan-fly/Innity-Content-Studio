import { parseCsv } from "./csv.ts";
import type { Incoming } from "./products.ts";

/** Column names used by Shopify, WooCommerce, Google, Meta, the marketplaces and plain spreadsheets. */
const COLUMNS = {
  sku: /^(sku|id|variant sku|seller ?sku|product code|item code|parent sku)$/i,
  name: /^(title|name|product name|item name)$/i,
  brand: /^(brand|brands|vendor)$/i,
  category: /^(category|categories|type|product_type|product category)$/i,
  description: /^(description|body \(html\)|product description|long description)$/i,
  highlights: /^(highlights|short description|product_highlight)$/i,
  howTo: /^(how to use|directions|usage)$/i,
  size: /^(size|pack size)$/i,
  group: /^(item_group_id|handle|group|parent)$/i,
  option: /^(option|option1 value|variation|flavour|flavor)$/i,
  price: /^(price|regular price|variant price|original price|price ?\(rm\))$/i,
  salePrice: /^(sale[_ ]price|special price|sale price ?\(rm\))$/i,
  compareAt: /^(variant compare at price|compare-at price)$/i,
  stock: /^(stock|quantity|variant inventory qty|inventory|quantity_to_sell_on_facebook)$/i,
  gtin: /^(gtin|barcode|variant barcode|ean|upc|gtin, upc, ean, or isbn)$/i,
  registration: /^(registration( number)?|mal( no\.?| number)?|kkm( no\.?)?|npra( number)?)$/i,
  link: /^(link|url|product url|product page)$/i,
  image: /^(image_link|image src|images?|image url|image 1|main image|picture)$/i,
} as const;

/** Turns a price such as “RM 1,299.90” or “35.90 MYR” into sen. */
export function readMoney(s: string): number | null {
  const n = Number(s.replace(/[^\d.]/g, ""));
  return /\d/.test(s) && Number.isFinite(n) ? Math.round(n * 100) : null;
}
export const plainText = (html: string) =>
  html.replace(/<br\s*\/?>/gi, "\n").replace(/<li[^>]*>/gi, "\n• ").replace(/<\/(p|div|h\d|ul|ol)>/gi, "\n\n").replace(/<[^>]*>/g, "")
    .replaceAll("&nbsp;", " ").replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&#39;", "'").replaceAll("&amp;", "&").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

export function importProducts(text: string): { items: Incoming[]; problems: string[] } {
  const [head = [], ...rows] = parseCsv(text.replace(/^\uFEFF/, ""));
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([k, re]) => [k, head.findIndex((h) => re.test(h.trim()))])) as Record<keyof typeof COLUMNS, number>;
  if (col.name < 0) return { items: [], problems: ["There is no product name or title column in the first row."] };
  if (col.sku < 0) return { items: [], problems: ["There is no SKU, ID or product code column in the first row. Each product needs its own code."] };
  const problems: string[] = [];
  const items: Incoming[] = [];
  // Shopify writes the title once and leaves it empty on the rows for the other options.
  let last: Incoming | undefined;
  rows.forEach((r, n) => {
    const at = (k: keyof typeof COLUMNS) => (col[k] >= 0 ? (r[col[k]] ?? "") : "");
    const same = last && !at("name") && at("group") && at("group") === last.group ? last : undefined;
    const name = at("name") || same?.name || "";
    if (!at("sku")) { if (name && !same) problems.push(`Row ${n + 2} has no product code, so it was left out.`); return; }
    if (!name) return void problems.push(`Row ${n + 2} has no product name, so it was left out.`);
    const [price, compare] = [readMoney(at("price")), readMoney(at("compareAt"))];
    const onSale = compare !== null && price !== null && compare > price;
    const sale = onSale ? price : col.salePrice >= 0 ? readMoney(at("salePrice")) : undefined;
    const option = at("option");
    const stock = at("stock").replace(/[^\d-]/g, "");
    const images = at("image").split(/[,|]\s*(?=https?:)/).map((x) => x.trim()).filter((x) => x.startsWith("https://")).slice(0, 9);
    if (/http:\/\//.test(at("image"))) problems.push(`Row ${n + 2} has a picture address that isn't https, so the picture was left out.`);
    const item: Incoming = {
      sku: at("sku"), name: name.slice(0, 150), brand: at("brand") || same?.brand || "", category: (at("category") || same?.category || "").slice(0, 120), description: plainText(at("description")).slice(0, 5000) || same?.description || "",
      highlights: plainText(at("highlights")).split(/\n|\|/).map((h) => h.replace(/^[•\-*\s]+/, "").trim().slice(0, 200)).filter(Boolean).slice(0, 12),
      howTo: at("howTo").slice(0, 1000), size: at("size").slice(0, 60), group: at("group").slice(0, 80), option: option === "Default Title" ? "" : option.slice(0, 60),
      price: onSale ? compare : price, ...(sale !== undefined && { salePrice: sale }), stock: stock ? Math.max(0, Number(stock)) : null,
      gtin: at("gtin").replace(/\D/g, ""), registration: at("registration").toUpperCase().replace(/\s/g, ""), link: at("link").startsWith("https://") ? at("link") : "", images,
    };
    items.push(item);
    last = same ?? item;
  });
  return { items, problems };
}
