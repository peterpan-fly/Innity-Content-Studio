import { z } from "zod";
import type { Issue, Variant } from "./content.ts";

export const PlatformId = z.enum(["google", "meta", "tiktok", "x", "chatgpt", "xhs", "linkedin", "threads", "mock"]);
export type PlatformId = z.infer<typeof PlatformId>;

export interface Connection {
  id: string;
  workspaceId: string;
  platform: PlatformId;
  accountId: string;
}
export interface ImportedNode {
  externalId: string;
  parentExternalId?: string;
  kind: "ad_campaign" | "ad_group" | "ad" | "keyword";
  name: string;
  text: string;
  destinationUrl?: string;
}
export interface ImportPage {
  nodes: ImportedNode[];
  nextCursor?: string;
}
export interface PlatformSpec {
  platform: string;
  fields: Record<string, { label: string; max: number; min?: number; count?: number }>;
}

/**
 * The only external writes that exist. Bids, budgets, keywords and existing ad text have no
 * operation here on purpose (AD-07), and a created ad has no status field because it is always
 * paused (INV-2).
 */
export const ChangeOperation = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("copy_campaign"), sourceCampaignId: z.string(), newName: z.string() }),
  z.strictObject({ op: z.literal("set_destination_url"), adId: z.string(), url: z.url() }),
  z.strictObject({
    op: z.literal("create_ad"),
    adGroupId: z.string(),
    fields: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
    url: z.url(),
  }),
]);
export type ChangeOperation = z.infer<typeof ChangeOperation>;

export interface ChangeSet {
  id: string;
  connection: Connection;
  operations: ChangeOperation[];
}
export interface ApprovedChangeSet extends ChangeSet {
  approval: { id: string; contentHash: string; userId: string };
}
export interface ExternalDiff {
  changes: { target: string; field: string; before: string | null; after: string }[];
}
export interface ApplyResult {
  created: { externalId: string; status: "paused" }[];
  updated: string[];
}
export interface InsightRow {
  externalId: string;
  date: string;
  impressions: number;
  clicks: number;
  conversions: number;
}
export interface ExportFile {
  name: string;
  mime: string;
  text: string;
}

export interface PlatformAdapter {
  id: PlatformId;
  capabilities: {
    importAds: boolean;
    pushAds: boolean;
    publishPost: boolean;
    readInsights: boolean;
    exportPack: boolean;
  };
  importStructure(conn: Connection, cursor?: string): Promise<ImportPage>;
  validate(variant: Variant, spec: PlatformSpec): Issue[];
  dryRun(change: ChangeSet): Promise<ExternalDiff>;
  apply(change: ApprovedChangeSet, idempotencyKey: string): Promise<ApplyResult>;
  readInsights(conn: Connection, range: { from: string; to: string }): Promise<InsightRow[]>;
  buildExport(variants: Variant[]): Promise<ExportFile[]>;
}
