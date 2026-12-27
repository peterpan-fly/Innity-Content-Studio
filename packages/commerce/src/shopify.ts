import { CrawlError, safeSend } from "@ics/crawler";
import { plainText, readMoney, toHtml, type Incoming } from "@ics/prototype";
import type { StoreConnector } from "./contract.ts";
import type { ConnectorOptions, StoreKeys } from "./index.ts";

/** https://shopify.dev/docs/api/admin-graphql. Shopify supports each version for a year. */
export const SHOPIFY_VERSION = "2026-10";

type Problem = { message: string };
interface Answer<T> { data?: T; errors?: Problem[] | string }
interface VariantNode { id: string; sku: string | null; barcode: string | null; price: string; compareAtPrice: string | null; inventoryQuantity: number | null; inventoryItem: { tracked: boolean }; selectedOptions: { name: string; value: string }[] }
interface ProductNode { title: string; descriptionHtml: string; vendor: string; productType: string; handle: string; onlineStoreUrl: string | null; media: { nodes: { preview: { image: { url: string } | null } | null }[] }; variants: { nodes: VariantNode[] } }

const READ = `query Products($after: String) { products(first: 40, after: $after, query: "status:active,draft") { pageInfo { hasNextPage endCursor } nodes {
  title descriptionHtml vendor productType handle onlineStoreUrl media(first: 5) { nodes { preview { image { url } } } }
  variants(first: 50) { nodes { id sku barcode price compareAtPrice inventoryQuantity inventoryItem { tracked } selectedOptions { name value } } } } } }`;
const FIND = `query Find($q: String!) { productVariants(first: 5, query: $q) { nodes { sku product { id variantsCount { count } } } } }`;
const UPDATE = `mutation Words($product: ProductUpdateInput!) { productUpdate(product: $product) { product { id } userErrors { message } } }`;
const CREATE = `mutation Draft($input: ProductSetInput!) { productSet(synchronous: true, input: $input) { product { id } userErrors { message } } }`;

