import { useState } from "react";
import { ROLE_LABEL, type WorkspaceRole } from "@ics/schemas";
import { policyOf } from "@ics/prototype";
import { useWorkspace } from "../store.tsx";
import { ago, Button, Check, CopyButton, Dialog, Empty, Head, Input, Part, Select, Table, Tag, when } from "../ui.tsx";

const ROLES: WorkspaceRole[] = ["workspace_admin", "campaign_manager", "content_lead", "approver"];
export function People() {
  const { data, ws, can, account, session } = useWorkspace();
  const [open, setOpen] = useState<"invite" | "grant" | null>(null);
  const a = data.account;
  const admin = can("admin");
  const managed = ws.serviceMode === "managed";
  const { supportHours } = policyOf(data.state).clients;
  const hours = [...new Set([4, 24, 72, 168].filter((h) => h < supportHours).concat(supportHours))];
  const active = a.grants.filter((g) => !g.revokedAt && new Date(g.expiresAt) > new Date());
  return (
    <>
      <Head title="People and access" sub={managed ? "Innity's assigned team works here, and your people approve." : "Your team runs this. Innity can't look in unless you allow it."}>{admin && <Button kind="main" onClick={() => setOpen("invite")}>Invite someone</Button>}</Head>
      <Part title="Client team"><Table head={["Name", "Email", "Role", ""]} rows={a.members.map((m) => ({ key: m.id + m.role, cells: [<b key="n">{m.name}</b>, m.email, admin && m.role !== "owner" && m.id !== session.me.id ? <select key="r" aria-label={`Role for ${m.name}`} value={m.role} onChange={(e) => void account({ type: "member.role", workspaceId: ws.id, userId: m.id, role: e.target.value as WorkspaceRole }, "Role changed.")}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select> : ROLE_LABEL[m.role], admin && m.role !== "owner" && m.id !== session.me.id && <Button key="x" kind="quiet" onClick={() => void account({ type: "member.remove", workspaceId: ws.id, userId: m.id }, `${m.name} can no longer open ${ws.name}.`)}>Remove</Button>] }))} />
        {a.invitations.filter((i) => i.status === "pending").map((i) => <div key={i.id} className="row note"><span>{i.email} is invited as {ROLE_LABEL[i.role as WorkspaceRole] ?? i.role}. Ends {when(i.expiresAt)}.</span><span className="actions">{i.link && <CopyButton text={i.link} label="Copy the link" />}{admin && <Button kind="quiet" onClick={() => void account({ type: "invite.revoke", workspaceId: ws.id, invitationId: i.id }, "Invitation withdrawn.")}>Withdraw</Button>}</span></div>)}</Part>
      {managed && <Part title="Innity team" sub="Innity assigns these people. They can't approve your content unless you allow it here."><Table head={["Name", "May approve", ""]} rows={a.assignments.map((p) => ({ key: p.id, cells: [<b key="n">{p.name}</b>, p.canApprove ? <Tag key="t" tone="wait">Yes, delegated</Tag> : "No", admin && <Button key="d" onClick={() => void account({ type: "delegation.set", workspaceId: ws.id, userId: p.id, canApprove: !p.canApprove }, p.canApprove ? "Approval is back with your team only." : `${p.name} may now approve for you.`)}>{p.canApprove ? "Take back" : "Allow to approve"}</Button>] }))} empty="Nobody from Innity is assigned yet." /></Part>}
      <Part title="Support access" sub="For a limited time, and always in the audit log." side={admin && <Button onClick={() => setOpen("grant")}>Grant access</Button>}><Table head={["Who", "Can", "Reason", "Ends", ""]} rows={active.map((g) => ({ key: g.id, cells: [<b key="b">{g.staff.name}</b>, g.level === "edit" ? "View and edit" : "View only", g.reason, when(g.expiresAt), admin && <Button key="e" kind="danger" onClick={() => void account({ type: "grant.revoke", workspaceId: ws.id, grantId: g.id }, "Access ended.")}>End now</Button>] }))} empty="Nobody has support access." /></Part>
      <Part title="Audit log" sub="Nothing here can be edited or deleted."><Table head={["When", "Who", "What", "Detail"]} rows={a.audit.slice(0, 40).map((l) => ({ key: l.id, cells: [when(l.at), <>{l.actor} {l.actorIsStaff && <Tag>Innity</Tag>}</>, l.action.replace(/[._]/g, " "), l.detail] }))} /></Part>
      {open === "invite" && <Dialog title="Invite someone" onClose={() => setOpen(null)}><form onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; if (await account({ type: "invite.create", workspaceId: ws.id, email: f.email!, role: f.role as WorkspaceRole }, "Invitation created. Send them the link.") !== undefined) setOpen(null); }}><Input label="Email" name="email" type="email" required /><Select label="Role" name="role">{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select><Button kind="main" type="submit">Create the invitation</Button></form></Dialog>}
      {open === "grant" && <Dialog title="Grant support access" onClose={() => setOpen(null)}><form onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; if (await account({ type: "grant.create", workspaceId: ws.id, staffEmail: f.email!, level: f.level as "view", hours: Number(f.hours), reason: f.reason! }, "Access granted.") !== undefined) setOpen(null); }}><Input label="Innity staff email" name="email" type="email" defaultValue="jason@innity.example" required /><Select label="They can" name="level"><option value="view">View only</option><option value="edit">View and edit</option></Select><Select label="For" name="hours" defaultValue={hours.includes(24) ? 24 : hours.at(-1)}>{hours.map((h) => <option key={h} value={h}>{h % 24 || h < 48 ? `${h} ${h === 1 ? "hour" : "hours"}` : `${h / 24} days`}</option>)}</Select><Input label="Reason" name="reason" required /><Button kind="main" type="submit">Grant access</Button></form></Dialog>}
    </>
  );
}

