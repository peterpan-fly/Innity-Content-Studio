import { randomUUID } from "node:crypto";
import { StoreKeys, openStore, seal, sealedFor, storeProblem, type ConnectorOptions } from "@ics/commerce";
import { ModelError, editContentByChat, toDraft, type ImageModel, type Model } from "@ics/ai";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { enterWorkspace, schema, type AppDb, type Tx } from "@ics/db";
import { Command, SALES_CHANNELS, SalesChannel, blankState, feedText, policyOf, run, shopOf, type Context, type Feed, type PublishedPage, type State } from "@ics/prototype";
import {
  AccountCommand, AppError, RESERVED_SLUGS, contentHash, permissionsFor,
  type Access, type AccessVia, type EffectiveRole, type Me, type Session, type WorkspaceAccount, type WorkspaceSummary,
} from "@ics/schemas";
import { NO_AI, createAiSource } from "./ai-source.ts";
import { inviteToken, readInviteToken } from "./invites.ts";
import { startWork } from "./jobs.ts";
import { applyChat, brandData, chatLabel, draftFaults, pageDraftOf } from "./live.ts";
import { createSettings } from "./settings.ts";
import { loadPolicy, loadState, lockWorkspace, recordUsage, saveState, usageThisMonth } from "./state.ts";

const s = schema;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notFound = () => new AppError("not_found", "That workspace wasn't found.");
const iso = (d: Date | string) => new Date(d).toISOString();

async function readAccess(tx: Tx, workspaceId: string): Promise<Access | null> {
  const { rows } = await tx.execute<{ via: AccessVia; role: EffectiveRole; expires_at: string | null }>(sql`select * from app.access(${workspaceId}::uuid)`);
  const row = rows[0];
  return row ? { via: row.via, role: row.role, permissions: permissionsFor(row.role), expiresAt: row.expires_at ? iso(row.expires_at) : undefined } : null;
}
async function readMe(tx: Tx, userId: string): Promise<Me> {
  const [me] = await tx
    .select({ id: s.user.id, name: s.user.name, email: s.user.email, platformRole: s.platformStaff.role })
    .from(s.user)
    .leftJoin(s.platformStaff, eq(s.platformStaff.userId, s.user.id))
    .where(eq(s.user.id, userId));
  if (!me) throw new AppError("unauthenticated", "Sign in to continue.");
  return me;
}
const summarySelect = (tx: Tx) =>
  tx
    .select({
      id: s.workspace.id, slug: s.workspace.slug, name: s.workspace.name, organisationId: s.organization.id, organisation: s.organization.name, website: s.workspace.website,
      serviceMode: s.workspace.serviceMode, suspended: s.workspace.suspended, plan: s.workspace.plan, monthlyCredits: s.workspace.monthlyCredits, closingAt: s.workspace.closingAt, demo: s.workspace.demo,
    })
    .from(s.workspace)
    .innerJoin(s.organization, eq(s.organization.id, s.workspace.organizationId));

interface Entered {
  me: Me;
  access: Access;
  workspace: Omit<WorkspaceSummary, "access" | "writing" | "pictures"> & { demo: boolean };
}
/** The only way into a workspace. No access looks exactly like no workspace (ACC-03). */
async function enter(tx: Tx, userId: string, workspaceId: string): Promise<Entered> {
  if (!UUID.test(workspaceId)) throw notFound();
  await enterWorkspace(tx, workspaceId);
  const access = await readAccess(tx, workspaceId);
  if (!access) throw notFound();
  const me = await readMe(tx, userId);
  const [row] = await summarySelect(tx).where(eq(s.workspace.id, workspaceId));
  if (!row) throw notFound();
  if (access.via === "assignment" || access.via === "grant") {
    const { rows } = await tx.execute(sql`select 1 from audit_log where workspace_id = ${workspaceId} and actor_user_id = ${userId}
      and action = 'workspace.opened' and created_at > now() - interval '10 minutes' limit 1`);
    if (!rows.length) await audit(tx, me, workspaceId, "workspace.opened", access.via === "grant" ? "Through a support grant" : "Through an assignment");
  }
  return { me, access, workspace: { ...row, closingAt: row.closingAt ? iso(row.closingAt) : null } };
}
/** A client that nobody has worked on yet has no rows. Its first command saves this starting point. */
const started = (state: State, w: Entered["workspace"]) => (state.brand.brand ? state : { ...blankState(w, new Date(), policyOf(state).clients), policy: state.policy });
const audit = (tx: Tx, me: Me, workspaceId: string, action: string, detail = "") =>
  tx.insert(s.auditLog).values({ workspaceId, actorUserId: me.id, actorLabel: me.name, actorIsStaff: me.platformRole !== null, action, detail });

