import { z } from "zod";

export const SalesChannel = z.enum(["shopify", "woocommerce", "easystore", "shopee", "lazada", "tiktok_shop", "google_merchant", "meta_catalog"]);
export type SalesChannel = z.infer<typeof SalesChannel>;

export interface ChannelRule {
  name: string;
  group: "Online stores" | "Malaysian marketplaces" | "Google" | "Social shops";
  /** How a real client reaches it: keys of their own store, a product feed the platform reads, or files only. */
  link: "keys" | "feed" | "file";
  title: { max: number; min?: number };
  description: { max: number; min?: number };
  needs: ("price" | "image" | "link" | "brand")[];
  /** Where the limits come from. Empty when only second-hand guides give them. */
  source?: string;
  verifiedAt?: string;
  about: string;
}
/** What each place accepts. Checked in code before anything is approved or sent. */
export const SALES_CHANNELS: Record<SalesChannel, ChannelRule> = {
  shopify: { name: "Shopify", group: "Online stores", link: "keys", title: { max: 255 }, description: { max: 65_000 }, needs: ["price"], about: "New products arrive as drafts. The store keeps its own prices and stock." },
  woocommerce: { name: "WooCommerce", group: "Online stores", link: "keys", title: { max: 255 }, description: { max: 65_000 }, needs: ["price"], about: "New products arrive as drafts. The store keeps its own prices and stock." },
  easystore: { name: "EasyStore", group: "Online stores", link: "file", title: { max: 255 }, description: { max: 65_000 }, needs: ["price"], about: "A Malaysian store builder that can also pass products on to marketplaces." },
  shopee: { name: "Shopee Malaysia", group: "Malaysian marketplaces", link: "file", title: { max: 120, min: 20 }, description: { max: 3000, min: 50 }, needs: ["price", "image"], about: "Put the brand first, then the product, then the size." },
  lazada: { name: "Lazada Malaysia", group: "Malaysian marketplaces", link: "file", title: { max: 255 }, description: { max: 25_000 }, needs: ["price", "image", "brand"], about: "Needs the brand, and the main picture on a white background." },
  tiktok_shop: { name: "TikTok Shop", group: "Malaysian marketplaces", link: "file", title: { max: 255 }, description: { max: 10_000 }, needs: ["price", "image"], about: "One listing serves live selling, videos and the shop tab." },
  google_merchant: { name: "Google Merchant Center", group: "Google", link: "feed", title: { max: 150 }, description: { max: 5000 }, needs: ["price", "image", "link", "brand"], source: "https://support.google.com/merchants/answer/7052112", verifiedAt: "2026-12-27", about: "Feeds Shopping ads and free listings." },
  meta_catalog: { name: "Facebook and Instagram shops", group: "Social shops", link: "feed", title: { max: 200 }, description: { max: 9999 }, needs: ["price", "image", "link", "brand"], source: "https://developers.facebook.com/docs/commerce-platform/catalog/fields/", verifiedAt: "2026-12-27", about: "One Meta catalogue for shops, product tags, catalogue ads and WhatsApp." },
};
export const CHANNEL_IDS = SalesChannel.options;