export function Connections() {
  const { state, send, can, ws } = useWorkspace();
  const admin = can("admin");
  const [token, setToken] = useState(false);
  return (
    <>
      <Head title="Connections" sub="Everything works by file without connecting anything. Connections here are simulated." />
      <Part title="Ad and social accounts"><Table head={["Platform", "Account", "Can do", "Status", ""]} rows={Object.values(state.connection).map((c) => ({ key: c.id, cells: [<b key="b">{c.name}</b>, c.status === "not_connected" ? "" : c.account, c.capabilities.join(", "), <Tag key="t" tone={c.status === "connected" ? "good" : c.status === "expired" ? "bad" : "idle"}>{{ connected: "Connected", expired: "Sign in again", not_connected: "Not connected", export_only: "Files only" }[c.status]}</Tag>, admin && c.status !== "export_only" && <Button key="x" kind={c.status === "connected" ? "quiet" : undefined} onClick={() => void send({ type: "connection.set", id: c.id, connected: c.status !== "connected" }, c.status === "connected" ? `${c.name} is disconnected.` : `${c.name} is connected.`)}>{c.status === "connected" ? "Disconnect" : c.status === "expired" ? "Reconnect" : "Connect"}</Button>] }))} /></Part>
      <Part title="Domains" sub="A page never answers on a domain you haven't proven is yours."><Table head={["Domain", "Status", "DNS record", ""]} rows={[{ key: "p", cells: [`${ws.slug}.pages.innitystudio.example`, <Tag key="t" tone="good">Included</Tag>, "", ""] }, ...Object.values(state.domain).map((d) => ({ key: d.id, cells: [d.host, <Tag key="t" tone={d.status === "verified" ? "good" : "wait"}>{d.status === "verified" ? "Verified" : "Waiting"}</Tag>, d.status === "pending" ? <code key="c">TXT {d.token}</code> : "", d.status === "pending" && admin && <Button key="v" onClick={() => void send({ type: "domain.verify", id: d.id }, "Verified. This is simulated.")}>Check now</Button>] }))]} />
        {admin && <form className="inline" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; void send({ type: "domain.add", host: String(new FormData(f).get("host")) }).then(() => f.reset()); }}><Input label="Add a domain" name="host" placeholder="go.example.com" required /><Button type="submit">Add</Button></form>}</Part>
      <Part title="Agents and API" sub="An agent can do everything a person can, except approve." side={admin && <Button onClick={() => setToken(true)}>New token</Button>}>
        <Table head={["Token", "May", "Last used", ""]} rows={Object.values(state.token).map((t) => ({ key: t.id, cells: [<b key="b">{t.name}</b>, t.scopes.join(", "), t.revoked ? <Tag key="r">Ended</Tag> : t.lastUsed ? ago(t.lastUsed) : "Never", !t.revoked && admin && <Button key="x" kind="quiet" onClick={() => void send({ type: "token.revoke", id: t.id }, "Token ended.")}>End</Button>] }))} empty="No tokens yet." />
        <details><summary>MCP tools an agent gets</summary><p className="codes">{["get_brand", "extract_brand", "create_campaign", "import_signals", "build_plan", "estimate_cost", "generate_pack", "list_variants", "get_variant", "update_variant", "request_approval", "dry_run_changes", "apply_changes", "export_pack", "get_results", "get_job"].map((t) => <code key={t}>{t}</code>)}</p><p>There is no approval tool, so an agent can't approve its own work.</p></details></Part>
      <Part title="Webhooks"><Table head={["Address", "Events", "Last sent"]} rows={Object.values(state.webhook).map((w) => ({ key: w.id, cells: [w.url, w.events.join(", "), w.lastDelivery ? ago(w.lastDelivery) : "Never"] }))} />{admin && <form className="inline" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; void send({ type: "webhook.add", url: String(new FormData(f).get("url")), events: ["variant.approved", "page.published", "job.completed"] }).then(() => f.reset()); }}><Input label="Add an address" name="url" type="url" placeholder="https://" required /><Button type="submit">Add</Button></form>}</Part>
      {token && <Dialog title="New token" onClose={() => setToken(false)}><form onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (await send({ type: "token.create", name: String(f.get("name")), scopes: f.getAll("s").map(String) }, "Token created. No real key is made in the prototype.") !== undefined) setToken(false); }}><Input label="Name" name="name" required /><fieldset><legend>May</legend>{["campaigns:write", "variants:read", "variants:write", "exports:write", "results:read"].map((s) => <Check key={s} name="s" value={s} defaultChecked={s.endsWith("read")} label={s} />)}</fieldset><Button kind="main" type="submit">Create</Button></form></Dialog>}
    </>
  );
}