export interface CoreOptions {
  db: AppDb;
  inviteSecret: string;
  baseUrl: string;
  /** The AI service from the server's own settings, used while none is saved on the Settings screen. Demo clients never use it. */
  model?: Model | null;
  images?: ImageModel | null;
  /** What `model` and `images` are, for the Settings screen. */
  serverAi?: { provider: string; model: string } | null;
  serverImages?: { provider: string; model: string } | null;
  /** Encrypts the keys of clients' stores, the AI service and partner accounts, or null when none is set. */
  storeSecret?: string | null;
  /** For tests only. */
  stores?: ConnectorOptions;
  allowPrivate?: readonly string[];
}
const CHAT_CREDITS = 1;
const NEEDS_AI = new Set(["brand.recrawl", "plan.generate", "variant.chat"]);
export function createCore({ db, inviteSecret, baseUrl, model = null, images = null, serverAi = null, serverImages = null, storeSecret = null, stores, allowPrivate }: CoreOptions) {
  const ai = createAiSource({ model, images, secret: storeSecret, allowPrivate });
  const settings = createSettings({ db, ai, secret: storeSecret, serverAi, serverImages, allowPrivate, readMe });
  const summaryOf = <T extends { demo: boolean }>({ demo, ...w }: T, writes: boolean, draws: boolean) => { const by = (on: boolean) => (demo ? "demo" as const : on ? "real" as const : "off" as const); return { ...w, writing: by(writes), pictures: by(draws) }; };
  const linkFor = (id: string) => `${baseUrl}/invite/${inviteToken(inviteSecret, id)}`;

  /** INV-10. The answer is saved in the same transaction as the write itself. */
  async function once<T>(tx: Tx, userId: string, key: string | undefined, request: unknown, fn: () => Promise<T>): Promise<T> {
    if (!key) return fn();
    if (key.length > 200) throw new AppError("invalid", "The Idempotency-Key is too long.");
    const requestHash = contentHash(request);
    const mine = and(eq(s.idempotencyRecord.userId, userId), eq(s.idempotencyRecord.key, key));
    const fresh = await tx.insert(s.idempotencyRecord).values({ userId, key, requestHash }).onConflictDoNothing().returning({ key: s.idempotencyRecord.key });
    if (!fresh.length) {
      const [old] = await tx.select().from(s.idempotencyRecord).where(mine);
      if (old?.requestHash !== requestHash) throw new AppError("conflict", "This Idempotency-Key was used for a different request.");
      return old.response as T;
    }
    const response = await fn();
    await tx.update(s.idempotencyRecord).set({ response: response ?? {} }).where(mine);
    return response;
  }

  async function contextFor(tx: Tx, { me, access, workspace }: Entered): Promise<Context> {
    const { creditsUsed } = await usageThisMonth(tx, workspace.id);
    return {
      workspaceId: workspace.id, slug: workspace.slug, now: new Date(), creditsLeft: workspace.monthlyCredits - creditsUsed, suspended: workspace.suspended,
      needsVerifiedDomain: workspace.serviceMode === "self_service", live: !workspace.demo, newId: (p) => `${p}${randomUUID().replaceAll("-", "").slice(0, 12)}`,
      actor: { id: me.id, name: me.name, permissions: access.permissions },
      canWrite: workspace.demo || Boolean(await ai.forPerson(tx)), canDraw: workspace.demo || (await ai.canDraw(tx)),
    };
  }

  type ChatCommand = Extract<Command, { type: "variant.chat" }>;
  /** Asks the real model for an edit, between two transactions so none is held open. null for demo clients. */
  async function askForEdit(userId: string, workspaceId: string, cmd: ChatCommand) {
    const ready = await db.asUser(userId, async (tx) => {
      const entered = await enter(tx, userId, workspaceId);
      if (entered.workspace.demo) return null;
      const ctx = await contextFor(tx, entered);
      if (!ctx.actor.permissions.includes("edit")) throw new AppError("forbidden", "Your role can't do this here.");
      if (ctx.suspended) throw new AppError("forbidden", "This workspace is suspended. Live pages keep serving, and nothing new can be made.");
      const model = await ai.forPerson(tx);
      if (!model) throw new AppError("conflict", NO_AI);
      if (ctx.creditsLeft < CHAT_CREDITS) throw new AppError("limit", "This month's credits are used up. You can still edit by hand.");
      return { state: await loadState(tx, workspaceId), ctx, model };
    });
    if (!ready) return null;
    const { state, ctx, model } = ready;
    const v = state.variant[cmd.variantId];
    const campaign = v && state.campaign[v.campaignId];
    const unit = v && state.unit[v.signalUnitId];
    if (!v || !campaign || !unit) throw new AppError("not_found", "That variant no longer exists.");
    const current = toDraft(v.content, v.content.type === "page" ? pageDraftOf(state, v.content) : undefined);
    const answer = await editContentByChat(model, brandData(state), { channel: v.channel, locale: v.locale, offer: campaign.offer, current, request: cmd.text }, (d) => draftFaults(state, ctx, campaign, unit, v.channel, d)).catch((e: unknown) => {
      if (e instanceof ModelError) throw new AppError("conflict", e.message);
      throw e;
    });
    return { ...answer, contentHash: v.contentHash };
  }
  const saveEdit = (userId: string, workspaceId: string, cmd: ChatCommand, answer: NonNullable<Awaited<ReturnType<typeof askForEdit>>>, key?: string) =>
    db.asUser(userId, async (tx) => {
      const entered = await enter(tx, userId, workspaceId);
      return once(tx, userId, key, { workspaceId, input: cmd }, async () => {
        await lockWorkspace(tx, workspaceId);
        const before = await loadState(tx, workspaceId);
        const state = structuredClone(before);
        const v = state.variant[cmd.variantId];
        // Somebody else's edit is never overwritten by an answer to the older text.
        if (!v || v.contentHash !== answer.contentHash) throw new AppError("conflict", "This changed while the AI was writing. Ask again.");
        const ctx = await contextFor(tx, entered);
        if (!ctx.actor.permissions.includes("edit")) throw new AppError("forbidden", "Your role can't do this here.");
        if (answer.changed) {
          applyChat(state, ctx, v, answer.draft, answer.made);
          await saveState(tx, workspaceId, before, state);
          await audit(tx, entered.me, workspaceId, "variant.edited", chatLabel(state, v));
        }
        await recordUsage(tx, workspaceId, [{ kind: "edit", quantity: 1, credits: CHAT_CREDITS, key: ctx.newId("chat") }]);
        return { result: { reply: answer.reply } };
      });
    });

  return {
    session: (userId: string): Promise<Session> =>
      db.asUser(userId, async (tx) => {
        const me = await readMe(tx, userId);
        const workspaces: WorkspaceSummary[] = [];
        const [writes, draws] = [Boolean(await ai.forPerson(tx)), await ai.canDraw(tx)];
        for (const w of await summarySelect(tx).orderBy(s.workspace.createdAt, s.workspace.name))
          workspaces.push({ ...summaryOf(w, writes, draws), closingAt: w.closingAt ? iso(w.closingAt) : null, access: await readAccess(tx, w.id) });
        const admin = me.platformRole === "platform_admin";
        const person = { id: s.user.id, name: s.user.name, email: s.user.email };
        return {
          me, workspaces,
          staff: admin ? await tx.select({ ...person, platformRole: s.platformStaff.role }).from(s.platformStaff).innerJoin(s.user, eq(s.user.id, s.platformStaff.userId)).orderBy(s.user.name) : [],
          assignments: admin
            ? await tx.select({ ...person, workspaceId: s.staffAssignment.workspaceId, canApprove: s.staffAssignment.canApprove }).from(s.staffAssignment).innerJoin(s.user, eq(s.user.id, s.staffAssignment.userId))
            : [],
        };
      }),

    workspace: (userId: string, workspaceId: string): Promise<{ summary: WorkspaceSummary; state: State; account: WorkspaceAccount }> =>
      db.asUser(userId, async (tx) => {
        const { access, workspace } = await enter(tx, userId, workspaceId);
        const person = { id: s.user.id, name: s.user.name, email: s.user.email };
        const owners = await tx.select(person).from(s.organizationOwner).innerJoin(s.user, eq(s.user.id, s.organizationOwner.userId)).where(eq(s.organizationOwner.organizationId, workspace.organisationId));
        const members = await tx.select({ ...person, role: s.workspaceMembership.role }).from(s.workspaceMembership).innerJoin(s.user, eq(s.user.id, s.workspaceMembership.userId)).where(eq(s.workspaceMembership.workspaceId, workspaceId)).orderBy(s.user.name);
        const assignments = await tx.select({ ...person, workspaceId: s.staffAssignment.workspaceId, canApprove: s.staffAssignment.canApprove }).from(s.staffAssignment).innerJoin(s.user, eq(s.user.id, s.staffAssignment.userId)).where(eq(s.staffAssignment.workspaceId, workspaceId));
        const grants = await tx.select({ g: s.accessGrant, staff: person }).from(s.accessGrant).innerJoin(s.user, eq(s.user.id, s.accessGrant.staffUserId)).where(eq(s.accessGrant.workspaceId, workspaceId)).orderBy(desc(s.accessGrant.createdAt)).limit(50);
        const invitations = await tx.select().from(s.invitation).where(eq(s.invitation.workspaceId, workspaceId)).orderBy(desc(s.invitation.createdAt)).limit(50);
        const log = await tx.select().from(s.auditLog).where(eq(s.auditLog.workspaceId, workspaceId)).orderBy(desc(s.auditLog.createdAt)).limit(200);
        const usage = await usageThisMonth(tx, workspaceId);
        return {
          summary: { ...summaryOf(workspace, Boolean(await ai.forPerson(tx)), await ai.canDraw(tx)), access },
          state: started(await loadState(tx, workspaceId), workspace),
          account: {
            members: [...owners.map((o) => ({ ...o, role: "owner" as const })), ...members], assignments,
            grants: grants.map(({ g, staff }) => ({ id: g.id, staff, level: g.level, reason: g.reason, expiresAt: iso(g.expiresAt), revokedAt: g.revokedAt ? iso(g.revokedAt) : null })),
            invitations: invitations.map((i) => ({ id: i.id, email: i.email, role: i.role, status: i.status, expiresAt: iso(i.expiresAt), link: i.status === "pending" ? linkFor(i.id) : undefined })),
            audit: log.map((a) => ({ id: a.id, at: iso(a.createdAt), actor: a.actorLabel, actorIsStaff: a.actorIsStaff, action: a.action, detail: a.detail })),
            usage: usage.rows, creditsUsed: usage.creditsUsed,
          },
        };
      }),

    /** Applies a content command: the same rules the clickable prototype runs in the browser. */
    command: async (userId: string, workspaceId: string, input: unknown, key?: string): Promise<{ result: unknown }> => {
      const chat = Command.safeParse(input);
      if (chat.success && chat.data.type === "variant.chat") {
        const live = await askForEdit(userId, workspaceId, chat.data);
        if (live) return saveEdit(userId, workspaceId, chat.data, live, key);
      }
      return db.asUser(userId, async (tx) => {
        const parsed = Command.safeParse(input);
        if (!parsed.success) throw new AppError("invalid", parsed.error.issues[0]?.message ?? "That request isn't valid.", parsed.error.issues);
        const { me, access, workspace } = await enter(tx, userId, workspaceId);
        return once(tx, userId, key, { workspaceId, input }, async () => {
          await lockWorkspace(tx, workspaceId);
          const before = await loadState(tx, workspaceId);
          if (!workspace.demo && NEEDS_AI.has(parsed.data.type) && !(await ai.forPerson(tx))) throw new AppError("conflict", NO_AI);
          const { state, effects, result } = run(started(before, workspace), parsed.data, await contextFor(tx, { me, access, workspace }));
          await saveState(tx, workspaceId, before, state);
          await recordUsage(tx, workspaceId, effects.usage);
          for (const a of effects.audit) await audit(tx, me, workspaceId, a.action, a.detail);
          await startWork(tx, workspace, effects, userId);
          return { result: result ?? null };
        });
      });
    },

    /** Connects a real client's own store. The keys are tried before they are kept, and never sent back. */
    async connectStore(userId: string, workspaceId: string, input: unknown): Promise<{ account: string }> {
      const allowed = (tx: Tx) => enter(tx, userId, workspaceId).then((w) => {
        if (!w.access.permissions.includes("admin")) throw new AppError("forbidden", "Only a workspace admin can do this.");
        if (w.workspace.suspended) throw new AppError("forbidden", "This workspace is suspended.");
        if (w.workspace.demo) throw new AppError("conflict", "This is a demo client, so it never connects to a real store.");
        return w;
      });
      await db.asUser(userId, allowed);
      const parsed = StoreKeys.safeParse(input);
      if (!parsed.success) throw new AppError("invalid", parsed.error.issues[0]?.message ?? "Those keys aren't complete.");
      const keys = parsed.data;
      if (!storeSecret) throw new AppError("conflict", "This server can't keep store keys yet. An administrator needs to set CHANNEL_SECRET_KEY.");
      const account = await openStore(keys, stores).check().catch((e: unknown) => {
        const words = storeProblem(e);
        if (!words) throw e;
        throw new AppError("conflict", words);
      });
      return db.asUser(userId, async (tx) => {
        const { me, workspace } = await allowed(tx);
        await lockWorkspace(tx, workspaceId);
        const before = await loadState(tx, workspaceId);
        const state = structuredClone(started(before, workspace));
        state.shop[keys.channel] = { id: keys.channel, status: "on", account: account.slice(0, 120), since: new Date().toISOString() };
        await tx.delete(s.storeKey).where(and(eq(s.storeKey.workspaceId, workspaceId), eq(s.storeKey.channel, keys.channel)));
        await tx.insert(s.storeKey).values({ workspaceId, channel: keys.channel, sealed: seal(storeSecret, sealedFor(workspaceId, keys.channel), keys), addedBy: me.id });
        await saveState(tx, workspaceId, before, state);
        await audit(tx, me, workspaceId, "shop.connected", `${SALES_CHANNELS[keys.channel].name}: ${account.slice(0, 120)}`);
        return { account };
      });
    },
    /** Deletes the keys. Products already in the store stay there. */
    disconnectStore: (userId: string, workspaceId: string, channel: unknown): Promise<null> =>
      db.asUser(userId, async (tx) => {
        const { me, access } = await enter(tx, userId, workspaceId);
        if (!access.permissions.includes("admin")) throw new AppError("forbidden", "Only a workspace admin can do this.");
        const id = SalesChannel.safeParse(channel);
        if (!id.success) throw new AppError("invalid", "That channel isn't known.");
        await lockWorkspace(tx, workspaceId);
        const before = await loadState(tx, workspaceId);
        const state = structuredClone(before);
        await tx.delete(s.storeKey).where(and(eq(s.storeKey.workspaceId, workspaceId), eq(s.storeKey.channel, id.data)));
        state.shop[id.data] = { ...shopOf(state, id.data), status: "off", since: null };
        await saveState(tx, workspaceId, before, state);
        await audit(tx, me, workspaceId, "shop.disconnected", SALES_CHANNELS[id.data].name);
        return null;
      }),
    /** What Google or Meta reads. Only somebody with the whole address gets anything. */
    publicFeed: (slug: string, channel: string, token: string) =>
      db.asVisitor(async (tx) => {
        const { rows } = await tx.execute<{ feed: Feed | null }>(sql`select app.product_feed(${slug}, ${channel}, ${token}) as feed`);
        const feed = rows[0]?.feed;
        // Before the first update there is nothing to read. An empty feed would tell a platform to delete every product.
        return feed?.entries.length ? feedText(channel, feed) : null;
      }),

    settings: settings.read,
    changeSettings: settings.change,

    /** People, access, limits and service mode. */
    account: (userId: string, input: unknown, key?: string) =>
      db.asUser(userId, async (tx) => {
        const parsed = AccountCommand.safeParse(input);
        if (!parsed.success) throw new AppError("invalid", parsed.error.issues[0]?.message ?? "That request isn't valid.", parsed.error.issues);
        const cmd = parsed.data;
        return once(tx, userId, key, { input }, () => accountCommand(tx, userId, cmd));
      }),

    publicPage: (slug: string, page: string) =>
      db.asVisitor(async (tx) => {
        const { rows } = await tx.execute<{ page: PublishedPage | null }>(sql`select app.published_page(${slug}, ${page}) as page`);
        return rows[0]?.page ?? null;
      }),

    /** One picture, for somebody who can open the workspace. */
    picture: (userId: string, workspaceId: string, id: string) =>
      db.asUser(userId, async (tx) => {
        await enter(tx, userId, workspaceId);
        const [row] = await tx.select({ mime: s.picture.mime, bytes: s.picture.bytes }).from(s.picture).where(and(eq(s.picture.workspaceId, workspaceId), eq(s.picture.id, id)));
        if (!row) throw notFound();
        return row;
      }),
    /** One picture on a live page, for anybody. Anything else looks like it doesn't exist. */
    publicPicture: (slug: string, page: string, id: string) =>
      db.asVisitor(async (tx) => (await tx.execute<{ mime: string; bytes: Buffer }>(sql`select * from app.published_picture(${slug}, ${page}, ${id})`)).rows[0] ?? null),

    async invitation(token: string) {
      const id = readInviteToken(inviteSecret, token);
      if (!id) return null;
      return db.asVisitor(async (tx) => {
        const { rows } = await tx.execute<{ email: string; role: string; workspace: string; has_account: boolean }>(sql`select * from app.invitation_preview(${id}::uuid)`);
        const r = rows[0];
        return r ? { email: r.email, role: r.role, workspace: r.workspace, hasAccount: r.has_account } : null;
      });
    },
    async acceptInvitation(userId: string, token: string) {
      const id = readInviteToken(inviteSecret, token);
      const joined = id
        ? await db.asUser(userId, async (tx) => (await tx.execute<{ ws: string | null }>(sql`select app.accept_invitation(${id}::uuid) as ws`)).rows[0]?.ws)
        : null;
      if (!joined) throw new AppError("not_found", "This invitation has expired, was withdrawn, or is for another email address.");
      return { workspaceId: joined };
    },
  };
}
export type Core = ReturnType<typeof createCore>;

