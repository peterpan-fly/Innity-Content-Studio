import type { Channel, Evidence, ImageRef, Issue, Permission, Policy, ProductKind, PromptOutcomeType, SignalUnit, Variant } from "@ics/schemas";
import type { SalesChannel } from "./channels.ts";
import type { ItemFields } from "./products.ts";

/** Every record is stored as one row, keyed by workspace, kind and id. */
export interface Records {
  brand: Brand;
  crawl: CrawlRecord;
  evidence: Evidence;
  note: { id: string; text: string; by: string; at: string };
  suggestion: { id: string; text: string; reason: string; status: "open" | "accepted" | "dismissed"; bannedWord?: string };
  campaign: Campaign;
  base_page: BasePage;
  unit: SignalUnit & UnitExtras;
  variant: Variant & VariantExtras;
  approval: ApprovalRecord;
  published: PublishedPage;
  run: Run;
  picture: Picture;
  post_slot: PostSlot;
  connection: ConnectionRecord;
  changeset: ChangeSetRecord;
  export: ExportRecord;
  result: PageResult;
  visibility: Visibility;
  domain: { id: string; host: string; status: "verified" | "pending"; token: string };
  review_link: { id: string; campaignId: string; createdBy: string; expiresAt: string; revoked: boolean };
  token: { id: string; name: string; scopes: string[]; createdAt: string; lastUsed: string | null; revoked: boolean };
  webhook: { id: string; url: string; events: string[]; lastDelivery: string | null };
  settings: Settings;
  /** Product Studio: the catalogue, one listing for each product and channel, and where they go. */
  item: Item;
  listing: Listing;
  shop: Shop;
  feed: Feed;
  sync: Sync;
  task: Task;
  workflow: Workflow;
  /** Innity's own settings. Filled in on every load and never saved with the workspace. */
  policy: Policy;
}
export type Kind = keyof Records;
export type State = { [K in Kind]: Record<string, Records[K]> };