const PLANS = [["trial", "Trial", "100 credits, 1 brand"], ["starter", "Starter", "600 credits, 1 brand"], ["growth", "Growth", "2,000 credits, 5 brands"]] as const;
export function Account() {
  const { data, ws, can, account, send, state } = useWorkspace();
  const [confirm, setConfirm] = useState<"mode" | "close" | null>(null);
  if (!can("admin")) return <Empty title="Only a workspace admin can open this" />;
  const a = data.account;
  const managed = ws.serviceMode === "managed";
  const s = state.settings.settings!;
  return (
    <>
      <Head title="Plan and service" sub={managed ? "Innity's team runs this brand under a contract." : "Your own team runs this brand."} />
      <Part title="This month" side={<Tag>{managed ? "Contract" : PLANS.find((p) => p[0] === ws.plan)?.[1] ?? ws.plan}</Tag>}>
        <div className="budget"><div><b>{a.creditsUsed.toLocaleString()}</b> of {ws.monthlyCredits.toLocaleString()} credits used</div><div><b>{Object.values(state.published).filter((p) => !p.fallback).length}</b> live pages</div><div><b>{Object.values(state.connection).filter((c) => c.status === "connected").length}</b> connected accounts</div></div>
        <progress value={a.creditsUsed} max={Math.max(1, ws.monthlyCredits)} aria-label="Credits used" />
        <Table head={["Used for", "Items", "Credits"]} rows={a.usage.map((u) => ({ key: u.kind, cells: [{ page: "Landing pages", ad: "Ads", post: "Social posts", crawl: "Website reads", visibility: "AI answer samples", picture: "Pictures", edit: "Edits by chat" }[u.kind] ?? u.kind, u.quantity, u.credits] }))} />
        <p className="none">At the limit, new generation stops. Live pages keep serving.</p>
      </Part>
      {!managed && <Part title="Plans" sub="Example plans. Prices and payment aren't decided yet, so choosing one costs nothing here."><div className="plans">{PLANS.map(([id, name, what]) => <div key={id} className={ws.plan === id ? "on" : ""}><h3>{name}</h3><p>{what}</p><Button disabled={ws.plan === id} onClick={() => void account({ type: "plan.change", workspaceId: ws.id, plan: id }, `You're on ${name}.`)}>{ws.plan === id ? "Current plan" : `Choose ${name}`}</Button></div>)}</div></Part>}
      <div className="cols">
        <Part title="Who runs this brand" sub={managed ? "Moving to self-service ends Innity's access at once. Content and history stay." : "Moving to managed lets Innity assign a team. They still can't approve for you."}><Button onClick={() => setConfirm("mode")}>{managed ? "Move to self-service" : "Move to managed service"}</Button></Part>
        <Part title="Measurement thresholds"><form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); void send({ type: "settings.update", changes: { minSessions: Number(f.get("s")), minConversions: Number(f.get("c")), evidenceMaxAgeDays: Number(f.get("e")) } }, "Saved."); }}><Input label="Visits needed on each page" name="s" type="number" min={100} defaultValue={s.minSessions} /><Input label="Conversions needed on each page" name="c" type="number" min={5} defaultValue={s.minConversions} /><Input label="Days before evidence is old" name="e" type="number" min={30} defaultValue={s.evidenceMaxAgeDays} /><Button type="submit">Save</Button></form></Part>
      </div>
      <Part title="Leave" sub="You can take a copy of everything first.">
        {ws.closingAt ? <div className="row note"><span>This workspace closes on {when(ws.closingAt)}. Pages come down then.</span><Button onClick={() => void account({ type: "closure.cancel", workspaceId: ws.id }, "The workspace stays open.")}>Keep it open</Button></div> : <div className="actions"><CopyButton text={JSON.stringify(state, null, 2)} label="Copy all content" /><Button kind="danger" onClick={() => setConfirm("close")}>Close this workspace</Button></div>}
      </Part>
      {confirm === "mode" && <Dialog title={managed ? "Move to self-service?" : "Move to managed service?"} onClose={() => setConfirm(null)}><p>{managed ? `${a.assignments.map((x) => x.name).join(", ") || "Innity's team"} will lose access straight away. Your team keeps everything.` : "Innity can assign people to this brand. Every visit they make is in your audit log."}</p><Button kind="main" onClick={async () => { await account({ type: "mode.switch", workspaceId: ws.id, serviceMode: managed ? "self_service" : "managed" }, "Service changed."); setConfirm(null); }}>{managed ? "Move to self-service" : "Move to managed"}</Button></Dialog>}
      {confirm === "close" && <Dialog title={`Close ${ws.name}?`} onClose={() => setConfirm(null)}><p>Live pages stay up for 30 more days and then come down. You can change your mind until then.</p><Button kind="danger" onClick={async () => { await account({ type: "closure.request", workspaceId: ws.id }, "Closing in 30 days."); setConfirm(null); }}>Close in 30 days</Button></Dialog>}
    </>
  );
}
