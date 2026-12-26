import { useState } from "react";
import { lift, type Records } from "@ics/prototype";
import { useWorkspace } from "../store.tsx";
import { ago, Button, Dialog, Empty, Head, LOCALE, Part, Table, Tag } from "../ui.tsx";

export function Results() {
  const { state, link, can, send } = useWorkspace();
  const [open, setOpen] = useState<string | null>(null);
  const s = state.settings.settings!;
  const pages = Object.values(state.result).filter((r) => state.variant[r.variantId]).map((r) => ({ r, l: lift(r.base, r.variant, s.minSessions, s.minConversions), name: state.unit[state.variant[r.variantId]!.signalUnitId]?.name ?? "" }));
  const winner = pages.filter((p) => p.l.enough && p.l.low > 0).sort((a, b) => (b.l.enough ? b.l.lift : 0) - (a.l.enough ? a.l.lift : 0))[0];
  const tracked = Object.values(state.visibility).filter((v) => state.unit[v.id]?.status === "active");
  const p = open ? state.visibility[open] : undefined;
  return (
    <>
      <Head title={winner?.l.enough ? `“${winner.name}” beats the original page by ${Math.round(winner.l.lift)}%` : "No clear winner yet"} sub="Simulated numbers. Half the visitors get the matched page and half get the original." />
      {pages.length ? <>
        {winner && <Part title="Conversion rate, day by day" sub={winner.name}><Lines daily={winner.r.daily} /></Part>}
        <Part title="Lift against the original page" sub={`Shown once both pages have ${s.minSessions.toLocaleString()} visits and ${s.minConversions} conversions. The bar is the 95% range.`}>
          <div className="lifts">{pages.map(({ r, l, name }) => <div key={r.id}><a href={link("pack", state.variant[r.variantId]!.signalUnitId)}>{name}</a>{l.enough ? <Range l={l} /> : <div className="gather"><progress value={Math.min(r.variant.sessions, r.base.sessions)} max={s.minSessions} aria-label="Visits collected" /><span>Not enough data: {Math.min(r.variant.sessions, r.base.sessions).toLocaleString()} of {s.minSessions.toLocaleString()} visits</span></div>}<b>{l.enough ? `${l.lift > 0 ? "+" : ""}${l.lift.toFixed(0)}%` : ""}</b></div>)}</div>
          <Table head={["Page", "Original", "Matched page", "Conversions we counted", "Conversions the ad platform reports"]} rows={pages.map(({ r, name }) => ({ key: r.id, cells: [name, r.base.sessions ? `${((r.base.conversions / r.base.sessions) * 100).toFixed(1)}% of ${r.base.sessions.toLocaleString()}` : "No visits", r.variant.sessions ? `${((r.variant.conversions / r.variant.sessions) * 100).toFixed(1)}% of ${r.variant.sessions.toLocaleString()}` : "No visits", r.base.conversions + r.variant.conversions, r.platformConversions] }))} />
          <p className="none">The two conversion counts measure different things, so they are never added together.</p>
        </Part>
      </> : <Empty title="Nothing to measure yet"><p>Publish a page to start the comparison.</p></Empty>}
      <Part title="Do AI answers mention the brand?" sub="Each question is asked several times, because AI answers change from run to run.">
        <Table head={["Question", "Mentioned", "Cited our page", "Named a competitor", "Samples", ""]} rows={tracked.map((v) => { const n = v.runs.length; const share = (f: (r: Records["visibility"]["runs"][number]) => unknown) => `${Math.round((v.runs.filter(f).length / n) * 100)}%`; return { key: v.id, cells: [<b key="b">{state.unit[v.id]!.name}</b>, <Meter key="m" value={v.runs.filter((r) => r.mentioned).length / n} />, share((r) => r.cited), share((r) => r.competitor), n, <span key="a" className="actions"><Button onClick={() => setOpen(v.id)}>Answers</Button>{can("edit") && <Button kind="quiet" onClick={() => void send({ type: "visibility.sample", unitId: v.id }, "One more sample added. This is simulated.")}>Sample again</Button>}</span>] }; })} empty="Tracked questions appear here." />
        <p className="none">Results come from official APIs and can differ from the apps people use. A change here doesn't prove a page caused it.</p>
      </Part>
      {p && <Dialog title={state.unit[p.id]!.name} onClose={() => setOpen(null)} wide><ul className="list">{p.runs.map((r, i) => <li key={i}><b>{r.engine} <Tag tone={r.mentioned ? "good" : "idle"}>{r.mentioned ? "Mentioned" : "Not mentioned"}</Tag></b><span>“{r.answer}”</span><span>{r.method}, {LOCALE[r.locale] ?? r.locale}, {ago(r.at)}{r.cited && `, cited ${r.cited}`}{r.competitor && `, named ${r.competitor}`}</span></li>)}</ul></Dialog>}
    </>
  );
}
const Meter = ({ value }: { value: number }) => <span className="meter"><i style={{ width: `${value * 100}%` }} /><b>{Math.round(value * 100)}%</b></span>;
function Range({ l }: { l: { lift: number; low: number; high: number } }) {
  // One scale for every bar, from -60% to +140%.
  const x = (v: number) => `${Math.min(100, Math.max(0, ((v + 60) / 200) * 100))}%`;
  return <div className={`range ${l.low > 0 ? "up" : l.high < 0 ? "down" : ""}`} role="img" aria-label={`Between ${l.low.toFixed(0)}% and ${l.high.toFixed(0)}%`}><i className="zero" style={{ left: x(0) }} /><i className="span" style={{ left: x(l.low), width: `calc(${x(l.high)} - ${x(l.low)})` }} /><i className="mid" style={{ left: x(l.lift) }} /><small>{l.low.toFixed(0)}% to {l.high > 0 ? "+" : ""}{l.high.toFixed(0)}%{l.low <= 0 && l.high >= 0 ? ", could be chance" : ""}</small></div>;
}
function Lines({ daily }: { daily: Records["result"]["daily"] }) {
  const top = Math.ceil(Math.max(...daily.flatMap((d) => [d.base, d.variant])));
  const x = (i: number) => 46 + (i / Math.max(1, daily.length - 1)) * 690;
  const y = (v: number) => 216 - (v / top) * 190;
  const path = (k: "base" | "variant") => daily.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(d[k]).toFixed(1)}`).join("");
  const last = daily.at(-1)!;
  // Keep the two end labels apart when the lines finish close together.
  const gap = y(last.base) - y(last.variant);
  const nudge = Math.abs(gap) < 20 ? ((20 - Math.abs(gap)) / 2) * (gap < 0 ? -1 : 1) : 0;
  return (
    <div className="scroll" tabIndex={0} role="group" aria-label="Chart, scrolls sideways on a small screen"><svg viewBox="0 0 880 250" className="lines" role="img" aria-label={`Daily conversion rate. On the last day the matched page reached ${last.variant}% and the original ${last.base}%.`}>
      {Array.from({ length: top + 1 }, (_, v) => v).filter((v) => top < 6 || v % 2 === 0).map((v) => <g key={v}><path d={`M46 ${y(v)}H736`} className="gridline" /><text x="38" y={y(v) + 5} textAnchor="end">{v}%</text></g>)}
      <path d={path("base")} className="base" /><path d={path("variant")} className="var" />
      <text x="746" y={y(last.variant) + 5 - nudge} className="lv">Matched page</text><text x="746" y={y(last.base) + 5 + nudge} className="lb">Original</text>
      {daily.map((d, i) => (i % 2 === 0 || daily.length < 7) && <text key={d.date} x={x(i)} y="242" textAnchor="middle">{new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</text>)}
    </svg></div>
  );
}