async function accountCommand(tx: Tx, userId: string, cmd: AccountCommand): Promise<unknown> {
  if (cmd.type === "client.create" || cmd.type.startsWith("staff.") || cmd.type === "limits.set" || cmd.type === "workspace.suspend") {
    const me = await readMe(tx, userId);
    if (me.platformRole !== "platform_admin") throw new AppError("not_found", "That wasn't found.");
    if (cmd.type === "client.create") return createClient(tx, me, cmd);
    const { workspaceId } = cmd as { workspaceId: string };
    if (!UUID.test(workspaceId)) throw notFound();
    await enterWorkspace(tx, workspaceId);
    const [w] = await tx.select({ mode: s.workspace.serviceMode }).from(s.workspace).where(eq(s.workspace.id, workspaceId));
    if (!w) throw notFound();
    if (cmd.type === "staff.assign") {
      if (w.mode !== "managed") throw new AppError("conflict", "Staff are assigned to managed clients only. A self-service client grants access itself.");
      const [staff] = await tx.select({ id: s.platformStaff.userId, name: s.user.name }).from(s.platformStaff).innerJoin(s.user, eq(s.user.id, s.platformStaff.userId)).where(sql`${s.platformStaff.userId}::text = ${cmd.userId}`);
      if (!staff) throw new AppError("not_found", "That staff member wasn't found.");
      await tx.insert(s.staffAssignment).values({ workspaceId, userId: staff.id }).onConflictDoNothing();
      await audit(tx, me, workspaceId, "staff.assigned", staff.name);
    } else if (cmd.type === "staff.unassign") {
      await tx.delete(s.staffAssignment).where(and(eq(s.staffAssignment.workspaceId, workspaceId), sql`${s.staffAssignment.userId}::text = ${cmd.userId}`));
      await audit(tx, me, workspaceId, "staff.unassigned");
    } else if (cmd.type === "limits.set") {
      await tx.update(s.workspace).set({ monthlyCredits: cmd.monthlyCredits }).where(eq(s.workspace.id, workspaceId));
      await audit(tx, me, workspaceId, "limits.changed", `${cmd.monthlyCredits} credits a month`);
    } else if (cmd.type === "workspace.suspend") {
      await tx.update(s.workspace).set({ suspended: cmd.suspended }).where(eq(s.workspace.id, workspaceId));
      await audit(tx, me, workspaceId, cmd.suspended ? "workspace.suspended" : "workspace.resumed");
    }
    return {};
  }

  const { workspaceId } = cmd as { workspaceId: string };
  const { me, access } = await enter(tx, userId, workspaceId);
  if (!access.permissions.includes("admin")) throw new AppError("forbidden", "Only a workspace admin can do this.");
  const log = (action: string, detail = "") => audit(tx, me, workspaceId, action, detail);
  const here = eq(s.workspace.id, workspaceId);
  switch (cmd.type) {
    case "delegation.set": {
      const rows = await tx.update(s.staffAssignment).set({ canApprove: cmd.canApprove, delegatedBy: me.id }).where(and(eq(s.staffAssignment.workspaceId, workspaceId), sql`${s.staffAssignment.userId}::text = ${cmd.userId}`)).returning();
      if (!rows.length) throw new AppError("not_found", "That person isn't assigned here.");
      await log(cmd.canApprove ? "approval.delegated" : "approval.delegation_ended");
      return {};
    }
    case "grant.create": {
      const { rows } = await tx.execute<{ id: string | null }>(sql`select app.find_staff(${cmd.staffEmail}) as id`);
      const staffId = rows[0]?.id;
      const { supportHours } = (await loadPolicy(tx)).clients;
      if (cmd.hours > supportHours) throw new AppError("invalid", `Support access can last ${supportHours} ${supportHours === 1 ? "hour" : "hours"} at most.`);
      if (!staffId) throw new AppError("not_found", "No Innity staff member uses that email address.");
      await tx.insert(s.accessGrant).values({ workspaceId, staffUserId: staffId, level: cmd.level, reason: cmd.reason, grantedBy: me.id, expiresAt: sql`now() + make_interval(hours => ${cmd.hours})` });
      await log("support.granted", `${cmd.staffEmail}, ${cmd.level}, ${cmd.hours} hours`);
      return {};
    }
    case "grant.revoke":
      await tx.update(s.accessGrant).set({ revokedAt: new Date() }).where(and(eq(s.accessGrant.workspaceId, workspaceId), sql`${s.accessGrant.id}::text = ${cmd.grantId}`));
      await log("support.revoked");
      return {};
    case "invite.create": {
      const [row] = await tx.insert(s.invitation).values({ workspaceId, email: cmd.email.toLowerCase(), role: cmd.role, invitedBy: me.id, expiresAt: await inviteEnd(tx) }).returning({ id: s.invitation.id });
      await log("invite.sent", `${cmd.email}, ${cmd.role}`);
      return { invitationId: row!.id };
    }
    case "invite.revoke":
      await tx.update(s.invitation).set({ status: "revoked" }).where(and(eq(s.invitation.workspaceId, workspaceId), eq(s.invitation.status, "pending"), sql`${s.invitation.id}::text = ${cmd.invitationId}`));
      await log("invite.revoked");
      return {};
    case "member.role":
      await tx.update(s.workspaceMembership).set({ role: cmd.role }).where(and(eq(s.workspaceMembership.workspaceId, workspaceId), sql`${s.workspaceMembership.userId}::text = ${cmd.userId}`));
      await log("member.role_changed", cmd.role);
      return {};
    case "member.remove":
      if (cmd.userId === me.id) throw new AppError("conflict", "You can't remove yourself.");
      await tx.delete(s.workspaceMembership).where(and(eq(s.workspaceMembership.workspaceId, workspaceId), sql`${s.workspaceMembership.userId}::text = ${cmd.userId}`));
      await log("member.removed");
      return {};
    case "mode.switch":
      await tx.update(s.workspace).set({ serviceMode: cmd.serviceMode, plan: cmd.serviceMode === "managed" ? "contract" : "starter" }).where(here);
      // Staff access ends at once. Going back to managed needs a new assignment (ACC-06).
      if (cmd.serviceMode === "self_service") await tx.delete(s.staffAssignment).where(eq(s.staffAssignment.workspaceId, workspaceId));
      await log("service_mode.changed", cmd.serviceMode.replace("_", "-"));
      return {};
    case "plan.change":
      await tx.update(s.workspace).set({ plan: cmd.plan }).where(here);
      await log("plan.changed", cmd.plan);
      return {};
    case "closure.request":
      await tx.update(s.workspace).set({ closingAt: sql`now() + interval '30 days'` }).where(here);
      await log("closure.requested", "Pages come down in 30 days");
      return {};
    case "closure.cancel":
      await tx.update(s.workspace).set({ closingAt: null }).where(here);
      await log("closure.cancelled");
      return {};
  }
}

