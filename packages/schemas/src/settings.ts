import { z } from "zod";
import { AI_PROVIDERS, AI_PROVIDER_IDS, IMAGE_PROVIDER_IDS, placeOf, type AiProviderId } from "./ai-providers.ts";

// ---- Advertising approval

export const PRODUCT_KINDS = { medicine: "Medicine", traditional: "Traditional medicine", supplement: "Health supplement", device: "Medical device", service: "Health service, such as a clinic", cosmetic: "Cosmetic", food: "Food or drink", other: "Anything else" } as const;
export const ProductKind = z.enum(["medicine", "traditional", "supplement", "device", "service", "cosmetic", "food", "other"]);
export type ProductKind = z.infer<typeof ProductKind>;
export const CONTENT_KINDS = { pages: "Landing pages", ads: "Ads", posts: "Social posts", listings: "Shop listings" } as const;
export const ContentKind = z.enum(["pages", "ads", "posts", "listings"]);
export type ContentKind = z.infer<typeof ContentKind>;

/** The kinds a KKLIU number is about. Leaving one of them out takes a named person and a date. */
export const HEALTH_KINDS: readonly ProductKind[] = ["medicine", "traditional", "supplement", "device", "service"];
export const asksLess = (r: { products: readonly ProductKind[]; content: readonly ContentKind[] }) => HEALTH_KINDS.some((k) => !r.products.includes(k)) || ContentKind.options.some((k) => !r.content.includes(k));
/**
 * What needs a KKLIU number, for the clients that have advertising approval turned on. It is off for
 * every new client: most industries have no such rule.
 */
