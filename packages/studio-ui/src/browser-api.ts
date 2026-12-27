import { AI_PROVIDERS, AccountCommand, AppError, DEFAULT_POLICY, NEEDS_ACCEPT, SettingsCommand, aiAddress, describeChange, staysInMalaysia, RESERVED_SLUGS, permissionsFor, type Access, type AuditRow, type WorkspaceRole, type Policy, type SettingsView, type WorkspaceSummary } from "@ics/schemas";
import { BRANDS, Command, ORGANISATION, PEOPLE, blankState, run, seedWorkspace, type State } from "@ics/prototype";
import type { StudioApi } from "./api.ts";

interface Grant { id: string; staffId: string; level: "view" | "edit"; reason: string; expiresAt: string; revokedAt: string | null }
interface Ws {
  info: Omit<WorkspaceSummary, "access">;
  state: State;
  owners: string[];
  members: Record<string, WorkspaceRole>;
  assigned: Record<string, boolean>;
  grants: Grant[];
  invites: { id: string; email: string; role: string; status: "pending" | "revoked"; expiresAt: string }[];
  audit: AuditRow[];
  usage: Record<string, { quantity: number; credits: number }>;
}
interface Store { v: number; me: string; ws: Ws[]; n: number; policy: Policy; chosen: Pick<SettingsView, "ai" | "images" | "imagesOff" | "partners" | "log"> }

const KEY = "ics-prototype-2";
const VERSION = 6;
const HOUR = 3_600_000;

function fresh(): Store {
  const now = new Date();
  return {
    v: VERSION, me: PEOPLE[0]!.id, n: 0, policy: DEFAULT_POLICY, chosen: { ai: null, images: null, imagesOff: false, partners: [], log: [] },
    ws: BRANDS.map((b) => {
      const managed = b.mode === "managed";
      const approver = managed ? PEOPLE[2]! : PEOPLE[3]!;
      const state = seedWorkspace(b, now, { approver, maker: (managed ? PEOPLE[1]! : PEOPLE[3]!).name });
      const pick = (test: (id: string) => boolean) => PEOPLE.filter((p) => test(p.id));
      return {
        info: { id: b.id, slug: b.slug, name: b.name, organisationId: ORGANISATION.id, organisation: ORGANISATION.name, website: b.website, serviceMode: b.mode, suspended: false, plan: managed ? "contract" : "growth", monthlyCredits: managed ? 2000 : 600, closingAt: null, writing: "demo", pictures: "demo" },
        state, owners: [PEOPLE[0]!.id],
        members: Object.fromEntries(PEOPLE.filter((p) => p.member?.[b.slug]).map((p) => [p.id, p.member![b.slug]!])),
        assigned: Object.fromEntries(pick((id) => Boolean(PEOPLE.find((p) => p.id === id)!.assigned?.includes(b.slug))).map((p) => [p.id, false])),
        grants: [], invites: [],
        audit: Object.values(state.approval).map((a, i) => ({ id: `a${i}`, at: a.at, actor: a.userName, actorIsStaff: false, action: "variant.approved", detail: a.contentHash.slice(0, 10) })).sort((x, y) => y.at.localeCompare(x.at)),
        usage: { page: { quantity: 9, credits: 45 }, ad: { quantity: 48, credits: 96 }, post: { quantity: 19, credits: 38 } },
      };
    }),
  };
}