export type ArtKind = "effervescent" | "chewable" | "eyedrops" | "shampoo" | "plain";
export interface Theme {
  main: string;
  deep: string;
  tint: string;
  accent: string;
  onMain: string;
  art: ArtKind;
}
/** What the writers draw on. The brand analyst fills this from a real website. */
export interface Product {
  id: string;
  name: string;
  description: string;
  keywords: string[];
  evidenceIds: string[];
  /** Three different angles, each with the reason it might work (AD-02). */
  angles: { label: string; line: string; hypothesis: string }[];
  benefits: { title: string; text: string }[];
  steps: { title: string; text: string }[];
  xhs: { title: string; body: string };
  ms: { headline: string; subhead: string; line?: string; offer?: string; page?: Localised };
  /** Decides whether adverts for it need a KKLIU number, when the client has that rule on. Not set means they do. */
  kind?: ProductKind;
}
/** Page sections written in the reader's language, never machine-swapped word by word. */
export interface Localised {
  cta: string;
  benefitsTitle: string;
  benefits: { title: string; text: string }[];
  stepsTitle: string;
  steps: { title: string; text: string }[];
}
export interface PackBrief {
  headline: string;
  subhead: string;
  hook: string;
  /** Answer pages open with this: 40 to 80 words (AEO-04). */
  answer?: string;
  /** Real briefs only: three ways in, and what the brief was written from. */
  angles?: { label: string; line: string; hypothesis: string }[];
  from?: { brandVersion: number; offer: string };
}
export interface Brand {
  id: "brand";
  version: number;
  name: string;
  website: string;
  tagline: string;
  tone: string;
  headingFont: string;
  products: Product[];
  valueProps: string[];
  competitors: string[];
  bannedWords: string[];
  disclaimer: string;
  localeRules: Record<string, string>;
  theme: Theme;
  locked: string[];
  /** Advertising that needs a regulator's number before it can go out. */
  adApproval: { required: boolean; label: string; why: string; /** The website looks like it sells health products, and nobody has said yet whether the rule applies. */ asked?: boolean; decided?: boolean };
  history: { version: number; at: string; by: string; change: string }[];
  /** Empty until the website has been read. */
  crawledAt: string;
  logoUrl?: string;
}
/** One reading of a client's real website. */
export interface CrawlRecord {
  id: string;
  status: "running" | "done" | "failed";
  stage: "reading" | "understanding";
  pages: number;
  startedAt: string;
  finishedAt?: string;
  error?: string;
  /** What came out: facts kept, and facts dropped because the page doesn't say them. */
  found?: { facts: number; dropped: number; products: number; disallowed: number; unread: number };
  made?: MadeBy;
}
/** How a model made something (AGENT-02). */
export interface MadeBy {
  prompt: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
  ms: number;
  repairs?: number;
}
export interface Campaign {
  id: string;
  name: string;
  goal: string;
  input: string;
  basePageId: string;
  locale: string;
  channels: Channel[];
  offer: string;
  plan: { accepted: boolean; units: string[]; merges: { keep: string; merged: string; reason: string }[]; sampled: boolean; /** Accepted, but writing can't start yet, and why. It starts by itself once it can. */ waiting?: string };
  questions: { field: string; question: string }[];
  createdAt: string;
}
export type BlockType = "hero" | "benefits" | "proof" | "steps" | "comparison" | "faq" | "form" | "cta" | "legal";
export interface Block {
  id: string;
  type: BlockType;
  locked: boolean;
  data: BlockData;
}
export interface BlockData {
  headline?: string;
  subhead?: string;
  cta?: string;
  title?: string;
  text?: string;
  items?: { title: string; text: string }[];
  /** The opening section only. */
  image?: ImageRef;
}
export interface BasePage {
  id: string;
  name: string;
  slug: string;
  sourceUrl: string;
  blocks: Block[];
}
export interface UnitExtras {
  selected: boolean;
  productId: string;
  brief?: PackBrief;
  /** Prompt-only fields. */
  volume?: number;
  engine?: string;
  gate?: { distinct: boolean; uniqueEvidence: number; indexingAllowed: boolean };
  similar?: string;
}
export interface VariantExtras {
  campaignId: string;
  hypothesis?: string;
  history: { version: number; at: string; by: string; content: Variant["content"] }[];
  comments: { by: string; at: string; text: string }[];
  /** The regulator's number for this exact content. Any edit clears it. */
  regulatoryRef?: { value: string; contentHash: string };
  /** The team's own check of this exact content, before the client sees it. Never counts as approval. */
  checked?: { contentHash: string; by: string; at: string };
  updatedAt: string;
  /** Set when a real model wrote the last version. */
  madeBy?: MadeBy;
}
/** Who looks after a pack, and by when. The id is the pack's unit id. */
export interface Task {
  id: string;
  assigneeId: string | null;
  /** A plain date such as 2026-12-31, in the workspace's time zone. */
  due: string | null;
  priority: "low" | "normal" | "high";
}
export interface Workflow {
  id: "workflow";
  /** Adds a check by the team before anything can be approved. */
  internalCheck: boolean;
  /** Given to new packs when a plan is accepted. */
  ownerId: string | null;
  dueDays: number | null;
  /** Reads a new client's website and writes an accepted plan without being asked. On unless it is false. */
  auto?: boolean;
  /** Makes a picture for each new output that has room for one. On unless it is false. */
  pictures?: boolean;
}
export interface ApprovalRecord {
  id: string;
  variantId: string;
  contentHash: string;
  userId: string;
  userName: string;
  decision: "approved" | "rejected";
  note?: string;
  at: string;
}
export interface PublishedPage {
  /** The page slug. */
  id: string;
  variantId: string;
  contentHash: string;
  purpose: string;
  indexing: "index" | "noindex";
  title: string;
  brandName: string;
  theme: Theme;
  blocks: Block[];
  publishedAt: string;
  previous: { contentHash: string; blocks: Block[]; publishedAt: string }[];
  /** A page taken down still answers, with the original content (INV-9). */
  fallback: boolean;
}
export interface Run {
  id: string;
  campaignId: string;
  scope: "samples" | "rest";
  status: "running" | "done";
  items: { unitId: string; channel: Channel; status: "queued" | "done" | "failed"; variantId?: string; error?: string; retried?: boolean }[];
  startedAt: string;
}
/** One picture being made, or made. Its content is stored apart under the same id. */
export interface Picture {
  id: string;
  variantId: string;
  status: "queued" | "done" | "failed";
  /** Made without being asked. It never replaces content that somebody approved in the meantime. */
  auto: boolean;
  startedAt: string;
  finishedAt?: string;
  error?: string;
  made?: { prompt: string; model: string; ms: number };
}
export interface PostSlot {
  /** The variant id. */
  id: string;
  at: string;
  status: "scheduled" | "published" | "failed" | "to_post_by_hand";
  note?: string;
}
export interface ConnectionRecord {
  id: string;
  platform: string;
  name: string;
  account: string;
  status: "connected" | "expired" | "not_connected" | "export_only";
  capabilities: string[];
}
export interface ChangeSetRecord {
  id: string;
  platform: string;
  campaignId: string;
  mode: "copy" | "urls";
  status: "dry_run" | "applied";
  changes: { target: string; field: string; before: string | null; after: string }[];
  blocked: string[];
  createdAt: string;
  appliedBy?: string;
}
export interface ExportRecord {
  id: string;
  channel: Channel;
  campaignId: string;
  createdAt: string;
  by: string;
  count: number;
  skipped: number;
  files: { name: string; text: string }[];
}
export interface PageResult {
  id: string;
  variantId: string;
  base: { sessions: number; conversions: number };
  variant: { sessions: number; conversions: number };
  platformConversions: number;
  daily: { date: string; base: number; variant: number }[];
}
export interface Visibility {
  /** The prompt's unit id. */
  id: string;
  runs: { at: string; engine: string; method: string; locale: string; mentioned: boolean; cited: string | null; competitor: string | null; answer: string }[];
}
export interface Settings {
  id: "settings";
  bots: { search: boolean; ads: boolean; training: boolean };
  weeklyIndexCap: number;
  timezone: string;
  evidenceMaxAgeDays: number;
  minSessions: number;
  minConversions: number;
  xhsPerWeek: number;
  consentRequired: boolean;
}