export const ApprovalRules = z
  .object({
    products: z.array(ProductKind),
    content: z.array(ContentKind),
    /** What a number looks like. Each # stands for one digit. */
    format: z.string().trim().regex(/^[A-Za-z0-9 /#.-]{3,40}$/, "Use letters, numbers, spaces, slashes, dots and dashes, with # for each digit.").refine((f) => f.includes("#"), "Put a # for each digit."),
    confirmedBy: z.string().trim().max(200),
    confirmedOn: z.union([z.literal(""), z.iso.date()]),
  })
  .refine((r) => !asksLess(r) || (r.confirmedBy.length >= 3 && r.confirmedOn), "Say who confirmed this and when before health adverts go out without a number.");
export type ApprovalRules = z.infer<typeof ApprovalRules>;
export const APPROVAL_RULES: ApprovalRules = { products: [...HEALTH_KINDS], content: ContentKind.options, format: "KKLIU ####/####", confirmedBy: "", confirmedOn: "" };
export const fitsFormat = (format: string, value: string) => new RegExp(`^${format.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replaceAll("#", "\\d")}$`).test(value);
export const formatExample = (format: string) => { let n = 0; return format.replaceAll("#", () => "12342026"[n++ % 8]!); };

// ---- What new clients start with

export const TIME_ZONES = { "Asia/Kuala_Lumpur": "Malaysia", "Asia/Singapore": "Singapore", "Asia/Jakarta": "Indonesia (west)", "Asia/Bangkok": "Thailand", "Asia/Ho_Chi_Minh": "Vietnam", "Asia/Manila": "Philippines", "Asia/Hong_Kong": "Hong Kong", "Asia/Taipei": "Taiwan" } as const;
export const ClientDefaults = z.object({
  monthlyCredits: z.number().int().min(0).max(1_000_000),
  timezone: z.enum(Object.keys(TIME_ZONES) as [keyof typeof TIME_ZONES]),
  weeklyIndexCap: z.number().int().min(0).max(100),
  xhsPerWeek: z.number().int().min(0).max(21),
  evidenceMaxAgeDays: z.number().int().min(30).max(730),
  minSessions: z.number().int().min(100).max(100_000),
  minConversions: z.number().int().min(5).max(10_000),
  internalCheck: z.boolean(),
  /** For every client, not only new ones. The PRD allows 7 days at most (ACC-03). */
  supportHours: z.number().int().min(1).max(168),
  inviteDays: z.number().int().min(1).max(30),
});
export type ClientDefaults = z.infer<typeof ClientDefaults>;
export const CLIENT_DEFAULTS: ClientDefaults = { monthlyCredits: 1000, timezone: "Asia/Kuala_Lumpur", weeklyIndexCap: 10, xhsPerWeek: 3, evidenceMaxAgeDays: 180, minSessions: 1000, minConversions: 25, internalCheck: false, supportHours: 168, inviteDays: 7 };

/** The settings every workspace follows. Holds no keys, so every signed-in person may see it. */
export interface Policy {
  id: "policy";
  approval: ApprovalRules;
  clients: ClientDefaults;
}
export const DEFAULT_POLICY: Policy = { id: "policy", approval: APPROVAL_RULES, clients: CLIENT_DEFAULTS };

// ---- Marketplace partner accounts

export const PartnerChannel = z.enum(["shopee", "lazada", "tiktok_shop"]);
export type PartnerChannel = z.infer<typeof PartnerChannel>;
export const PARTNERS: Record<PartnerChannel, { name: string; id: string; secret: string; serviceId?: string; where: string; site: string }> = {
  shopee: { name: "Shopee", id: "Partner ID", secret: "Partner key", where: "On Shopee Open Platform, under App Management, App List.", site: "https://open.shopee.com" },
  lazada: { name: "Lazada", id: "App key", secret: "App secret", where: "On Lazada Open Platform, in the app's details.", site: "https://open.lazada.com" },
  tiktok_shop: { name: "TikTok Shop", id: "App key", secret: "App secret", serviceId: "Service ID", where: "In TikTok Shop Partner Center, in the app's Credentials block. The service ID is beside the app's name.", site: "https://partner.tiktokshop.com" },
};

// ---- Commands

const key = z.string().trim().min(8, "That key looks too short. Copy the whole key.").max(4000).regex(/^[\x21-\x7e]+$/, "A key has no spaces or special letters. Copy it again.");
const AiTarget = {
  provider: z.enum(AI_PROVIDER_IDS),
  region: z.string().trim().regex(/^[a-z]{2}(-[a-z]+)+-\d$/, "Use a region code such as ap-southeast-5.").optional(),
  place: z.string().max(20).optional(),
  baseUrl: z.string().trim().max(300).optional(),
  /** Left out to keep the saved key. */
  key: key.optional(),
};
const AiChoice = { ...AiTarget, model: z.string().trim().min(2, "Enter the model's name.").max(200).regex(/^\S+$/, "A model name has no spaces."), acceptAbroad: z.boolean() };
const ImageTarget = { ...AiTarget, provider: z.enum(AI_PROVIDER_IDS).refine((p) => IMAGE_PROVIDER_IDS.includes(p), "This provider can't make pictures. Choose another one.") };
export const SettingsCommand = z.discriminatedUnion("type", [
  z.object({ type: z.literal("ai.models"), ...AiTarget }),
  z.object({ type: z.literal("ai.save"), ...AiChoice }),
  z.object({ type: z.literal("ai.check") }),
  z.object({ type: z.literal("ai.remove") }),
  /** The service that makes pictures. It can be another provider, because many text services can't draw. */
  z.object({ type: z.literal("image.models"), ...ImageTarget }),
  z.object({ type: z.literal("image.save"), ...AiChoice, ...ImageTarget }),
  z.object({ type: z.literal("image.check") }),
  z.object({ type: z.literal("image.remove") }),
  z.object({ type: z.literal("approval.save"), rules: ApprovalRules }),
  z.object({ type: z.literal("clients.save"), defaults: ClientDefaults }),
  z.object({
    type: z.literal("partner.save"), channel: PartnerChannel, mode: z.enum(["live", "test"]),
    id: z.string().trim().min(3, "Enter the ID.").max(100).regex(/^[\w-]+$/, "An ID uses letters, numbers and dashes only."),
    serviceId: z.string().trim().max(100).regex(/^[\w-]*$/, "An ID uses letters, numbers and dashes only.").optional(), key: key.optional(),
  }).refine((c) => c.channel !== "tiktok_shop" || c.serviceId, "Enter the service ID."),
  z.object({ type: z.literal("partner.remove"), channel: PartnerChannel }),
]);
export type SettingsCommand = z.infer<typeof SettingsCommand>;
export type AiTarget = Pick<Extract<SettingsCommand, { type: "ai.save" }>, "provider" | "region" | "place" | "baseUrl">;

/** The address keys and text will go to, or a reason why it can't be used. */
export function aiAddress(t: AiTarget): { baseUrl?: string; region?: string; problem?: string } {
  if (t.provider === "bedrock") return t.region ? { region: t.region } : { problem: "Choose the AWS region." };
  if (t.provider === "anthropic") return {};
  const typed = AI_PROVIDERS[t.provider].address;
  if (!typed) return { baseUrl: placeOf(t.provider, t.place)!.baseUrl };
  let url: URL;
  try { url = new URL(t.baseUrl ?? ""); } catch { return { problem: `Enter the full address, such as ${typed.hint}.` }; }
  if (url.username || url.password || url.search || url.hash) return { problem: "Enter only the address, without a password, a question mark or a hash." };
  if (typed.endsWith.length && !typed.endsWith.some((e) => url.hostname.endsWith(e))) return { problem: `The address must look like ${typed.hint}.` };
  return { baseUrl: url.href.replace(/\/+$/, "") };
}
/** Saved text stays in Malaysia only with Bedrock's Malaysia region. */
export const staysInMalaysia = (t: AiTarget) => AI_PROVIDERS[t.provider].keptInMalaysia && t.region === "ap-southeast-5";
export const aiWhere = (t: AiTarget) => (t.provider === "bedrock" && t.region !== "ap-southeast-5" ? `Text is kept in the AWS region ${t.region ?? "you choose"}, not in Malaysia.` : placeOf(t.provider, t.place)?.where ?? AI_PROVIDERS[t.provider].where);
export const NEEDS_ACCEPT = "This choice keeps client text outside Malaysia. Tick the box to say that Innity accepts this.";

// ---- What the settings screen shows. Keys never come back, only their last characters.

export interface Saved { at: string; by: string }
export interface AiSaved extends AiTarget { provider: AiProviderId; model: string; keyEnd: string }
/** `auto` means it was switched on with the key of the AI service, and nobody chose it by hand. */
export interface ImageSaved extends AiSaved { auto?: boolean }
export interface PartnerSaved { channel: PartnerChannel; mode: "live" | "test"; id: string; serviceId?: string; keyEnd: string }
export interface SettingsView {
  /** The clickable prototype takes no keys. */
  demo: boolean;
  /** False when the server has no secret to encrypt keys with. */
  canKeepKeys: boolean;
  /** `broken` means the key can't be read any more, because the server's secret changed. */
  ai: (AiSaved & Saved & { broken: boolean }) | null;
  images: (ImageSaved & Saved & { broken: boolean }) | null;
  /** Somebody turned pictures off, so a new AI key doesn't turn them on again. */
  imagesOff: boolean;
  serverImages: { provider: string; model: string } | null;
  /** Set in the server's own settings, and used only while nothing is saved here. */
  serverAi: { provider: string; model: string } | null;
  partners: (PartnerSaved & Saved)[];
  approval: ApprovalRules;
  clients: ClientDefaults;
  log: (Saved & { what: string })[];
}

/** One line for the change history. Never includes a key. */
export function describeChange(c: SettingsCommand): string {
  switch (c.type) {
    case "ai.save": return `AI service set to ${AI_PROVIDERS[c.provider].name}, ${c.model}${staysInMalaysia(c) ? "" : ", accepting that text is kept outside Malaysia"}`;
    case "ai.remove": return "AI service removed";
    case "image.save": return `Picture service set to ${AI_PROVIDERS[c.provider].name}, ${c.model}, accepting that requests are kept outside Malaysia`;
    case "image.remove": return "Pictures turned off";
    case "approval.save": {
      const words = [c.rules.products.map((o) => PRODUCT_KINDS[o]), c.rules.content.map((o) => CONTENT_KINDS[o])].map((l) => l.join(", ").toLowerCase() || "nothing");
      return `KKLIU numbers needed for ${words[0]}, in ${words[1]}${c.rules.confirmedBy && `, confirmed by ${c.rules.confirmedBy}`}`;
    }
    case "clients.save": return "Defaults for clients changed";
    case "partner.save": return `${PARTNERS[c.channel].name} partner account saved (${c.mode === "live" ? "live" : "test"})`;
    case "partner.remove": return `${PARTNERS[c.channel].name} partner account removed`;
    default: return "";
  }
}