const inviteEnd = async (tx: Tx) => new Date(Date.now() + (await loadPolicy(tx)).clients.inviteDays * 86_400_000);
async function createClient(tx: Tx, me: Me, cmd: Extract<AccountCommand, { type: "client.create" }>) {
  const wanted = cmd.brand.toLowerCase().replace(/[^a-z0-9]/g, "") || "client";
  // A new organisation each time: matching on the name could hand a stranger somebody else's workspaces.
  const [org] = await tx.insert(s.organization).values({ name: cmd.organisation }).returning();
  const taken = await tx.select({ id: s.workspace.id }).from(s.workspace).where(inArray(s.workspace.slug, [wanted]));
  const [w] = await tx
    .insert(s.workspace)
    .values({ organizationId: org!.id, slug: taken.length || RESERVED_SLUGS.includes(wanted) ? wanted + org!.id.slice(0, 4) : wanted, name: cmd.brand, website: cmd.website, serviceMode: cmd.serviceMode, plan: cmd.serviceMode === "managed" ? "contract" : "trial", monthlyCredits: (await loadPolicy(tx)).clients.monthlyCredits })
    .returning();
  await enterWorkspace(tx, w!.id);
  const [invite] = await tx.insert(s.invitation).values({ workspaceId: w!.id, email: cmd.ownerEmail.toLowerCase(), role: "owner", invitedBy: me.id, expiresAt: await inviteEnd(tx) }).returning({ id: s.invitation.id });
  await audit(tx, me, w!.id, "workspace.created", cmd.brand);
  return { workspaceId: w!.id, invitationId: invite!.id };
}