/** One product people can buy. Money is in sen. */
export interface Item extends ItemFields {
  id: string;
  status: "active" | "archived";
  kind?: ProductKind;
  /** Where it first came from. */
  from: string;
  updatedAt: string;
}
export interface Listing {
  id: string;
  itemId: string;
  channel: SalesChannel;
  title: string;
  description: string;
  version: number;
  /** Covers the words and every product fact a shopper sees, but not stock. */
  contentHash: string;
  issues: Issue[];
  status: "needs_review" | "approved" | "rejected";
  approval?: { contentHash: string; userId: string; by: string; at: string; reason?: string };
  regulatoryRef?: { value: string; contentHash: string };
  sent?: { contentHash: string; at: string; externalId?: string };
  /** Why the last send failed. */
  problem?: string;
  updatedAt: string;
  updatedBy: string;
}
/** The id is the channel. Keys are never kept here: they are sealed in their own table. */
export interface Shop {
  id: SalesChannel;
  status: "on" | "off";
  account: string;
  since: string | null;
}
export interface FeedEntry {
  id: string; title: string; description: string; link: string; images: string[]; price: number; salePrice: number | null; inStock: boolean; stock: number | null;
  brand: string; gtin: string; group: string; option: string; size: string; category: string; registration: string;
}
/** What a platform reads from the feed address: approved listings only. */
export interface Feed {
  id: string;
  token: string;
  brand: string;
  site: string;
  entries: FeedEntry[];
  publishedAt: string | null;
}
export interface Sync {
  id: string;
  channel: SalesChannel;
  direction: "send" | "bring_in";
  status: "running" | "done" | "failed";
  startedAt: string;
  finishedAt?: string;
  by: string;
  note?: string;
  items: { itemId: string; name: string; status: "queued" | "done" | "failed"; message?: string }[];
}

export interface Actor {
  id: string | null;
  name: string;
  permissions: readonly Permission[];
}
export interface Context {
  workspaceId: string;
  slug: string;
  actor: Actor;
  now: Date;
  newId: (prefix: string) => string;
  creditsLeft: number;
  suspended: boolean;
  /** Managed or self-service only changes limits here, never how content is made (ACC-02). */
  needsVerifiedDomain: boolean;
  /** A real client: websites are really read and models really write, in background jobs. */
  live?: boolean;
  /** Whether a writer and an illustrator are there. Left out, nothing starts by itself. */
  canWrite?: boolean;
  canDraw?: boolean;
}
export interface Effects {
  audit: { action: string; detail: string }[];
  usage: { kind: string; quantity: number; credits: number; key: string }[];
  /** Generation runs to continue in the background. */
  runs: string[];
  /** Pictures to make in the background. */
  pictures: string[];
  /** Real websites to read in the background. */
  crawls: string[];
  /** Stores to send products to, or read them from, in the background. */
  syncs: string[];
}
export type { PromptOutcomeType };
