import { CrawlError, type FetchLimits } from "@ics/crawler";
import type { SalesChannel } from "@ics/prototype";
import { z } from "zod";
import type { StoreConnector } from "./contract.ts";
import { shopify } from "./shopify.ts";
import { woocommerce } from "./woocommerce.ts";

export * from "./contract.ts";
export * from "./seal.ts";

const key = (what: string) => z.string().trim().min(8, `Enter the ${what}.`).max(300);
/** The keys each store gives its owner. They go straight to the server and are never shown again. */
export const StoreKeys = z.discriminatedUnion("channel", [
  z.object({ channel: z.literal("shopify"), shop: z.string().trim().toLowerCase().transform((s) => s.replace(/^https?:\/\//, "").replace(/\/.*$/, "")).pipe(z.string().regex(/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/, "Use the address that ends in .myshopify.com.")), clientId: key("client ID"), clientSecret: key("client secret") }),
  z.object({ channel: z.literal("woocommerce"), site: z.url({ protocol: /^https$/, error: "Use the store's full address, starting with https://." }).transform((s) => s.replace(/\/+$/, "")), consumerKey: key("consumer key"), consumerSecret: key("consumer secret") }),
]);
export type StoreKeys = z.infer<typeof StoreKeys>;

export interface ConnectorOptions {
  limits?: Partial<FetchLimits>;
  /** For tests only: where to send requests instead of the real store. */
  origin?: string;
}
export function openStore(keys: StoreKeys, options: ConnectorOptions = {}): StoreConnector {
  return keys.channel === "shopify" ? shopify(keys, options) : woocommerce(keys, options);
}
export const hasConnector = (channel: SalesChannel) => channel === "shopify" || channel === "woocommerce";
/** Words that are safe to show. Anything else is logged by the caller. */
export const storeProblem = (e: unknown): string | null => (e instanceof CrawlError ? e.message : null);
