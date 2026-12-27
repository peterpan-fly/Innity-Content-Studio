import { useState, type ReactNode } from "react";
import { ROLE_LABEL } from "@ics/schemas";
import { CHANNEL_NAME, STEPS, canGoOut, cards, isExpired, isLate, localDate, publishBlockers, stepOf, studioFor, workflowOf, type Card, type Records, type Step } from "@ics/prototype";
import type { WorkspaceData } from "../api.ts";
import { ProductArt } from "../art.tsx";
import { Mock } from "../mocks.tsx";
import { WorkspaceScope, href, useStudio, useWorkspace } from "../store.tsx";
import { ago, Button, Check, cx, Dialog, Empty, Head, Input, Part, Select, Table, Tag, when } from "../ui.tsx";
import { Clients } from "./home.tsx";
import { Comments, Decide } from "./review.tsx";

type V = Records["variant"];
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const STEP_NAME: Record<Step, string> = { make: "To make", fix: "Needs a fix", check: "Internal check", approve: "To approve", number: "Needs a number", ready: "Approved", out: "Live or posted" };
const outputs = (d: WorkspaceData, step: Step) => Object.values(d.state.variant).filter((v) => stepOf(d.state, v) === step);
const team = (d: WorkspaceData) => [...new Map([...d.account.members, ...d.account.assignments].map((p) => [p.id, p.name])).entries()].map(([id, name]) => ({ id, name }));
const nameIn = (d: WorkspaceData, id: string | null | undefined) => (id ? (team(d).find((p) => p.id === id)?.name ?? "Someone who left") : null);
const useBoards = () => { const s = useStudio(); return { ...s, boards: s.boards!, slugOf: (d: WorkspaceData) => d.summary.slug }; };
const may = (d: WorkspaceData, p: "edit" | "approve" | "publish" | "admin") => d.summary.access?.permissions.includes(p) ?? false;

function counts(d: WorkspaceData) {
  const today = localDate(new Date());
  return {
    approve: outputs(d, "approve").length, check: outputs(d, "check").length, fix: outputs(d, "fix").length, number: outputs(d, "number").length,
    ready: Object.values(d.state.variant).filter((v) => canGoOut(d.state, v)).length,
    late: cards(d.state).filter((c) => isLate(c, today)).length,
    failed: Object.values(d.state.run).flatMap((r) => r.items).filter((i) => i.status === "failed" && !i.retried).length + Object.values(d.state.connection).filter((c) => c.status === "expired").length,
    live: Object.values(d.state.published).filter((p) => !p.fallback).length,
  };
}

/** Things that need a person and won't move by themselves. */
function attention(d: WorkspaceData): { key: string; text: string; why: string; to: string }[] {
  const { state, summary: { slug } } = d;
  const today = localDate(new Date());
  const old = Object.keys(state.evidence).filter((id) => isExpired(state, id, new Date())).length;
  const rules = Object.values(state.suggestion).filter((s) => s.status === "open").length;
  return [
    ...cards(state).filter((c) => isLate(c, today)).map((c) => ({ key: `l${c.unitId}`, text: state.unit[c.unitId]!.name, why: `Was due ${shortDay(c.task!.due!)}. ${STEP_NAME[c.step]}${nameIn(d, c.task!.assigneeId) ? `, with ${nameIn(d, c.task!.assigneeId)}` : ""}`, to: href(slug, "pack", c.unitId) })),
    ...Object.values(state.run).flatMap((r) => { const n = r.items.filter((i) => i.status === "failed" && !i.retried).length; return n ? [{ key: r.id, text: `${plural(n, "output")} didn't get written`, why: state.campaign[r.campaignId]?.name ?? "", to: href(slug, "operations") }] : []; }),
    ...Object.values(state.connection).filter((c) => c.status === "expired").map((c) => ({ key: c.id, text: `${c.name} needs signing in again`, why: "Nothing can be pushed there until then", to: href(slug, "connections") })),
    ...Object.values(state.post_slot).filter((s) => s.status !== "published" && state.variant[s.id] && publishBlockers(state, state.variant[s.id]!).length).map((s) => ({ key: s.id, text: `A scheduled ${CHANNEL_NAME[state.variant[s.id]!.channel]} post can't go out`, why: publishBlockers(state, state.variant[s.id]!)[0]!, to: href(slug, "posts", s.id) })),
    ...(old ? [{ key: "old", text: `${plural(old, "source")} ${old === 1 ? "needs" : "need"} a fresh check`, why: "Evidence library", to: href(slug, "brand") }] : []),
    ...(rules ? [{ key: "rules", text: `${plural(rules, "suggested rule")} to accept or dismiss`, why: "Brand brain", to: href(slug, "brand") }] : []),
  ];
}

// ---- Overview

