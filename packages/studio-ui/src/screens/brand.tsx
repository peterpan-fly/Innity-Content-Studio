import { useState } from "react";
import type { Evidence } from "@ics/schemas";
import { isExpired } from "@ics/prototype";
import { useWorkspace } from "../store.tsx";
import { ago, Area, Button, day, Dialog, Head, Input, Part, SaveField, Select, Table, Tag } from "../ui.tsx";

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
export function Brand() {
  const { state, brand: b, send, can } = useWorkspace();
  const [adding, setAdding] = useState<Partial<Evidence> | null>(null);
  const edit = can("edit");
  const evidence = Object.values(state.evidence);
  const used = (id: string) => Object.values(state.variant).filter((v) => v.status !== "archived" && v.claims.some((c) => c.evidenceId === id)).length;
  const old = evidence.filter((e) => isExpired(state, e.id, new Date()));
  const open = Object.values(state.suggestion).filter((s) => s.status === "open");
  const lock = (field: string) => edit && <button className="text" onClick={() => void send({ type: "brand.lock", field, locked: !b.locked.includes(field) })}>{b.locked.includes(field) ? "Unlock" : "Lock"}</button>;
  const field = (name: "tagline" | "tone" | "disclaimer", label: string, rows?: number) => <SaveField label={label} rows={rows} value={b[name]} disabled={!edit || b.locked.includes(name)} hint={lock(name)} onSave={(value) => void send({ type: "brand.update", field: name, value }, "Saved as a new brand version.")} />;
  const list = (name: "valueProps" | "competitors" | "bannedWords", label: string) => <SaveField label={label} rows={4} value={b[name].join("\n")} disabled={!edit || b.locked.includes(name)} hint={<>One on each line. {lock(name)}</>} onSave={(v) => void send({ type: "brand.update", field: name, value: lines(v) }, "Saved as a new brand version.")} />;
  return (
    <>
      <Head title="Brand brain" sub={<>Version {b.version}. Read from <a href={b.website}>{b.website.replace("https://", "")}</a> {ago(b.crawledAt)}. Everything made from now on uses this.</>}>{edit && <Button onClick={() => void send({ type: "brand.recrawl" }, "Read the website again and refreshed the sources. This is simulated.")}>Read the website again</Button>}</Head>
      <section className="look" style={{ background: b.theme.tint, color: b.theme.deep }}>
        <div><small>Headings</small><b style={{ fontFamily: `"${b.headingFont}", sans-serif` }}>{b.headingFont}</b></div>
        {([["Main", b.theme.main], ["Deep", b.theme.deep], ["Accent", b.theme.accent], ["Tint", b.theme.tint]] as const).map(([n, c]) => <div key={n}><i style={{ background: c }} /><small>{n}<br />{c}</small></div>)}
      </section>
      {open.length > 0 && <Part title="Suggested rules" sub="Learned from edits people keep making. Nothing changes until you accept."><ul className="list">{open.map((s) => <li key={s.id} className="row"><div><b>{s.text}</b><span>{s.reason}</span></div>{edit && <div className="actions"><Button onClick={() => void send({ type: "suggestion.decide", id: s.id, accept: true }, "Rule added.")}>Accept</Button><Button kind="quiet" onClick={() => void send({ type: "suggestion.decide", id: s.id, accept: false })}>Dismiss</Button></div>}</li>)}</ul></Part>}
      <div className="cols">
        <Part title="Voice">{field("tagline", "Tagline")}{field("tone", "Tone", 3)}{field("disclaimer", "Legal text on every page", 4)}</Part>
        <Part title="Message">{list("valueProps", "Value propositions")}{list("bannedWords", "Banned words")}{list("competitors", "Competitors")}</Part>
      </div>
      <Part title="Evidence library" sub={old.length ? `${old.length} ${old.length === 1 ? "source needs" : "sources need"} a fresh check.` : "Every number, price and comparison must point to one of these."} side={edit && <Button onClick={() => setAdding({ type: "feature" })}>Add evidence</Button>}>
        <Table head={["What we can say", "Source", "Checked", "Used in", ""]} rows={evidence.map((e) => ({ key: e.id, cells: [<><b>{e.statement}</b><blockquote>{e.quote}</blockquote></>, e.sourceUrl ? <a href={e.sourceUrl} target="_blank" rel="noreferrer">{new URL(e.sourceUrl).hostname.replace("www.", "")}</a> : "File", isExpired(state, e.id, new Date()) ? <Tag tone="wait">{day(e.capturedAt)}, old</Tag> : day(e.capturedAt), used(e.id), edit && <span className="actions"><Button kind="quiet" onClick={() => setAdding(e)}>Edit</Button><Button kind="quiet" onClick={() => void send({ type: "evidence.remove", id: e.id }, "Removed. Anything that cited it now needs a fix.")}>Remove</Button></span>] }))} empty="Add a fact with its source to start." />
      </Part>
      <div className="cols">
        <Part title="Notes and local rules">
          <ul className="list">{Object.values(state.note).map((n) => <li key={n.id}><b>{n.text}</b><span>{n.by}, {ago(n.at)}</span></li>)}{Object.entries(b.localeRules).map(([l, r]) => <li key={l}><b>{r}</b><span>Rule for {l}</span></li>)}</ul>
          {edit && <form className="inline" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; const text = String(new FormData(f).get("text")); f.reset(); void send({ type: "note.add", text }); }}><Input label="Add a note" name="text" required /><Button type="submit">Add</Button></form>}
        </Part>
        <Part title="Version history"><ul className="list">{b.history.slice(0, 8).map((h) => <li key={h.version}><b>{h.change}</b><span>Version {h.version}, {h.by}, {ago(h.at)}</span></li>)}</ul></Part>
      </div>
      {adding && <Dialog title={adding.id ? "Edit evidence" : "Add evidence"} onClose={() => setAdding(null)}>
        <form onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; if (await send({ type: "evidence.save", id: adding.id, evidence: { type: f.type as Evidence["type"], statement: f.statement!, quote: f.quote!, sourceUrl: f.url } }, "Evidence saved.") !== undefined) setAdding(null); }}>
          <Input label="What we can say" name="statement" defaultValue={adding.statement} required />
          <Area label="The words in the source" name="quote" defaultValue={adding.quote} required />
          <Input label="Source link" name="url" type="url" defaultValue={adding.sourceUrl} required hint="Evidence can't be saved without a source." />
          <Select label="Type" name="type" defaultValue={adding.type}>{["feature", "stat", "price", "award", "policy", "customer", "testimonial"].map((t) => <option key={t}>{t}</option>)}</Select>
          <Button kind="main" type="submit">Save</Button>
        </form>
      </Dialog>}
    </>
  );
}
