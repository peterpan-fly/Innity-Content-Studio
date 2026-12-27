import { z } from "zod";
import { Channel, Evidence, PromptOutcomeType } from "@ics/schemas";
import { PRODUCT_COMMANDS } from "./products.ts";

const text = (max = 500) => z.string().trim().min(1).max(max);
const Hex = z.string().regex(/^#[0-9a-f]{6}$/i, "Enter a colour such as #3451d1");
const c = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.object({ type: z.literal(type), ...shape });

export const Command = z.discriminatedUnion("type", [
  z.discriminatedUnion("field", [
    c("brand.update", { field: z.enum(["tagline", "tone", "disclaimer"]), value: text(600) }),
    c("brand.update", { field: z.enum(["valueProps", "competitors", "bannedWords"]), value: z.array(text(200)).max(40) }),
  ]),
  c("brand.lock", { field: text(40), locked: z.boolean() }),
  c("brand.look", { main: Hex, accent: Hex, headingFont: z.string().trim().regex(/^[\w -]{2,40}$/, "Enter a font name, such as Figtree") }),
  c("brand.regulated", { required: z.boolean() }),
  c("brand.recrawl", {}),
  c("evidence.save", {
    id: z.string().optional(),
    evidence: z
      .object({ type: Evidence.shape.type, statement: text(300), quote: text(500), sourceUrl: z.url().optional(), fileId: z.string().min(1).optional() })
      .refine((e) => Boolean(e.sourceUrl || e.fileId), "Add a source link"),
  }),
  c("evidence.remove", { id: z.string() }),
  c("note.add", { text: text() }),
  c("suggestion.decide", { id: z.string(), accept: z.boolean() }),
  c("campaign.create", { name: text(80), goal: text(200), input: text(40), offer: z.string().trim().max(80).optional() }),
  c("signals.import", { campaignId: z.string(), source: z.enum(["ads", "prompts", "accounts", "brief"]), platform: z.string().max(20).optional(), text: text(200_000) }),
  c("brief.answer", { campaignId: z.string(), field: z.enum(["audience", "offer"]), answer: text(120) }),
  c("unit.select", { unitIds: z.array(z.string()).max(2000), selected: z.boolean() }),
  c("unit.archive", { unitId: z.string() }),
  c("plan.build", { campaignId: z.string(), channels: z.array(Channel).min(1) }),
  c("plan.accept", { campaignId: z.string() }),
  c("plan.generate", { campaignId: z.string(), scope: z.enum(["samples", "rest"]) }),
  c("run.advance", { runId: z.string() }),
  c("variant.edit", { variantId: z.string(), path: z.array(z.union([z.string(), z.number().int().nonnegative()])).min(1).max(6), value: z.union([z.string().max(5000), z.boolean(), z.array(z.string().max(500)).max(30)]) }),
  c("variant.chat", { variantId: z.string(), text: text() }),
  c("variant.restore", { variantId: z.string(), version: z.number().int() }),
  c("variant.fix_all", { variantIds: z.array(z.string()).min(1).max(500), find: z.string().min(1).max(200), replace: z.string().max(200) }),
  c("variant.comment", { variantId: z.string(), text: text(1000) }),
  c("variant.regulatory", { variantId: z.string(), value: text(40) }),
  c("variant.approve", { items: z.array(z.object({ variantId: z.string(), contentHash: z.string() })).min(1).max(500) }),
  c("variant.reject", { variantId: z.string(), reason: text() }),
  c("review_link.create", { campaignId: z.string() }),
  c("review_link.revoke", { id: z.string() }),
  c("base.edit", { basePageId: z.string(), blockId: z.string(), data: z.object({ headline: z.string(), subhead: z.string(), title: z.string(), text: z.string(), cta: z.string() }).partial() }),
  c("base.move", { basePageId: z.string(), blockId: z.string(), by: z.union([z.literal(1), z.literal(-1)]) }),
  c("base.lock", { basePageId: z.string(), blockId: z.string(), locked: z.boolean() }),
  c("prompt.set_outcome", { unitId: z.string(), outcome: PromptOutcomeType, reason: z.string().trim().max(200).optional() }),
  c("prompt.allow_indexing", { unitId: z.string(), allowed: z.boolean() }),
  c("visibility.sample", { unitId: z.string() }),
  c("page.publish", { variantId: z.string() }),
  c("page.unpublish", { slug: z.string() }),
  c("page.rollback", { slug: z.string() }),
  c("export.create", { campaignId: z.string(), channel: Channel }),
  c("push.dry_run", { campaignId: z.string(), platform: z.string(), mode: z.enum(["copy", "urls"]) }),
  c("push.apply", { id: z.string() }),
  c("post.schedule", { variantId: z.string(), at: z.iso.datetime({ offset: true }) }),
  c("post.unschedule", { variantId: z.string() }),
  c("post.mark", { variantId: z.string(), status: z.enum(["published", "failed"]), note: z.string().max(200).optional() }),
  c("connection.set", { id: z.string(), connected: z.boolean() }),
  c("settings.update", {
    changes: z.object({
      bots: z.object({ search: z.boolean(), ads: z.boolean(), training: z.boolean() }).partial(),
      weeklyIndexCap: z.number().int().min(0).max(100),
      evidenceMaxAgeDays: z.number().int().min(30).max(730),
      minSessions: z.number().int().min(100).max(100_000),
      minConversions: z.number().int().min(5).max(10_000),
    }).partial(),
  }),
  c("domain.add", { host: z.string().trim().toLowerCase().regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/, "Enter a domain such as go.example.com") }),
  c("domain.verify", { id: z.string() }),
  c("token.create", { name: text(60), scopes: z.array(text(40)).min(1) }),
  c("token.revoke", { id: z.string() }),
  c("webhook.add", { url: z.url({ protocol: /^https$/ }), events: z.array(text(40)).min(1) }),
  ...PRODUCT_COMMANDS,
]);
export type Command = z.infer<typeof Command>;
