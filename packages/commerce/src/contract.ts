import type { FeedEntry, Incoming } from "@ics/prototype";

export type SendResult = { externalId: string; note?: string };

/**
 * A client's own store. There is no way to publish, delete, or change a price or stock level here on
 * purpose: a new product is always a draft, and an existing one only gets its words.
 */
export interface StoreConnector {
  /** Proves the keys work, and returns the store's own name. */
  check(): Promise<string>;
  /** Reads one page of products at a time. */
  read(cursor?: string): Promise<{ items: Incoming[]; next?: string }>;
  /** Finds the product by its code first, so sending twice never makes two. */
  send(entry: FeedEntry): Promise<SendResult>;
}