export function shopify(keys: Extract<StoreKeys, { channel: "shopify" }>, { limits, origin = `https://${keys.shop}` }: ConnectorOptions): StoreConnector {
  let token: { value: string; until: number } | undefined;
  /** An app made in the store's own Dev Dashboard swaps its ID and secret for a token that lasts a day. */
  async function signIn() {
    if (token && token.until > Date.now()) return token.value;
    const r = await safeSend(`${origin}/admin/oauth/access_token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "client_credentials", client_id: keys.clientId, client_secret: keys.clientSecret }).toString() }, limits);
    const got = read<{ access_token?: string; expires_in?: number }>(r.body);
    if (r.status !== 200 || !got?.access_token) throw new CrawlError("Shopify didn't accept these keys. Check that the app is installed on this store, and copy the ID and secret again.");
    token = { value: got.access_token, until: Date.now() + ((got.expires_in ?? 3600) - 60) * 1000 };
    return token.value;
  }
  async function ask<T>(query: string, variables: Record<string, unknown> = {}, tries = 4): Promise<T> {
    const r = await safeSend(`${origin}/admin/api/${SHOPIFY_VERSION}/graphql.json`, { method: "POST", headers: { "content-type": "application/json", "x-shopify-access-token": await signIn() }, body: JSON.stringify({ query, variables }) }, limits);
    if (r.status === 401 || r.status === 403) throw new CrawlError("Shopify refused access. The app needs permission to read and write products.");
    const got = read<Answer<T>>(r.body);
    const problem = Array.isArray(got?.errors) ? got.errors[0]?.message : got?.errors;
    // Shopify gives each app a budget that refills every second.
    if (tries > 0 && (r.status === 429 || /throttled/i.test(problem ?? ""))) { await new Promise((ok) => setTimeout(ok, 2000)); return ask(query, variables, tries - 1); }
    if (problem) throw new CrawlError(`Shopify said: ${problem.slice(0, 200)}`);
    if (r.status !== 200 || !got?.data) throw new CrawlError("Shopify didn't answer properly. Try again in a few minutes.");
    return got.data;
  }
  const refuse = (errors: Problem[]) => { if (errors[0]) throw new CrawlError(`Shopify said: ${errors[0].message.slice(0, 200)}`); };

  return {
    // Reading a product proves the permission as well as the keys.
    check: async () => (await ask<{ shop: { name: string } }>(`{ shop { name } products(first: 1) { nodes { id } } }`)).shop.name,
    async read(after) {
      const { products } = await ask<{ products: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: ProductNode[] } }>(READ, { after: after ?? null });
      const items = products.nodes.flatMap((p) => p.variants.nodes.filter((v) => v.sku).map((v): Incoming => {
        const price = readMoney(v.price);
        const compare = v.compareAtPrice ? readMoney(v.compareAtPrice) : null;
        const onSale = compare !== null && price !== null && compare > price;
        const several = p.variants.nodes.length > 1;
        return {
          sku: v.sku!, name: p.title, brand: p.vendor, category: p.productType, description: plainText(p.descriptionHtml).slice(0, 5000), group: several ? p.handle : "", option: several ? v.selectedOptions.map((o) => o.value).join(", ").slice(0, 60) : "",
          price: onSale ? compare : price, salePrice: onSale ? price : null, stock: v.inventoryItem.tracked && v.inventoryQuantity !== null ? Math.max(0, v.inventoryQuantity) : null, gtin: v.barcode?.replace(/\D/g, "") ?? "",
          link: p.onlineStoreUrl?.startsWith("https://") ? p.onlineStoreUrl : "", images: p.media.nodes.flatMap((m) => (m.preview?.image?.url.startsWith("https://") ? [m.preview.image.url] : [])),
        };
      }));
      return { items, next: products.pageInfo.hasNextPage ? (products.pageInfo.endCursor ?? undefined) : undefined };
    },
    async send(e) {
      const { productVariants } = await ask<{ productVariants: { nodes: { sku: string; product: { id: string; variantsCount: { count: number } } }[] } }>(FIND, { q: `sku:"${e.id.replace(/["\\]/g, "")}"` });
      // Shopify's search also returns close matches.
      const found = productVariants.nodes.find((v) => v.sku.toLowerCase() === e.id.toLowerCase());
      const words = { title: e.title, descriptionHtml: toHtml(e.description) };
      if (found) {
        if (found.product.variantsCount.count > 1) throw new CrawlError("This product has several options under one page in Shopify. Change its words there, so one option doesn't overwrite the others.");
        const { productUpdate: r } = await ask<{ productUpdate: { product: { id: string } | null; userErrors: Problem[] } }>(UPDATE, { product: { id: found.product.id, ...words } });
        refuse(r.userErrors);
        return { externalId: found.product.id, note: "Updated the title and description" };
      }
      const variant = { optionValues: [{ optionName: "Title", name: "Default Title" }], sku: e.id, price: money(e.salePrice ?? e.price), ...(e.salePrice !== null && { compareAtPrice: money(e.price) }), ...(e.gtin && { barcodes: [{ value: e.gtin }] }) };
      const { productSet: r } = await ask<{ productSet: { product: { id: string } | null; userErrors: Problem[] } }>(CREATE, {
        input: { ...words, vendor: e.brand, productType: e.category, status: "DRAFT", productOptions: [{ name: "Title", values: [{ name: "Default Title" }] }], variants: [variant], files: e.images.map((originalSource) => ({ originalSource, contentType: "IMAGE" })) },
      });
      refuse(r.userErrors);
      return { externalId: r.product!.id, note: "Added as a draft" };
    },
  };
}
const money = (sen: number) => (sen / 100).toFixed(2);
export const read = <T>(body: string): T | null => { try { return JSON.parse(body) as T; } catch { return null; } };