export function Overview() {
  const { boards, route, session, data } = useBoards();
  if (!boards.length) {
    const admin = session.me.platformRole === "platform_admin";
    return <><Head title={`Hello, ${session.me.name.split(" ")[0]}`} /><Empty title={admin ? "You manage clients, not their content" : "No clients yet"}>{admin ? <><p>Platform admins can create clients, assign staff and set limits. Client content stays closed to you unless a client grants access.</p><p><a className="btn main" href="#clients">Open clients</a></p></> : <p>You'll see a client here once a platform admin assigns one to you, or a client grants you access.</p>}</Empty></>;
  }
  const all = boards.map((d) => ({ d, n: counts(d) }));
  const total = (k: keyof ReturnType<typeof counts>) => all.reduce((s, x) => s + x.n[k], 0);
  const to = (screen: string, id?: string) => href(route.ws, screen, id);
  const waiting = total("approve");
  const notes = boards.flatMap((d) => attention(d).map((a) => ({ ...a, d })));
  return (
    <>
      <Head title={waiting ? `${plural(waiting, "item is", "items are")} waiting for review` : "Nothing is waiting for review"} sub={data ? data.state.brand.brand!.tagline : `Across ${plural(boards.length, "brand")} you can open.`}><a className="btn main" href={to("approvals")}>Open the queue</a></Head>
      <ul className="kpis">
        {([["To approve", "approve", to("approvals", "approve")], ["Internal check", "check", to("approvals", "check")], ["Needs a fix", "fix", to("approvals", "fix")], ["Late packs", "late", to("workflow", "late")], ["Ready to go out", "ready", to("operations")], ["Live pages", "live", data ? to("publish") : to("pages")]] as const).filter(([, k]) => k !== "check" || total(k) || boards.some((d) => workflowOf(d.state).internalCheck)).map(([label, k, link]) => <li key={k}><a href={link} className={(k === "late" || k === "fix") && total(k) ? "bad" : ""}><b>{total(k).toLocaleString()}</b><span>{label}</span></a></li>)}
      </ul>
      {data ? <OneBrand d={data} notes={notes} /> : <>
        <div className="brands">{all.map(({ d, n }) => { const b = d.state.brand.brand!; const slug = d.summary.slug; return (
          <article key={d.summary.id} style={{ background: b.theme.main, color: b.theme.onMain }}>
            <a href={href(slug)}><h2 style={{ fontFamily: `"${b.headingFont}", sans-serif` }}>{b.name}</h2></a><p>{b.tagline}</p><ProductArt theme={b.theme} label={b.name} />
            <dl>{([["To approve", n.approve, "approvals"], ["Needs a fix", n.fix, "approvals-fix"], ["Ready", n.ready, "publish"], ["Live pages", n.live, "publish"]] as const).map(([label, x, screen]) => <div key={label}><dt>{label}</dt><dd><a href={href(slug, screen)}>{x}</a></dd></div>)}</dl>
          </article>); })}</div>
        <Attention notes={notes} brand />
        <Part title="Work queue" sub="One list for every client you work on."><Table head={["Client", "Service", "Your role", "To approve", "Needs a fix", "Late", "Failed", "Ready to go out"]} rows={all.map(({ d, n }) => ({ key: d.summary.id, cells: [<a key="a" href={href(d.summary.slug)}><b>{d.summary.name}</b></a>, d.summary.serviceMode === "managed" ? "Managed" : "Self-service", ROLE_LABEL[d.summary.access!.role], n.approve, n.fix, n.late ? <Tag key="l" tone="bad">{n.late}</Tag> : 0, n.failed ? <Tag key="f" tone="bad">{n.failed}</Tag> : 0, n.ready] }))} /></Part>
      </>}
    </>
  );
}
function Attention({ notes, brand }: { notes: (ReturnType<typeof attention>[number] & { d: WorkspaceData })[]; brand?: boolean }) {
  const [more, setMore] = useState(false);
  return (
    <Part title="Needs attention" sub={notes.length ? "These won't move without a person." : "Nothing is stuck."}>
      <ul className="list">{notes.slice(0, more ? undefined : 6).map((n) => <li key={n.d.summary.id + n.key}><a href={n.to}><b>{n.text}</b><span>{brand && `${n.d.summary.name}. `}{n.why}</span></a></li>)}</ul>
      {notes.length > 6 && !more && <div className="actions"><Button onClick={() => setMore(true)}>Show all {notes.length}</Button></div>}
    </Part>
  );
}
function OneBrand({ d, notes }: { d: WorkspaceData; notes: Parameters<typeof Attention>[0]["notes"] }) {
  const slug = d.summary.slug;
  const campaigns = Object.values(d.state.campaign);
  const setUp = [
    { done: Boolean(d.state.brand.brand!.crawledAt), text: "Read the website", to: href(slug, "brand") },
    { done: Object.keys(d.state.evidence).length > 0, text: "Add evidence for your claims", to: href(slug, "brand") },
    { done: campaigns.length > 0, text: "Create the first campaign", to: href(slug, "campaigns") },
    { done: Object.keys(d.state.variant).length > 0, text: "Generate a sample pack", to: href(slug, "campaigns") },
    { done: Object.keys(d.state.published).length > 0, text: "Approve and publish a page", to: href(slug, "review") },
  ];
  return (
    <>
      {setUp.some((x) => !x.done) && <Part title="Set up this brand" sub="Five steps from a website to a live page."><ol className="steps">{setUp.map((x) => <li key={x.text} className={x.done ? "done" : ""}><a href={x.to}>{x.text}</a><span>{x.done ? "Done" : "To do"}</span></li>)}</ol></Part>}
      <div className="cols">
        <Attention notes={notes} />
        <Part title="Campaigns" side={<a href={href(slug, "campaigns")}>All campaigns</a>}>
          {campaigns.map((c) => { const all = Object.values(d.state.variant).filter((v) => v.campaignId === c.id && v.status !== "archived"); const n = (...s: Step[]) => all.filter((v) => s.includes(stepOf(d.state, v)!)).length; const parts = [["live", n("out")], ["good", n("ready", "number")], ["wait", n("approve", "check", "fix")]] as const; return (
            <a className="camp" key={c.id} href={href(slug, "campaigns", c.id)}><b>{c.name}</b><span>{c.input}. </span>{all.length ? <><div className="bar">{parts.map(([k, v]) => v > 0 && <i key={k} className={k} style={{ flexGrow: v }} />)}</div><small>{parts[0][1]} live, {parts[1][1]} approved, {parts[2][1]} to review</small></> : <small>{c.plan.accepted ? "Plan accepted, ready to generate" : "Waiting for a plan"}</small>}</a>); })}
          {!campaigns.length && <p className="none">No campaigns yet.</p>}
        </Part>
      </div>
    </>
  );
}

// ---- Approvals

const QUEUES: Step[] = ["approve", "check", "fix", "number"];
const KIND = { "": "Pages, ads and posts", pages: "Landing pages", ads: "Ads", posts: "Social posts" };
export function Approvals({ start }: { start?: string }) {
  const { boards, data, sendTo, say } = useBoards();
  const [step, setStep] = useState<Step>(QUEUES.includes(start as Step) ? (start as Step) : "approve");
  const [kind, setKind] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [openId, setOpen] = useState<string | null>(null);
  const [place, setPlace] = useState(0);
  const [skipped, setSkipped] = useState<{ name: string; reason: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState(40);
  const today = localDate(new Date());
  const rows = (s: Step) => boards.flatMap((d) => outputs(d, s).filter((v) => !kind || studioFor(v.channel) === kind).map((v) => ({ d, v, key: `${d.summary.id} ${v.id}`, due: d.state.task[v.signalUnitId]?.due ?? "9999" }))).sort((a, b) => a.due.localeCompare(b.due) || a.d.summary.name.localeCompare(b.d.summary.name) || a.v.packId.localeCompare(b.v.packId));
  const list = rows(step);
  // After a decision the item leaves the list, and the one that takes its place opens.
  const open = list.find((r) => r.key === openId) ?? list[Math.min(place, list.length - 1)];
  const need = step === "approve" ? "approve" : step === "check" ? "edit" : null;
  const able = need ? list.filter((r) => may(r.d, need)) : [];
  const chosen = able.filter((r) => picked.includes(r.key));
  const decide = async () => {
    setBusy(true);
    let done = 0;
    const left: typeof skipped = [];
    for (const d of boards) {
      const mine = chosen.filter((r) => r.d === d);
      if (!mine.length) continue;
      const items = mine.map(({ v }) => ({ variantId: v.id, contentHash: v.contentHash }));
      const r = await sendTo<{ approved?: number; checked?: number; skipped: { variantId: string; reason: string }[] }>(d.summary.id, step === "approve" ? { type: "variant.approve", items } : { type: "workflow.check", items });
      done += r?.approved ?? r?.checked ?? 0;
      for (const s of r?.skipped ?? []) left.push({ name: `${d.state.unit[d.state.variant[s.variantId]!.signalUnitId]?.name}`, reason: s.reason });
    }
    setBusy(false);
    setPicked([]);
    setSkipped(left);
    if (done) say(`${done} ${step === "approve" ? "approved" : "passed the internal check"}${left.length ? `, ${left.length} left out` : ""}.`);
  };
  return (
    <>
      <Head title="Approval queue" sub="Every output that needs a decision, earliest due date first." />
      <div className="filters">
        <div className="queues" role="group" aria-label="Queue">{QUEUES.map((s) => { const n = rows(s).length; return (n > 0 || s === "approve" || s === "fix" || s === step) && <button key={s} type="button" aria-pressed={s === step} onClick={() => { setStep(s); setPicked([]); setOpen(null); setPlace(0); setSkipped([]); setShown(40); }}>{STEP_NAME[s]} <b>{n}</b></button>; })}</div>
        <Select label="Show" value={kind} onChange={(e) => { setKind(e.target.value); setPicked([]); setPlace(0); }}>{Object.entries(KIND).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select>
      </div>
      {skipped.length > 0 && <Part title="Left out"><ul className="list">{skipped.map((s, i) => <li key={i}><b>{s.name}</b><span>{s.reason}</span></li>)}</ul></Part>}
      {!list.length ? <Empty title={step === "fix" ? "Nothing needs a fix" : "This queue is empty"}><p>New work appears here by itself.</p></Empty> : (
        <div className="inbox">
          <div>
            {able.length > 0 && <div className="bulk"><Check label={`Choose all ${able.length}`} checked={chosen.length === able.length} onChange={() => setPicked(chosen.length === able.length ? [] : able.map((r) => r.key))} /><Button kind="main" busy={busy} disabled={!chosen.length} onClick={() => void decide()}>{step === "approve" ? "Approve" : "Pass"} {chosen.length || "chosen"}</Button></div>}
            {need === "approve" && !able.length && <p className="note">Your role can't approve here. The client decides on these.</p>}
            <ul>{list.slice(0, shown).map((r, i) => { const task = r.d.state.task[r.v.signalUnitId]; const late = task?.due && task.due < today; const name = r.d.state.unit[r.v.signalUnitId]?.name ?? "Removed signal"; return (
              <li key={r.key} className={cx(open?.key === r.key && "on")}>
                {able.includes(r) && <input type="checkbox" aria-label={`Choose ${CHANNEL_NAME[r.v.channel]} for ${name}`} checked={picked.includes(r.key)} onChange={() => setPicked(picked.includes(r.key) ? picked.filter((x) => x !== r.key) : [...picked, r.key])} />}
                <button type="button" aria-current={open?.key === r.key || undefined} onClick={() => { setOpen(r.key); setPlace(i); }}><b>{name}</b><span>{!data && `${r.d.summary.name}, `}{CHANNEL_NAME[r.v.channel]}{task?.assigneeId && `, with ${nameIn(r.d, task.assigneeId)}`}</span>{late && <Tag tone="bad">Late</Tag>}</button>
              </li>); })}</ul>
            {list.length > shown && <Button onClick={() => setShown(shown + 40)}>Show more of {list.length}</Button>}
          </div>
          {open && <WorkspaceScope key={open.key} data={open.d}><Preview v={open.v} /></WorkspaceScope>}
        </div>
      )}
    </>
  );
}
function Preview({ v }: { v: V }) {
  const { state, link, ws } = useWorkspace();
  const facts = [...new Set(v.claims.map((c) => c.evidenceId))].filter((x): x is string => Boolean(x && state.evidence[x]));
  return (
    <section className="preview" aria-label="Chosen output">
      <div className={cx("stage", v.channel === "landing_page" && "tall")}><Mock variant={v} /></div>
      <aside className="inspector" aria-label={`${CHANNEL_NAME[v.channel]} details`}>
        <p className="dim">{ws.name}. {state.unit[v.signalUnitId]?.name}</p>
        <Decide v={v} />
        <div className="actions"><a className="btn" href={link(studioFor(v.channel), v.id)}>Open in the studio</a><a className="btn quiet" href={link("pack", v.signalUnitId)}>See the whole pack</a></div>
        {facts.length > 0 && <details open><summary>Evidence</summary><ul className="list">{facts.map((f) => <li key={f}><b>{state.evidence[f]!.statement}</b><span>“{state.evidence[f]!.quote}” <a href={state.evidence[f]!.sourceUrl} target="_blank" rel="noreferrer">Source</a></span></li>)}</ul></details>}
        <Comments v={v} />
      </aside>
    </section>
  );
}

export function Decisions() {
  const { boards, data } = useBoards();
  const [shown, setShown] = useState(50);
  const list = boards.flatMap((d) => Object.values(d.state.approval).map((a) => ({ d, a, v: d.state.variant[a.variantId] }))).sort((x, y) => y.a.at.localeCompare(x.a.at));
  return (
    <>
      <Head title="Decisions" sub="Who approved or rejected what, and when. Each decision covers one exact version." />
      <Table head={[...(data ? [] : ["Brand"]), "Output", "Decision", "By", "When", "Still in force"]} empty="Nobody has decided anything yet." rows={list.slice(0, shown).map(({ d, a, v }) => ({ key: d.summary.id + a.id, cells: [...(data ? [] : [d.summary.name]), v ? <a key="o" href={href(d.summary.slug, studioFor(v.channel), v.id)}>{CHANNEL_NAME[v.channel]}: {d.state.unit[v.signalUnitId]?.name}</a> : "Removed output", <Tag key="t" tone={a.decision === "approved" ? "good" : "bad"}>{a.decision === "approved" ? "Approved" : "Rejected"}</Tag>, <>{a.userName}{a.note && <><br /><small>{a.note}</small></>}</>, when(a.at), v?.contentHash === a.contentHash ? "Yes" : "No, it changed since"] }))} />
      {list.length > shown && <div className="actions"><Button onClick={() => setShown(shown + 50)}>Show more</Button></div>}
    </>
  );
}

// ---- Workflow

export function Workflow() {
  const { boards, data, session, can, route } = useBoards();
  const [who, setWho] = useState("");
  const [late, setLate] = useState(route.id === "late");
  const [campaign, setCampaign] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState<{ d: WorkspaceData; units: string[] } | null>(null);
  const today = localDate(new Date());
  const every = boards.flatMap((d) => cards(d.state).map((c) => ({ d, c })));
  const list = every.filter(({ d, c }) => (!who || (who === "me" ? c.task?.assigneeId === session.me.id : who === "nobody" ? !c.task?.assigneeId : c.task?.assigneeId === who)) && (!late || isLate(c, today)) && (!campaign || d.state.unit[c.unitId]!.campaignId === campaign));
  const people = [...new Map(boards.flatMap(team).map((p) => [p.id, p.name])).entries()].filter(([id]) => id !== session.me.id);
  const columns = STEPS.filter((s) => (s !== "check" && s !== "number") || every.some(({ c }) => c.step === s) || (s === "check" && boards.some((d) => workflowOf(d.state).internalCheck)));
  const rank = { high: 0, normal: 1, low: 2 };
  const pickable = data && can("edit");
  return (
    <>
      <Head title="Workflow" sub="A pack moves right by itself as its outputs are fixed, approved and published. It waits at the step its slowest output is at."><a className="btn" href={data ? href(data.summary.slug, "rules") : "#all-manage"}>{data ? "Workflow rules" : "Clients and rules"}</a></Head>
      <div className="filters">
        <Select label="Looked after by" value={who} onChange={(e) => setWho(e.target.value)}><option value="">Everyone</option><option value="me">Me</option><option value="nobody">Nobody yet</option>{people.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</Select>
        {data && <Select label="Campaign" value={campaign} onChange={(e) => setCampaign(e.target.value)}><option value="">All campaigns</option>{Object.values(data.state.campaign).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
        <Check label="Late only" checked={late} onChange={() => setLate(!late)} />
        {pickable && <Button disabled={!picked.length} onClick={() => setEditing({ d: data, units: picked })}>{picked.length ? `Assign ${plural(picked.length, "pack")}` : "Choose packs to assign"}</Button>}
      </div>
      <div className="board-scroll" tabIndex={0} role="group" aria-label="Workflow board, scrolls sideways"><div className="kanban" style={{ ["--n" as string]: columns.length }}>
        {columns.map((s) => { const here = list.filter(({ c }) => c.step === s).sort((a, b) => rank[a.c.task?.priority ?? "normal"] - rank[b.c.task?.priority ?? "normal"] || (a.c.task?.due ?? "9999").localeCompare(b.c.task?.due ?? "9999")); return (
          <section key={s} aria-label={STEP_NAME[s]}><h2>{STEP_NAME[s]} <span>{here.length}</span></h2>
            {here.map(({ d, c }) => <PackCard key={d.summary.id + c.unitId} d={d} c={c} brand={!data} late={isLate(c, today)} onEdit={may(d, "edit") ? () => setEditing({ d, units: [c.unitId] }) : undefined} pick={pickable ? { on: picked.includes(c.unitId), toggle: () => setPicked(picked.includes(c.unitId) ? picked.filter((x) => x !== c.unitId) : [...picked, c.unitId]) } : undefined} />)}
            {!here.length && <p className="none">Nothing here.</p>}
          </section>); })}
      </div></div>
      {editing && <AssignDialog d={editing.d} units={editing.units} onClose={() => { setEditing(null); setPicked([]); }} />}
    </>
  );
}
function PackCard({ d, c, brand, late, onEdit, pick }: { d: WorkspaceData; c: Card; brand: boolean; late: boolean; onEdit?: () => void; pick?: { on: boolean; toggle: () => void } }) {
  const u = d.state.unit[c.unitId]!;
  const slug = d.summary.slug;
  const first = c.here[0];
  const next: Record<Step, [string, string] | null> = {
    make: may(d, "edit") ? ["Make it", href(slug, "campaigns", u.campaignId)] : null,
    fix: first && may(d, "edit") ? ["Fix it", href(slug, studioFor(first.channel), first.id)] : null,
    check: may(d, "edit") ? ["Check it", href(slug, "pack", c.unitId)] : null,
    approve: may(d, "approve") ? ["Review it", href(slug, "pack", c.unitId)] : null,
    number: ["Add the number", href(slug, "pack", c.unitId)],
    ready: may(d, "publish") ? ["Send it out", href(slug, "publish")] : null,
    out: ["See results", href(slug, "results")],
  };
  const go = next[c.step];
  return (
    <article className={cx(pick?.on && "on", late && "late")} style={{ ["--stripe" as string]: d.state.brand.brand!.theme.main }}>
      <h3><a href={href(slug, "pack", c.unitId)}>{u.name}</a></h3>
      <p>{brand ? d.summary.name : d.state.campaign[u.campaignId]?.name}{c.all.length > 0 && c.step !== "out" && `, ${c.here.length} of ${c.all.length} here`}</p>
      <p>{nameIn(d, c.task?.assigneeId) ?? "Nobody yet"}{c.task?.due && c.step !== "out" && <>, {late ? <Tag tone="bad">due {shortDay(c.task.due)}</Tag> : `due ${shortDay(c.task.due)}`}</>}{c.task?.priority === "high" && <> <Tag tone="wait">Urgent</Tag></>}</p>
      <div className="actions">{go && <a className="btn" href={go[1]}>{go[0]}</a>}{onEdit && <button type="button" className="text" aria-label={`Assign ${u.name}`} onClick={onEdit}>Assign</button>}{pick && <input type="checkbox" aria-label={`Choose ${u.name}`} checked={pick.on} onChange={pick.toggle} />}</div>
    </article>
  );
}
const shortDay = (date: string) => new Date(`${date}T12:00:00+08:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Kuala_Lumpur" });
function AssignDialog({ d, units, onClose }: { d: WorkspaceData; units: string[]; onClose: () => void }) {
  const { sendTo } = useStudio();
  const only = units.length === 1 ? d.state.task[units[0]!] : undefined;
  const many = units.length > 1;
  return (
    <Dialog title={many ? `Assign ${units.length} packs` : `Assign “${d.state.unit[units[0]!]!.name}”`} onClose={onClose}>
      <form onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
        // When several are changed at once, a field left alone stays as it is on each pack.
        const keep = (x: string | undefined) => many && x === "keep";
        if ((await sendTo(d.summary.id, { type: "task.set", unitIds: units, assigneeId: keep(f.who) ? undefined : f.who || null, due: f.due || (many ? undefined : null), priority: keep(f.priority) ? undefined : (f.priority as "normal") }, "Saved.")) !== undefined) onClose(); }}>
        <Select label="Looked after by" name="who" defaultValue={many ? "keep" : (only?.assigneeId ?? "")}>{many && <option value="keep">Leave as it is</option>}<option value="">Nobody</option>{team(d).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        <Input label="Due" name="due" type="date" defaultValue={only?.due ?? ""} hint={many ? "Leave empty to keep each pack's own date." : undefined} />
        <Select label="Priority" name="priority" defaultValue={many ? "keep" : (only?.priority ?? "normal")}>{many && <option value="keep">Leave as it is</option>}<option value="high">Urgent</option><option value="normal">Normal</option><option value="low">Low</option></Select>
        <Button kind="main" type="submit">Save</Button>
      </form>
    </Dialog>
  );
}
export function Rules() {
  const { data, state, send, can } = useWorkspace();
  const w = workflowOf(state);
  const off = !can("admin");
  const reg = state.brand.brand!.adApproval;
  const steps: { name: string; who: string; on: boolean }[] = [
    { name: "Make and fix", who: "Anyone who can edit. An output with a blocking problem can't move on.", on: true },
    { name: "Internal check", who: "Anyone who can edit passes the content before the client sees it as ready. An edit undoes it.", on: w.internalCheck },
    { name: "Approve", who: `The client's approvers${data.account.assignments.some((a) => a.canApprove) ? ", and Innity people the client has allowed" : ""}. An edit undoes it.`, on: true },
    ...(reg.required ? [{ name: `${reg.label} number`, who: "Recorded on the approved version before it can go out, for the kinds of product that need one.", on: true }] : []),
    { name: "Send out", who: "Anyone who can publish. Ads wait until their landing page is live.", on: true },
  ];
  return (
    <>
      <Head title="Workflow rules" sub={off ? "Only a workspace admin can change these." : "How work moves for this brand."} />
      <Part title="Steps"><ol className="route">{steps.map((s) => <li key={s.name} className={s.on ? "" : "off"}><b>{s.name}</b><span>{s.who}</span>{!s.on && <Tag>Off</Tag>}</li>)}</ol>
        <Check label="Add an internal check before approval" checked={w.internalCheck} disabled={off} onChange={() => void send({ type: "workflow.update", changes: { internalCheck: !w.internalCheck } }, w.internalCheck ? "The internal check is off." : "The internal check is on. Work that is waiting needs it before approval.")} /></Part>
      <Part title="What happens by itself" sub="Uses this brand's monthly credits, and stops when they run out. Nothing is ever approved or published by itself.">
        <Check label="Read a new website, and write a plan as soon as it is accepted" checked={w.auto !== false} disabled={off} onChange={() => void send({ type: "workflow.update", changes: { auto: w.auto === false } }, w.auto === false ? "Writing starts by itself now." : "Writing waits until somebody presses the button.")} />
        <Check label="Make a picture for each new page, ad and post" checked={w.pictures !== false} disabled={off} onChange={() => void send({ type: "workflow.update", changes: { pictures: w.pictures === false } }, w.pictures === false ? "New content gets pictures by itself now." : "Pictures are made only when somebody asks.")} />
      </Part>
      <Part title="New packs" sub="Used when a plan is accepted. You can change any pack later on the board.">
        <form key={`${w.ownerId}${w.dueDays}`} className="inline" onSubmit={(e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; void send({ type: "workflow.update", changes: { ownerId: f.who || null, dueDays: f.days === "" ? null : Number(f.days) } }, "Saved."); }}>
          <Select label="Looked after by" name="who" defaultValue={w.ownerId ?? ""} disabled={off}><option value="">Nobody</option>{team(data).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
          <Input label="Due after how many days?" name="days" type="number" min={0} max={90} defaultValue={w.dueDays ?? ""} disabled={off} />
          {!off && <Button type="submit">Save</Button>}
        </form></Part>
    </>
  );
}

// ---- Operations

export function Operations() {
  const { boards, data, sendTo } = useBoards();
  const [now] = useState(() => Date.now());
  const brand = (d: WorkspaceData): ReactNode[] => (data ? [] : [<a key="b" className="nowrap" href={href(d.summary.slug, "operations")}>{d.summary.name}</a>]);
  const col = data ? [] : ["Brand"];
  const runs = boards.flatMap((d) => Object.values(d.state.run).map((r) => ({ d, r, failed: r.items.filter((i) => i.status === "failed" && !i.retried) }))).filter(({ r, failed }) => r.status === "running" || failed.length);
  const ready = boards.flatMap((d) => Object.values(d.state.variant).filter((v) => canGoOut(d.state, v) && !d.state.post_slot[v.id]).map((v) => ({ d, v })));
  const pages = ready.filter(({ v }) => v.channel === "landing_page");
  const rest = [...ready.filter(({ v }) => v.channel !== "landing_page").reduce((m, { d, v }) => { const k = `${d.summary.id} ${v.campaignId} ${v.channel}`; m.set(k, { d, v, n: (m.get(k)?.n ?? 0) + 1 }); return m; }, new Map<string, { d: WorkspaceData; v: V; n: number }>()).entries()];
  const posts = boards.flatMap((d) => Object.values(d.state.post_slot).filter((s) => s.status !== "published" && d.state.variant[s.id]).map((s) => ({ d, s, v: d.state.variant[s.id]! }))).sort((a, b) => a.s.at.localeCompare(b.s.at));
  const broken = boards.flatMap((d) => Object.values(d.state.connection).filter((c) => c.status === "expired").map((c) => ({ d, c })));
  const activity = boards.flatMap((d) => d.account.audit.slice(0, 15).map((a) => ({ d, a }))).sort((x, y) => y.a.at.localeCompare(x.a.at)).slice(0, 15);
  return (
    <>
      <Head title="Operations" sub="What is being made, what can go out, and what is stuck." />
      <Part title="Being made, or failed"><Table head={[...col, "Campaign", "Progress", "Problem", ""]} empty="Nothing is running and nothing failed." rows={runs.map(({ d, r, failed }) => ({ key: d.summary.id + r.id, cells: [...brand(d), <a key="c" href={href(d.summary.slug, "campaigns", r.campaignId)}>{d.state.campaign[r.campaignId]?.name}</a>, `${r.items.filter((i) => i.status !== "queued").length} of ${r.items.length}`, failed.length ? `${failed.map((i) => `${CHANNEL_NAME[i.channel]} for ${d.state.unit[i.unitId]?.name}`).join(", ")}: ${failed[0]!.error ?? "unknown problem"}` : "", failed.length > 0 && r.status === "done" && may(d, "edit") && <Button key="r" onClick={() => void sendTo(d.summary.id, { type: "run.retry", runId: r.id }, "Trying again.")}>Try again</Button>] }))} /></Part>
      <Part title="Ready to go out" sub="Approved, with nothing left in the way.">
        <Table head={[...col, "What", "For", ""]} empty="Nothing is ready yet." rows={[
          ...pages.map(({ d, v }) => ({ key: d.summary.id + v.id, cells: [...brand(d), "Landing page", <a key="u" href={href(d.summary.slug, "pages", v.id)}>{d.state.unit[v.signalUnitId]?.name}</a>, may(d, "publish") && <Button key="p" kind="main" onClick={() => void sendTo(d.summary.id, { type: "page.publish", variantId: v.id }, "The page is live.")}>Publish</Button>] })),
          ...rest.map(([key, { d, v, n }]) => ({ key, cells: [...brand(d), `${n} ${CHANNEL_NAME[v.channel]}`, d.state.campaign[v.campaignId]?.name, <a key="l" className="btn" href={href(d.summary.slug, studioFor(v.channel) === "posts" ? "calendar" : "publish")}>{studioFor(v.channel) === "posts" ? "Schedule" : "Export or push"}</a>] })),
        ]} /></Part>
      <Part title="Next posts"><Table head={[...col, "When", "Post", "State"]} empty="No posts are scheduled." rows={posts.slice(0, 12).map(({ d, s, v }) => { const stop = publishBlockers(d.state, v)[0]; return { key: d.summary.id + s.id, cells: [...brand(d), when(s.at), <a key="p" href={href(d.summary.slug, "posts", v.id)}>{CHANNEL_NAME[v.channel]}: {d.state.unit[v.signalUnitId]?.name}</a>, stop ? <><Tag tone="bad">Stopped</Tag> {stop}</> : new Date(s.at).getTime() < now ? <Tag key="t" tone="wait">Due now</Tag> : s.status === "to_post_by_hand" ? "Post by hand" : s.status === "failed" ? <Tag key="t" tone="bad">Failed</Tag> : "Scheduled"] }; })} /></Part>
      {broken.length > 0 && <Part title="Accounts to sign in again"><Table head={[...col, "Account", ""]} rows={broken.map(({ d, c }) => ({ key: d.summary.id + c.id, cells: [...brand(d), c.name, may(d, "admin") ? <Button key="r" onClick={() => void sendTo(d.summary.id, { type: "connection.set", id: c.id, connected: true }, `${c.name} is connected.`)}>Reconnect</Button> : "Ask a workspace admin"] }))} /></Part>}
      <Part title="Credits this month"><div className="credits">{boards.map((d) => <div key={d.summary.id}><b>{d.summary.name}</b><progress value={d.account.creditsUsed} max={Math.max(1, d.summary.monthlyCredits)} aria-label={`Credits used by ${d.summary.name}`} /><span>{d.account.creditsUsed.toLocaleString()} of {d.summary.monthlyCredits.toLocaleString()}</span></div>)}</div></Part>
      <Part title="Recent activity" side={data && <a href={href(data.summary.slug, "people")}>Full audit log</a>}><Table head={["When", ...col, "Who", "What", "Detail"]} rows={activity.map(({ d, a }) => ({ key: d.summary.id + a.id, cells: [ago(a.at), ...brand(d), a.actor, a.action.replace(/[._]/g, " "), a.detail] }))} /></Part>
    </>
  );
}

// ---- Manage

export function Manage() {
  const { boards, session } = useBoards();
  const admin = session.me.platformRole === "platform_admin";
  if (admin && !boards.length) return <Clients />;
  return (
    <>
      {admin && <Clients />}
      {!admin && <Head title="Manage" sub="Every brand you can open, with its people, connections, rules and plan." />}
      {boards.length > 0 ? <Part title="Brands you can open"><Table head={["Brand", "Service", "Your role", "People", "Accounts connected", "Internal check", "Credits left", ""]} rows={boards.map((d) => { const slug = d.summary.slug; return { key: d.summary.id, cells: [<a key="n" href={href(slug)}><b>{d.summary.name}</b></a>, d.summary.serviceMode === "managed" ? "Managed" : "Self-service", ROLE_LABEL[d.summary.access!.role], team(d).length, Object.values(d.state.connection).filter((c) => c.status === "connected").length, workflowOf(d.state).internalCheck ? "On" : "Off", Math.max(0, d.summary.monthlyCredits - d.account.creditsUsed).toLocaleString(), <span key="l" className="actions"><a className="btn" href={href(slug, "people")}>People</a><a className="btn" href={href(slug, "connections")}>Connections</a><a className="btn" href={href(slug, "rules")}>Rules</a></span>] }; })} /></Part> : <Empty title="No clients yet"><p>You'll see a client here once a platform admin assigns one to you, or a client grants you access.</p></Empty>}
    </>
  );
}
