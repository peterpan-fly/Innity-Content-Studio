import { useEffect, useState } from "react";
import { ROLE_LABEL, type WorkspaceSummary } from "@ics/schemas";
import { isBlocked, publishBlockers } from "@ics/prototype";
import type { WorkspaceData } from "../api.ts";
import { ProductArt } from "../art.tsx";
import { go, href, useStudio } from "../store.tsx";
import { Button, Dialog, Empty, Head, Input, Part, Select, Table, Tag } from "../ui.tsx";

const stages = (d: WorkspaceData) => {
  const all = Object.values(d.state.variant);
  const review = all.filter((v) => v.status === "needs_review");
  return {
    awaiting: review.filter((v) => !isBlocked(v)).length,
    fix: review.filter(isBlocked).length + all.filter((v) => v.status === "rejected").length,
    failed: Object.values(d.state.run).flatMap((r) => r.items).filter((i) => i.status === "failed").length + Object.values(d.state.connection).filter((c) => c.status === "expired").length,
    ready: all.filter((v) => v.status === "approved" && !publishBlockers(d.state, v).length).length,
    live: Object.values(d.state.published).filter((p) => !p.fallback).length,
  };
};

export function Home() {
  const { session, api } = useStudio();
  const open = session.workspaces.filter((w) => w.access);
  const [data, setData] = useState<WorkspaceData[] | null>(null);
  const ids = open.map((w) => w.id).join();
  useEffect(() => {
    let live = true;
    void Promise.all((ids ? ids.split(",") : []).map((id) => api.workspace(id))).then((d) => live && setData(d), () => live && setData([]));
    return () => { live = false; };
  }, [api, ids]);
  if (!open.length)
    return <><Head title={`Hello, ${session.me.name.split(" ")[0]}`} /><Empty title={session.me.platformRole === "platform_admin" ? "You manage clients, not their content" : "No clients yet"}>{session.me.platformRole === "platform_admin" ? <><p>Platform admins can create clients, assign staff and set limits. Client content stays closed to you unless a client grants access.</p><p><a className="btn main" href="#clients">Open clients</a></p></> : <p>You'll see a client here once a platform admin assigns one to you, or a client grants you access.</p>}</Empty></>;
  const total = (k: keyof ReturnType<typeof stages>) => data?.reduce((n, d) => n + stages(d)[k], 0) ?? 0;
  return (
    <>
      <Head title={data ? (total("awaiting") ? `${total("awaiting")} items are waiting for review` : "Nothing is waiting for review") : "Loading your clients…"} sub={`Across ${open.length} ${open.length === 1 ? "brand" : "brands"} you can open.`} />
      <div className="brands">
        {data?.map((d) => {
          const s = stages(d);
          const b = d.state.brand.brand!;
          return (
            <article key={d.summary.id} style={{ background: b.theme.main, color: b.theme.onMain }}>
              <a href={href(d.summary.slug)}><h2 style={{ fontFamily: `"${b.headingFont}", sans-serif` }}>{b.name}</h2></a>
              <p>{b.tagline}</p>
              <ProductArt theme={b.theme} label={b.name} />
              <dl>
                <div><dt>To review</dt><dd><a href={href(d.summary.slug, "review")}>{s.awaiting}</a></dd></div>
                <div><dt>Needs a fix</dt><dd><a href={href(d.summary.slug, "review", "fix")}>{s.fix}</a></dd></div>
                <div><dt>Ready</dt><dd><a href={href(d.summary.slug, "publish")}>{s.ready}</a></dd></div>
                <div><dt>Live pages</dt><dd><a href={href(d.summary.slug, "publish")}>{s.live}</a></dd></div>
              </dl>
            </article>
          );
        })}
      </div>
      {data && <Part title="Work queue" sub="One list for every client you work on."><Table head={["Client", "Service", "Your role", "To review", "Needs a fix", "Failed", "Ready to publish"]} rows={data.map((d) => { const s = stages(d); return { key: d.summary.id, cells: [<a key="a" href={href(d.summary.slug)}><b>{d.summary.name}</b></a>, d.summary.serviceMode === "managed" ? "Managed" : "Self-service", ROLE_LABEL[d.summary.access!.role], s.awaiting, s.fix, s.failed ? <Tag key="f" tone="bad">{s.failed}</Tag> : 0, s.ready] }; })} /></Part>}
    </>
  );
}

export function Clients() {
  const { session, account } = useStudio();
  const [adding, setAdding] = useState(false);
  const [edit, setEdit] = useState<WorkspaceSummary | null>(null);
  if (session.me.platformRole !== "platform_admin") return <Empty title="This page is for platform admins" />;
  const current = edit && session.workspaces.find((w) => w.id === edit.id);
  return (
    <>
      <Head title="Clients" sub="Create clients, assign Innity staff and set limits. You can't see client content from here."><Button kind="main" onClick={() => setAdding(true)}>Add a client</Button></Head>
      <Part title="All brands">
        <Table head={["Brand", "Organisation", "Service", "Innity team", "Credits a month", ""]} rows={session.workspaces.map((w) => ({ key: w.id, cells: [<span key="b"><b>{w.name}</b> {w.writing === "demo" && <Tag>Demo</Tag>}</span>, w.organisation, <>{w.serviceMode === "managed" ? "Managed" : "Self-service"} {w.suspended && <Tag tone="bad">Suspended</Tag>}</>, session.assignments.filter((a) => a.workspaceId === w.id).map((a) => a.name).join(", ") || (w.serviceMode === "managed" ? "Nobody yet" : "By client grant only"), w.monthlyCredits.toLocaleString(), <Button key="e" onClick={() => setEdit(w)}>Manage</Button>] }))} />
      </Part>
      {adding && <Dialog title="Add a client" onClose={() => setAdding(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; const ok = await account({ type: "client.create", organisation: f.organisation!, brand: f.brand!, website: f.website!, serviceMode: f.mode as "managed", ownerEmail: f.email! }, `${f.brand} is ready. The owner's invitation is pending.`); if (ok) setAdding(false); }}>
          <Input label="Organisation" name="organisation" required />
          <Input label="Brand" name="brand" required />
          <Input label="Website" name="website" type="url" placeholder="https://" required />
          <Select label="Service" name="mode"><option value="managed">Managed: Innity's team runs it</option><option value="self_service">Self-service: the client runs it</option></Select>
          <Input label="Owner's email" name="email" type="email" required hint="They get an invitation to join as organisation owner." />
          <Button kind="main" type="submit">Create the client</Button>
        </form>
      </Dialog>}
      {current && <Dialog title={current.name} onClose={() => setEdit(null)}>
        <h3>Innity team</h3>
        {current.serviceMode === "managed" ? session.staff.filter((p) => p.platformRole === "operator").map((p) => {
          const on = session.assignments.some((a) => a.workspaceId === current.id && a.id === p.id);
          return <label className="check" key={p.id}><input type="checkbox" checked={on} onChange={() => void account({ type: on ? "staff.unassign" : "staff.assign", workspaceId: current.id, userId: p.id }, on ? `${p.name} can no longer open ${current.name}.` : `${p.name} can now open ${current.name}.`)} /><span>{p.name}</span></label>;
        }) : <p>This client runs itself. It can grant Innity support access for a limited time from its own People page.</p>}
        <form onSubmit={(e) => { e.preventDefault(); void account({ type: "limits.set", workspaceId: current.id, monthlyCredits: Number(new FormData(e.currentTarget).get("credits")) }, "Limit saved."); }}>
          <Input label="Credits a month" name="credits" type="number" min={0} defaultValue={current.monthlyCredits} />
          <Button type="submit">Save the limit</Button>
        </form>
        <h3>Abuse control</h3>
        <p>Suspending stops new work. Live pages keep serving.</p>
        <Button kind="danger" onClick={() => void account({ type: "workspace.suspend", workspaceId: current.id, suspended: !current.suspended })}>{current.suspended ? "Lift the suspension" : "Suspend this client"}</Button>
      </Dialog>}
    </>
  );
}

export function Overview() {
  const { data, missing, session, can } = useStudio();
  void missing;
  const d = data!;
  const b = d.state.brand.brand!;
  const s = stages(d);
  const slug = d.summary.slug;
  const campaigns = Object.values(d.state.campaign);
  const packs = Object.values(d.state.unit).filter((u) => Object.values(d.state.variant).some((v) => v.signalUnitId === u.id && v.status === "needs_review")).slice(0, 5);
  const setUp = [
    { done: Boolean(b.crawledAt), text: "Read the website", to: href(slug, "brand") },
    { done: Object.keys(d.state.evidence).length > 0, text: "Add evidence for your claims", to: href(slug, "brand") },
    { done: campaigns.length > 0, text: "Create the first campaign", to: href(slug, "campaigns") },
    { done: Object.keys(d.state.variant).length > 0, text: "Generate a sample pack", to: href(slug, "campaigns") },
    { done: Object.keys(d.state.published).length > 0, text: "Approve and publish a page", to: href(slug, "review") },
  ];
  const starting = setUp.some((x) => !x.done);
  return (
    <>
      <section className="cover" style={{ background: b.theme.main, color: b.theme.onMain }}>
        <div><h1 style={{ fontFamily: `"${b.headingFont}", sans-serif` }}>{b.tagline}</h1><p>{s.awaiting ? `${s.awaiting} items are waiting for review and ${s.ready} are ready to go out.` : `Nothing is waiting for review. ${s.ready} items are ready to go out.`}</p>
          <div className="actions"><a className="btn main" href={href(slug, "review")}>{can("approve") ? "Review packs" : "Open packs"}</a>{can("edit") && <a className="btn" href={href(slug, "campaigns")}>Start from new input</a>}</div></div>
        <ProductArt theme={b.theme} label={b.name} />
      </section>
      {starting && <Part title="Set up this brand" sub="Five steps from a website to a live page."><ol className="steps">{setUp.map((x) => <li key={x.text} className={x.done ? "done" : ""}><a href={x.to}>{x.text}</a><span>{x.done ? "Done" : "To do"}</span></li>)}</ol></Part>}
      <div className="cols">
        <Part title="Campaigns" side={<a href={href(slug, "campaigns")}>All campaigns</a>}>
          {campaigns.map((c) => { const all = Object.values(d.state.variant).filter((v) => v.campaignId === c.id && v.status !== "archived"); const n = (f: (x: string) => boolean) => all.filter((v) => f(v.status)).length; const parts = [["live", n((x) => x === "live" || x === "paused")], ["good", n((x) => x === "approved")], ["wait", n((x) => x === "needs_review" || x === "rejected")]] as const; return (
            <a className="camp" key={c.id} href={href(slug, "campaigns", c.id)}><b>{c.name}</b><span>{c.input}. </span>{all.length ? <><div className="bar">{parts.map(([k, v]) => v > 0 && <i key={k} className={k} style={{ flexGrow: v }} />)}</div><small>{parts[0][1]} live, {parts[1][1]} approved, {parts[2][1]} to review</small></> : <small>{c.plan.accepted ? "Plan accepted, ready to generate" : "Waiting for a plan"}</small>}</a>); })}
          {!campaigns.length && <p className="none">No campaigns yet.</p>}
        </Part>
        <Part title="Next packs to review" side={<a href={href(slug, "review")}>All packs</a>}>
          <ul className="list">{packs.map((u) => <li key={u.id}><a href={href(slug, "pack", u.id)}><b>{u.name}</b><span>{d.state.campaign[u.campaignId]?.name}</span></a></li>)}</ul>
          {!packs.length && <p className="none">You're up to date, {session.me.name.split(" ")[0]}.</p>}
        </Part>
      </div>
    </>
  );
}
export const openHome = () => go("#home");