/** The whole product in one page: the same engine the server runs, with this browser as its database. */
export function createBrowserApi(onChange: () => void): StudioApi {
  let store: Store;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as Store | null;
    store = saved?.v === VERSION ? saved : fresh();
  } catch {
    store = fresh();
  }
  // Innity's rules reach every brand, as they do on the server.
  const share = () => { for (const w of store.ws) w.state.policy.policy = store.policy; };
  share();
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* It still works until the page closes. */ }
  };
  const me = () => PEOPLE.find((p) => p.id === store.me)!;
  const newId = (p: string) => `${p}${(++store.n).toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const access = (w: Ws): Access | null => {
    const p = me();
    const as = (via: Access["via"], role: Access["role"], expiresAt?: string): Access => ({ via, role, permissions: permissionsFor(role), expiresAt });
    if (w.owners.includes(p.id)) return as("owner", "owner");
    const role = w.members[p.id];
    if (role) return as("member", role);
    if (p.id in w.assigned && w.info.serviceMode === "managed") return as("assignment", w.assigned[p.id] ? "operator_delegate" : "operator");
    const g = w.grants.find((x) => x.staffId === p.id && !x.revokedAt && new Date(x.expiresAt) > new Date());
    return g ? as("grant", g.level === "edit" ? "support_edit" : "support_view", g.expiresAt) : null;
  };
  const enter = (id: string) => {
    const w = store.ws.find((x) => x.info.id === id);
    const a = w && access(w);
    if (!w || !a) throw new AppError("not_found", "That workspace wasn't found.");
    return { w, a };
  };
  const log = (w: Ws, action: string, detail = "", actor?: string) => {
    w.audit.unshift({ id: newId("l"), at: new Date().toISOString(), actor: actor ?? me().name, actorIsStaff: !actor && Boolean(me().platformRole), action, detail });
    w.audit.length = Math.min(w.audit.length, 300);
  };
  const apply = (w: Ws, cmd: Command, actor: { id: string | null; name: string; permissions: Access["permissions"] }) => {
    const used = Object.values(w.usage).reduce((n, u) => n + u.credits, 0);
    const r = run(w.state, cmd, { workspaceId: w.info.id, slug: w.info.slug, now: new Date(), newId, creditsLeft: w.info.monthlyCredits - used, suspended: w.info.suspended && actor.id !== null, needsVerifiedDomain: w.info.serviceMode === "self_service", actor, canWrite: true, canDraw: true });
    w.state = r.state;
    for (const a of r.effects.audit) log(w, a.action, a.detail, actor.id ? undefined : actor.name);
    for (const u of r.effects.usage) {
      const t = (w.usage[u.kind] ??= { quantity: 0, credits: 0 });
      t.quantity += u.quantity;
      t.credits += u.credits;
    }
    for (const id of r.effects.runs) advance(w.info.id, id);
    if (r.effects.pictures.length) setTimeout(() => draw(w.info.id, r.effects.pictures), 900);
    save();
    return r.result;
  };
  const system = { id: null, name: "Content Studio", permissions: ["edit"] } satisfies Parameters<typeof apply>[2];
  const draw = (wsId: string, pictureIds: string[]) => {
    const w = store.ws.find((x) => x.info.id === wsId);
    if (!w) return;
    apply(w, { type: "picture.advance", pictureIds }, system);
    onChange();
  };
  const busy = new Set<string>();
  const advance = (wsId: string, runId: string) => {
    if (busy.has(runId)) return;
    busy.add(runId);
    const tick = () => {
      const w = store.ws.find((x) => x.info.id === wsId);
      if (!w?.state.run[runId] || w.state.run[runId].status === "done") return void busy.delete(runId);
      const { done } = apply(w, { type: "run.advance", runId }, system) as { done: boolean };
      // A plan accepted while this one was running has been waiting for it.
      if (done) for (const c of Object.values(w.state.campaign)) if (c.plan.waiting) apply(w, { type: "plan.resume", campaignId: c.id }, system);
      onChange();
      setTimeout(tick, 500);
    };
    setTimeout(tick, 500);
  };
  for (const w of store.ws) for (const r of Object.values(w.state.run)) if (r.status === "running") advance(w.info.id, r.id);
  for (const w of store.ws) { const left = Object.values(w.state.picture).filter((p) => p.status === "queued").map((p) => p.id); if (left.length) setTimeout(() => draw(w.info.id, left), 900); }
  const person = (id: string) => { const p = PEOPLE.find((x) => x.id === id)!; return { id: p.id, name: p.name, email: p.email }; };

  function account(cmd: AccountCommand): unknown {
    const admin = me().platformRole === "platform_admin";
    if (cmd.type === "client.create") {
      if (!admin) throw new AppError("not_found", "That wasn't found.");
      const slug = (cmd.brand.toLowerCase().replace(/[^a-z0-9]/g, "") || "client") + ([...RESERVED_SLUGS, ...store.ws.map((w) => w.info.slug)].includes(cmd.brand.toLowerCase().replace(/[^a-z0-9]/g, "")) ? store.n : "");
      const id = newId("ws");
      store.ws.push({ info: { id, slug, name: cmd.brand, organisationId: newId("org"), organisation: cmd.organisation, website: cmd.website, serviceMode: cmd.serviceMode, suspended: false, plan: cmd.serviceMode === "managed" ? "contract" : "trial", monthlyCredits: store.policy.clients.monthlyCredits, closingAt: null, writing: "demo", pictures: "demo" },
        state: blankState({ id, name: cmd.brand, website: cmd.website }, new Date(), store.policy.clients), owners: PEOPLE.filter((p) => p.email === cmd.ownerEmail.toLowerCase()).map((p) => p.id), members: {}, assigned: {}, grants: [], usage: {}, audit: [],
        invites: [{ id: newId("i"), email: cmd.ownerEmail, role: "owner", status: "pending", expiresAt: new Date(Date.now() + store.policy.clients.inviteDays * 24 * HOUR).toISOString() }] });
      share();
      log(store.ws.at(-1)!, "workspace.created", cmd.brand);
      return { workspaceId: id };
    }
    if (cmd.type === "staff.assign" || cmd.type === "staff.unassign" || cmd.type === "limits.set" || cmd.type === "workspace.suspend") {
      const w = store.ws.find((x) => x.info.id === cmd.workspaceId);
      if (!admin || !w) throw new AppError("not_found", "That wasn't found.");
      if (cmd.type === "staff.assign") {
        if (w.info.serviceMode !== "managed") throw new AppError("conflict", "Staff are assigned to managed clients only. A self-service client grants access itself.");
        w.assigned[cmd.userId] ??= false;
        log(w, "staff.assigned", person(cmd.userId).name);
      } else if (cmd.type === "staff.unassign") { delete w.assigned[cmd.userId]; log(w, "staff.unassigned", person(cmd.userId).name); }
      else if (cmd.type === "limits.set") { w.info.monthlyCredits = cmd.monthlyCredits; log(w, "limits.changed", `${cmd.monthlyCredits} credits a month`); }
      else { w.info.suspended = cmd.suspended; log(w, cmd.suspended ? "workspace.suspended" : "workspace.resumed"); }
      return {};
    }
    const { w, a } = enter(cmd.workspaceId);
    if (!a.permissions.includes("admin")) throw new AppError("forbidden", "Only a workspace admin can do this.");
    switch (cmd.type) {
      case "delegation.set": w.assigned[cmd.userId] = cmd.canApprove; log(w, cmd.canApprove ? "approval.delegated" : "approval.delegation_ended", person(cmd.userId).name); break;
      case "grant.create": {
        const p = PEOPLE.find((x) => x.email === cmd.staffEmail.toLowerCase() && x.platformRole);
        const most = store.policy.clients.supportHours;
        if (cmd.hours > most) throw new AppError("invalid", `Support access can last ${most} ${most === 1 ? "hour" : "hours"} at most.`);
        if (!p) throw new AppError("not_found", "No Innity staff member uses that email address.");
        w.grants.unshift({ id: newId("g"), staffId: p.id, level: cmd.level, reason: cmd.reason, expiresAt: new Date(Date.now() + cmd.hours * HOUR).toISOString(), revokedAt: null });
        log(w, "support.granted", `${cmd.staffEmail}, ${cmd.level}, ${cmd.hours} hours`);
        break;
      }
      case "grant.revoke": w.grants.find((g) => g.id === cmd.grantId)!.revokedAt = new Date().toISOString(); log(w, "support.revoked"); break;
      case "invite.create": w.invites.unshift({ id: newId("i"), email: cmd.email, role: cmd.role, status: "pending", expiresAt: new Date(Date.now() + store.policy.clients.inviteDays * 24 * HOUR).toISOString() }); log(w, "invite.sent", `${cmd.email}, ${cmd.role}`); break;
      case "invite.revoke": w.invites.find((i) => i.id === cmd.invitationId)!.status = "revoked"; log(w, "invite.revoked"); break;
      case "member.role": w.members[cmd.userId] = cmd.role; log(w, "member.role_changed", `${person(cmd.userId).name}, ${cmd.role}`); break;
      case "member.remove": delete w.members[cmd.userId]; log(w, "member.removed", person(cmd.userId).name); break;
      case "mode.switch":
        w.info.serviceMode = cmd.serviceMode;
        w.info.plan = cmd.serviceMode === "managed" ? "contract" : "starter";
        if (cmd.serviceMode === "self_service") w.assigned = {};
        log(w, "service_mode.changed", cmd.serviceMode.replace("_", "-"));
        break;
      case "plan.change": w.info.plan = cmd.plan; log(w, "plan.changed", cmd.plan); break;
      case "closure.request": w.info.closingAt = new Date(Date.now() + 720 * HOUR).toISOString(); log(w, "closure.requested", "Pages come down in 30 days"); break;
      case "closure.cancel": w.info.closingAt = null; log(w, "closure.cancelled"); break;
    }
    return {};
  }

  return {
    kind: "browser",
    people: PEOPLE,
    async session() {
      const p = me();
      const admin = p.platformRole === "platform_admin";
      return {
        me: { ...person(p.id), platformRole: p.platformRole ?? null },
        workspaces: store.ws.map((w) => ({ ...w.info, access: access(w) })).filter((w) => w.access || admin),
        staff: admin ? PEOPLE.filter((x) => x.platformRole).map((x) => ({ ...person(x.id), platformRole: x.platformRole! })) : [],
        assignments: admin ? store.ws.flatMap((w) => Object.entries(w.assigned).map(([id, canApprove]) => ({ ...person(id), workspaceId: w.info.id, canApprove }))) : [],
      };
    },
    async workspace(id) {
      const { w, a } = enter(id);
      const last = w.audit.find((x) => x.actor === me().name && x.action === "workspace.opened");
      if ((a.via === "assignment" || a.via === "grant") && (!last || Date.now() - new Date(last.at).getTime() > 600_000)) { log(w, "workspace.opened", a.via === "grant" ? "Through a support grant" : "Through an assignment"); save(); }
      return {
        summary: { ...w.info, access: a }, state: w.state,
        account: {
          members: [...w.owners.map((o) => ({ ...person(o), role: "owner" as const })), ...Object.entries(w.members).map(([m, role]) => ({ ...person(m), role }))],
          assignments: Object.entries(w.assigned).map(([s, canApprove]) => ({ ...person(s), workspaceId: id, canApprove })),
          grants: w.grants.map((g) => ({ id: g.id, staff: person(g.staffId), level: g.level, reason: g.reason, expiresAt: g.expiresAt, revokedAt: g.revokedAt })),
          invitations: w.invites, audit: w.audit,
          usage: Object.entries(w.usage).map(([kind, u]) => ({ kind, ...u })), creditsUsed: Object.values(w.usage).reduce((n, u) => n + u.credits, 0),
        },
      };
    },
    async command(id, input) {
      const cmd = Command.safeParse(input);
      if (!cmd.success) throw new AppError("invalid", cmd.error.issues[0]?.message ?? "That isn't valid.");
      const { w, a } = enter(id);
      // Null, as the server answers, because undefined means the command failed.
      return { result: apply(w, cmd.data, { id: me().id, name: me().name, permissions: a.permissions }) ?? null };
    },
    async account(input) {
      const cmd = AccountCommand.safeParse(input);
      if (!cmd.success) throw new AppError("invalid", cmd.error.issues[0]?.message ?? "That isn't valid.");
      const r = account(cmd.data);
      save();
      return r;
    },
    async settings() {
      if (me().platformRole !== "platform_admin") throw new AppError("not_found", "That wasn't found.");
      return structuredClone({ demo: true, canKeepKeys: false, serverAi: null, serverImages: null, ...store.chosen, approval: store.policy.approval, clients: store.policy.clients });
    },
    async changeSettings(input) {
      if (me().platformRole !== "platform_admin") throw new AppError("not_found", "That wasn't found.");
      const parsed = SettingsCommand.safeParse(input);
      if (!parsed.success) throw new AppError("invalid", parsed.error.issues[0]?.message ?? "That isn't valid.");
      const cmd = parsed.data;
      if ("key" in cmd && cmd.key) throw new AppError("invalid", "The demo doesn't take keys.");
      const saved = { at: new Date().toISOString(), by: me().name };
      const others = (c: string) => store.chosen.partners.filter((p) => p.channel !== c);
      switch (cmd.type) {
        case "ai.models": case "ai.check": case "image.models": case "image.check": throw new AppError("conflict", "The demo never calls an AI service.");
        case "ai.save": case "image.save": {
          const { problem, ...address } = aiAddress(cmd);
          if (problem) throw new AppError("invalid", problem);
          if (!staysInMalaysia(cmd) && !cmd.acceptAbroad) throw new AppError("invalid", NEEDS_ACCEPT);
          const chosen = { provider: cmd.provider, model: cmd.model, place: cmd.place, region: address.region, baseUrl: cmd.baseUrl && address.baseUrl, keyEnd: "", broken: false, ...saved };
          if (cmd.type === "image.save") { Object.assign(store.chosen, { images: chosen, imagesOff: false }); break; }
          store.chosen.ai = chosen;
          // One key is enough when its provider also makes pictures, as on the server.
          const draws = AI_PROVIDERS[cmd.provider].images?.models[0];
          if (!store.chosen.imagesOff && (!store.chosen.images || store.chosen.images.auto)) store.chosen.images = draws ? { ...chosen, model: draws, auto: true } : null;
          break;
        }
        case "ai.remove": store.chosen.ai = null; if (store.chosen.images?.auto) store.chosen.images = null; break;
        case "image.remove": Object.assign(store.chosen, { images: null, imagesOff: true }); break;
        case "partner.save": store.chosen.partners = [...others(cmd.channel), { channel: cmd.channel, mode: cmd.mode, id: cmd.id, serviceId: cmd.serviceId, keyEnd: "", ...saved }]; break;
        case "partner.remove": store.chosen.partners = others(cmd.channel); break;
        case "approval.save": store.policy = { ...store.policy, approval: cmd.rules }; break;
        case "clients.save": store.policy = { ...store.policy, clients: cmd.defaults }; break;
      }
      share();
      store.chosen.log = [{ ...saved, what: describeChange(cmd) }, ...store.chosen.log].slice(0, 50);
      save();
      return { ok: true };
    },
    async become(id) { store.me = id; save(); },
    async reset() { store = fresh(); share(); save(); },
  };
}
