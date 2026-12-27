import { z } from "zod";

export const ServiceMode = z.enum(["managed", "self_service"]);
export type ServiceMode = z.infer<typeof ServiceMode>;

export const WorkspaceRole = z.enum(["workspace_admin", "campaign_manager", "content_lead", "approver"]);
export type WorkspaceRole = z.infer<typeof WorkspaceRole>;

export const PlatformRole = z.enum(["operator", "platform_admin"]);
export type PlatformRole = z.infer<typeof PlatformRole>;

/** How a person reached a workspace. Staff arrive only by assignment or grant (INV-7). */
export const AccessVia = z.enum(["owner", "member", "assignment", "grant"]);
export type AccessVia = z.infer<typeof AccessVia>;

export type EffectiveRole = "owner" | WorkspaceRole | "operator" | "operator_delegate" | "support_view" | "support_edit";
export type Permission = "view" | "edit" | "approve" | "publish" | "admin";

const PERMISSIONS: Record<EffectiveRole, readonly Permission[]> = {
  owner: ["view", "edit", "approve", "publish", "admin"],
  workspace_admin: ["view", "edit", "approve", "publish", "admin"],
  campaign_manager: ["view", "edit", "publish"],
  content_lead: ["view", "edit"],
  approver: ["view", "approve", "publish"],
  // An operator never approves client work without a recorded delegation (ACC-04).
  operator: ["view", "edit", "publish"],
  operator_delegate: ["view", "edit", "approve", "publish"],
  support_view: ["view"],
  support_edit: ["view", "edit"],
};

export const permissionsFor = (role: EffectiveRole): readonly Permission[] => PERMISSIONS[role];

export const ROLE_LABEL: Record<EffectiveRole | PlatformRole, string> = {
  owner: "Organisation owner",
  workspace_admin: "Workspace admin",
  campaign_manager: "Campaign manager",
  content_lead: "Content lead",
  approver: "Approver",
  operator: "Innity operator",
  operator_delegate: "Innity operator, may approve",
  support_view: "Innity support, view only",
  support_edit: "Innity support, can edit",
  platform_admin: "Innity platform admin",
};

export interface Access {
  via: AccessVia;
  role: EffectiveRole;
  permissions: readonly Permission[];
  expiresAt?: string;
}

/** Words the studio's own addresses use, so no brand may have them as its address. */
export const RESERVED_SLUGS = ["all", "home", "clients"];

/** Account-level writes: people, access, limits and service mode. */
export const AccountCommand = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("client.create"),
    organisation: z.string().trim().min(2).max(80),
    brand: z.string().trim().min(2).max(80),
    website: z.url(),
    serviceMode: ServiceMode,
    ownerEmail: z.email(),
  }),
  z.object({ type: z.literal("staff.assign"), workspaceId: z.string(), userId: z.string() }),
  z.object({ type: z.literal("staff.unassign"), workspaceId: z.string(), userId: z.string() }),
  z.object({ type: z.literal("limits.set"), workspaceId: z.string(), monthlyCredits: z.number().int().min(0).max(1_000_000) }),
  z.object({ type: z.literal("workspace.suspend"), workspaceId: z.string(), suspended: z.boolean() }),
  z.object({ type: z.literal("delegation.set"), workspaceId: z.string(), userId: z.string(), canApprove: z.boolean() }),
  z.object({
    type: z.literal("grant.create"),
    workspaceId: z.string(),
    staffEmail: z.email(),
    level: z.enum(["view", "edit"]),
    hours: z.number().int().min(1).max(168).default(24),
    reason: z.string().trim().min(3).max(200),
  }),
  z.object({ type: z.literal("grant.revoke"), workspaceId: z.string(), grantId: z.string() }),
  z.object({ type: z.literal("invite.create"), workspaceId: z.string(), email: z.email(), role: WorkspaceRole }),
  z.object({ type: z.literal("invite.revoke"), workspaceId: z.string(), invitationId: z.string() }),
  z.object({ type: z.literal("member.role"), workspaceId: z.string(), userId: z.string(), role: WorkspaceRole }),
  z.object({ type: z.literal("member.remove"), workspaceId: z.string(), userId: z.string() }),
  z.object({ type: z.literal("mode.switch"), workspaceId: z.string(), serviceMode: ServiceMode }),
  z.object({ type: z.literal("plan.change"), workspaceId: z.string(), plan: z.enum(["trial", "starter", "growth", "contract"]) }),
  z.object({ type: z.literal("closure.request"), workspaceId: z.string() }),
  z.object({ type: z.literal("closure.cancel"), workspaceId: z.string() }),
]);
export type AccountCommand = z.infer<typeof AccountCommand>;

export interface WorkspaceSummary {
  id: string;
  slug: string;
  name: string;
  organisationId: string;
  organisation: string;
  website: string;
  serviceMode: ServiceMode;
  suspended: boolean;
  plan: string;
  monthlyCredits: number;
  closingAt: string | null;
  /** Who writes: the fixed demo writers, a real AI model, or nobody because the server has none set up. */
  writing: "demo" | "real" | "off";
  /** The same for pictures, which can come from another service. */
  pictures: "demo" | "real" | "off";
  /** null for a platform admin, who sees that a client exists but none of its content. */
  access: Access | null;
}
export interface Person {
  id: string;
  name: string;
  email: string;
}
export interface MemberRow extends Person {
  role: WorkspaceRole | "owner";
}
export interface AssignmentRow extends Person {
  workspaceId: string;
  canApprove: boolean;
}
export interface GrantRow {
  id: string;
  staff: Person;
  level: "view" | "edit";
  reason: string;
  expiresAt: string;
  revokedAt: string | null;
}
export interface InvitationRow {
  id: string;
  email: string;
  role: string;
  status: "pending" | "accepted" | "revoked";
  expiresAt: string;
  link?: string;
}
export interface AuditRow {
  id: string;
  at: string;
  actor: string;
  actorIsStaff: boolean;
  action: string;
  detail: string;
}
export interface UsageRow {
  kind: string;
  quantity: number;
  credits: number;
}
export interface Me extends Person {
  platformRole: PlatformRole | null;
}
export interface Session {
  me: Me;
  workspaces: WorkspaceSummary[];
  /** Platform admins only. */
  staff: (Person & { platformRole: PlatformRole })[];
  assignments: AssignmentRow[];
}
export interface WorkspaceAccount {
  members: MemberRow[];
  assignments: AssignmentRow[];
  grants: GrantRow[];
  invitations: InvitationRow[];
  audit: AuditRow[];
  usage: UsageRow[];
  creditsUsed: number;
}

export class AppError extends Error {
  constructor(
    readonly code: "not_found" | "forbidden" | "invalid" | "conflict" | "limit" | "unauthenticated",
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}
/** Next.js can load this file more than once, so `instanceof` misses errors made in another bundle. */
export const isAppError = (e: unknown): e is AppError => e instanceof Error && e.name === "AppError" && "code" in e;
