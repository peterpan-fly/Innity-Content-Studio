import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true });
const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => ts("created_at").notNull().defaultNow();

// ---- Sign-in tables, owned by Better Auth and written only by the ics_auth role.
export const user = pgTable("user", {
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const session = pgTable(
  "session",
  {
    id: id(),
    expiresAt: ts("expires_at").notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
);
export const account = pgTable(
  "account",
  {
    id: id(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: ts("access_token_expires_at"),
    refreshTokenExpiresAt: ts("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
);
export const verification = pgTable("verification", {
  id: id(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
export const rateLimit = pgTable("rate_limit", {
  id: id(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

// ---- Organisation level (ACC-01)
export const organization = pgTable("organization", { id: id(), name: text("name").notNull(), createdAt: createdAt() });

export const platformStaff = pgTable(
  "platform_staff",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["operator", "platform_admin"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [check("platform_staff_role", sql`${t.role} in ('operator','platform_admin')`)],
);

export const organizationOwner = pgTable(
  "organization_owner",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId] })],
);

export const workspace = pgTable(
  "workspace",
  {
    id: id(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organization.id),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    website: text("website").notNull(),
    serviceMode: text("service_mode", { enum: ["managed", "self_service"] }).notNull(),
    suspended: boolean("suspended").notNull().default(false),
    /** A sample client. Its websites, writers and results are simulated and never reach a real service. */
    demo: boolean("demo").notNull().default(false),
    plan: text("plan").notNull().default("contract"),
    monthlyCredits: integer("monthly_credits").notNull().default(1000),
    closingAt: ts("closing_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.organizationId),
    check("workspace_service_mode", sql`${t.serviceMode} in ('managed','self_service')`),
    check("workspace_slug", sql`${t.slug} ~ '^[a-z0-9]+$'`),
  ],
);

const workspaceId = () =>
  uuid("workspace_id")
    .notNull()
    .references(() => workspace.id, { onDelete: "cascade" });

// ---- Workspace level. Every table below has workspace_id and a row-level security policy.
export const workspaceMembership = pgTable(
  "workspace_membership",
  {
    workspaceId: workspaceId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["workspace_admin", "campaign_manager", "content_lead", "approver"] }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.userId] }),
    index().on(t.userId),
    check(
      "workspace_membership_role",
      sql`${t.role} in ('workspace_admin','campaign_manager','content_lead','approver')`,
    ),
  ],
);

export const staffAssignment = pgTable(
  "staff_assignment",
  {
    workspaceId: workspaceId(),
    userId: uuid("user_id")
      .notNull()
      .references(() => platformStaff.userId, { onDelete: "cascade" }),
    /** Set only by a client admin: the recorded delegation in ACC-04. */
    canApprove: boolean("can_approve").notNull().default(false),
    delegatedBy: uuid("delegated_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index().on(t.userId)],
);

export const accessGrant = pgTable(
  "access_grant",
  {
    id: id(),
    workspaceId: workspaceId(),
    staffUserId: uuid("staff_user_id")
      .notNull()
      .references(() => platformStaff.userId, { onDelete: "cascade" }),
    level: text("level", { enum: ["view", "edit"] }).notNull(),
    reason: text("reason").notNull(),
    grantedBy: uuid("granted_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    expiresAt: ts("expires_at")
      .notNull()
      .default(sql`now() + interval '24 hours'`),
    revokedAt: ts("revoked_at"),
  },
  (t) => [
    index().on(t.workspaceId, t.staffUserId),
    check("access_grant_level", sql`${t.level} in ('view','edit')`),
    check("access_grant_max_7_days", sql`${t.expiresAt} <= ${t.createdAt} + interval '7 days'`),
  ],
);

export const invitation = pgTable(
  "invitation",
  {
    id: id(),
    workspaceId: workspaceId(),
    email: text("email").notNull(),
    /** "owner" makes the person an owner of the whole organisation. */
    role: text("role").notNull(),
    status: text("status", { enum: ["pending", "accepted", "revoked"] })
      .notNull()
      .default("pending"),
    invitedBy: uuid("invited_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
    expiresAt: ts("expires_at")
      .notNull()
      .default(sql`now() + interval '7 days'`),
  },
  (t) => [
    index().on(t.workspaceId),
    check(
      "invitation_role",
      sql`${t.role} in ('owner','workspace_admin','campaign_manager','content_lead','approver')`,
    ),
  ],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: id(),
    workspaceId: workspaceId(),
    actorUserId: uuid("actor_user_id").references(() => user.id),
    actorLabel: text("actor_label").notNull(),
    actorIsStaff: boolean("actor_is_staff").notNull().default(false),
    action: text("action").notNull(),
    detail: text("detail").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.workspaceId, t.createdAt)],
);

export const job = pgTable(
  "job",
  {
    id: id(),
    workspaceId: workspaceId(),
    type: text("type").notNull(),
    status: text("status", { enum: ["queued", "running", "waiting", "succeeded", "failed"] })
      .notNull()
      .default("queued"),
    input: jsonb("input").notNull(),
    output: jsonb("output"),
    error: text("error"),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    runAt: ts("run_at").notNull().defaultNow(),
    leaseUntil: ts("lease_until"),
    lockToken: uuid("lock_token"),
    idempotencyKey: text("idempotency_key").notNull(),
    createdBy: uuid("created_by").references(() => user.id),
    createdAt: createdAt(),
    finishedAt: ts("finished_at"),
  },
  (t) => [
    unique("job_idempotency").on(t.workspaceId, t.type, t.idempotencyKey),
    index("job_ready").on(t.status, t.runAt),
    check("job_status", sql`${t.status} in ('queued','running','waiting','succeeded','failed')`),
  ],
);

export const jobStep = pgTable(
  "job_step",
  {
    jobId: uuid("job_id")
      .notNull()
      .references(() => job.id, { onDelete: "cascade" }),
    workspaceId: workspaceId(),
    name: text("name").notNull(),
    status: text("status", { enum: ["done", "waiting"] }).notNull(),
    output: jsonb("output"),
    decidedBy: uuid("decided_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.jobId, t.name] })],
);

export const usageEvent = pgTable(
  "usage_event",
  {
    id: id(),
    workspaceId: workspaceId(),
    kind: text("kind").notNull(),
    quantity: integer("quantity").notNull(),
    credits: integer("credits").notNull(),
    idempotencyKey: text("idempotency_key").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique("usage_event_idempotency").on(t.workspaceId, t.idempotencyKey),
    index().on(t.workspaceId, t.createdAt),
    check("usage_event_not_negative", sql`${t.quantity} >= 0 and ${t.credits} >= 0`),
  ],
);

/**
 * Content for the prototype: one row per brand, unit, variant and so on. Milestones M1 to M10 replace
 * each kind with its own table from section 9 of the PRD.
 */
export const workspaceRecord = pgTable(
  "workspace_record",
  {
    workspaceId: workspaceId(),
    kind: text("kind").notNull(),
    id: text("id").notNull(),
    data: jsonb("data").notNull(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.kind, t.id] })],
);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
/** The pictures made for a client's content. The records of kind "picture" say what each one is for. */
export const picture = pgTable(
  "picture",
  {
    workspaceId: workspaceId(),
    id: text("id").notNull(),
    mime: text("mime").notNull(),
    bytes: bytea("bytes").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.id] }), check("picture_mime", sql`${t.mime} in ('image/png', 'image/jpeg', 'image/webp')`)],
);

/** Keys for a client's own store, encrypted. The app can write them but never read them back; only the worker can. */
export const storeKey = pgTable(
  "store_key",
  {
    workspaceId: workspaceId(),
    channel: text("channel").notNull(),
    sealed: text("sealed").notNull(),
    addedBy: uuid("added_by").references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.channel] })],
);

/** Innity's own settings, one row each. Holds no client data. The app can write a sealed key but never read it back here. */
export const platformSetting = pgTable("platform_setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  sealed: text("sealed"),
  updatedBy: text("updated_by").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});
/** Who changed which setting. Rows are never changed or removed. */
export const platformLog = pgTable("platform_log", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  actorUserId: uuid("actor_user_id").notNull().references(() => user.id),
  actorLabel: text("actor_label").notNull(),
  what: text("what").notNull(),
  createdAt: createdAt(),
});

/** INV-10: the stored answer to a write, so a repeat returns it instead of writing twice. */
export const idempotencyRecord = pgTable(
  "idempotency_record",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    requestHash: text("request_hash").notNull(),
    response: jsonb("response"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.key] })],
);
