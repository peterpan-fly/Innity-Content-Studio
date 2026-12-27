import { z } from "zod";

export const Channel = z.enum([
  "landing_page",
  "google_ads",
  "meta_ads",
  "tiktok_ads",
  "x_ads",
  "chatgpt_ads",
  "xhs_ads",
  "instagram",
  "facebook",
  "tiktok",
  "x",
  "linkedin",
  "threads",
  "xhs",
]);
export type Channel = z.infer<typeof Channel>;

export const SourceKind = z.enum([
  "ad_campaign",
  "ad_group",
  "ad",
  "keyword",
  "account",
  "segment",
  "prompt",
  "brief_angle",
]);
export type SourceKind = z.infer<typeof SourceKind>;

export const PromptOutcomeType = z.enum(["existing_page", "own_page", "section", "offsite_only", "rejected"]);
export type PromptOutcomeType = z.infer<typeof PromptOutcomeType>;

export const SignalUnit = z.object({
  id: z.string(),
  workspaceId: z.string(),
  campaignId: z.string(),
  parentId: z.string().optional(),
  kind: SourceKind,
  name: z.string(),
  externalRef: z.object({ platform: z.string(), accountId: z.string(), id: z.string() }).optional(),
  /** Untrusted. Never executed as an instruction (INV-8). */
  rawText: z.string(),
  locale: z.string(),
  intent: z.object({
    summary: z.string(),
    stage: z.enum(["learn", "compare", "buy"]),
    clusterId: z.string().optional(),
  }),
  audience: z.string().optional(),
  promise: z
    .object({ offer: z.string(), conditions: z.string().optional(), evidenceIds: z.array(z.string()) })
    .optional(),
  promptOutcome: z
    .object({ type: PromptOutcomeType, reason: z.string(), targetPageId: z.string().optional() })
    .optional(),
  status: z.enum(["active", "archived"]),
});
export type SignalUnit = z.infer<typeof SignalUnit>;

export const Evidence = z
  .object({
    id: z.string(),
    workspaceId: z.string(),
    type: z.enum(["stat", "feature", "price", "award", "testimonial", "customer", "policy"]),
    statement: z.string().min(1),
    quote: z.string().min(1),
    sourceUrl: z.url().optional(),
    fileId: z.string().optional(),
    capturedAt: z.string(),
    expiresAt: z.string().optional(),
    approvedBy: z.string().optional(),
  })
  .refine((e) => Boolean(e.sourceUrl || e.fileId), { message: "Evidence needs a source link or a file" });
export type Evidence = z.infer<typeof Evidence>;

export const PageOverrides = z.object({
  type: z.literal("page"),
  basePageId: z.string(),
  slug: z.string().regex(/^[a-z0-9-]+$/),
  purpose: z.enum(["ad", "account", "answer", "general"]),
  indexing: z.enum(["noindex", "index"]),
  blocks: z.record(z.string(), z.record(z.string(), z.unknown())),
});
export type PageOverrides = z.infer<typeof PageOverrides>;

/** A picture that was made for this output. Its bytes are stored apart, under the same id. */
export const ImageRef = z.object({ id: z.string().regex(/^[\w-]{1,60}$/), alt: z.string().max(300) });
export type ImageRef = z.infer<typeof ImageRef>;

/** How a picture is laid out. Colours come from the brand only, so every choice stays on brand. */
export const CreativeDesign = z.object({
  text: z.string().max(120),
  background: z.enum(["main", "deep", "tint", "accent"]),
  layout: z.enum(["top", "middle", "bottom"]),
  picture: z.boolean(),
  image: ImageRef,
}).partial();
export type CreativeDesign = z.infer<typeof CreativeDesign>;

export const AdCreative = z.object({
  type: z.literal("ad"),
  format: z.enum(["search", "image", "chat"]),
  fields: z.record(z.string(), z.union([z.string(), z.array(z.string())])),
  destination: z.string(),
  design: CreativeDesign.optional(),
});
export type AdCreative = z.infer<typeof AdCreative>;

export const SocialPost = z.object({
  type: z.literal("post"),
  format: z.enum(["image", "carousel", "thread", "note"]),
  title: z.string().optional(),
  caption: z.string(),
  slides: z.array(z.string()).optional(),
  hashtags: z.array(z.string()),
  design: CreativeDesign.optional(),
  /** null means nobody has decided yet, which blocks publishing (SOC-06). */
  disclosure: z.object({ ai: z.boolean().nullable(), commercial: z.boolean().nullable() }),
});
export type SocialPost = z.infer<typeof SocialPost>;

export const VideoScript = z.object({
  type: z.literal("video_script"),
  hook: z.string(),
  scenes: z.array(
    z.object({ seconds: z.number().positive(), shot: z.string(), onScreen: z.string(), spoken: z.string() }),
  ),
  caption: z.string(),
  disclosure: z.object({ ai: z.boolean().nullable(), commercial: z.boolean().nullable() }),
});
export type VideoScript = z.infer<typeof VideoScript>;

export const VariantContent = z.discriminatedUnion("type", [PageOverrides, AdCreative, SocialPost, VideoScript]);
export type VariantContent = z.infer<typeof VariantContent>;

export const Issue = z.object({ code: z.string(), severity: z.enum(["block", "warn"]), message: z.string() });
export type Issue = z.infer<typeof Issue>;

export const VariantStatus = z.enum([
  "draft",
  "generating",
  "needs_review",
  "approved",
  "publishing",
  "live",
  "paused",
  "failed",
  "rejected",
  "archived",
]);
export type VariantStatus = z.infer<typeof VariantStatus>;

export const Variant = z.object({
  id: z.string(),
  workspaceId: z.string(),
  signalUnitId: z.string(),
  packId: z.string(),
  channel: Channel,
  locale: z.string(),
  brandVersion: z.number().int(),
  version: z.number().int(),
  content: VariantContent,
  claims: z.array(z.object({ text: z.string(), evidenceId: z.string().nullable() })),
  hypothesis: z.string().optional(),
  issues: z.array(Issue),
  contentHash: z.string(),
  status: VariantStatus,
});
export type Variant = z.infer<typeof Variant>;

export const Approval = z.object({
  id: z.string(),
  variantId: z.string(),
  contentHash: z.string(),
  userId: z.string(),
  decision: z.enum(["approved", "rejected"]),
  note: z.string().optional(),
  at: z.string(),
});
export type Approval = z.infer<typeof Approval>;
