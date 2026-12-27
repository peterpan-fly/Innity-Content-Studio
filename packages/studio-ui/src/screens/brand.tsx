import { useState } from "react";
import { CONTENT_KINDS, ContentKind, PRODUCT_KINDS, type Evidence } from "@ics/schemas";
import { isExpired, policyOf, readingNow } from "@ics/prototype";
import { useWorkspace } from "../store.tsx";
import { KindSelect, ago, Area, Button, Check, day, Dialog, Head, Input, Part, SaveField, Select, Table, Tag } from "../ui.tsx";

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
const CONTENT = ContentKind.options;
export function Brand() {
  const { state, brand: b, send, can, ws } = useWorkspace();
  const [adding, setAdding] = useState<Partial<Evidence> | null>(null);
  const [looking, setLooking] = useState(false);
  const edit = can("edit");
  const rules = policyOf(state).approval;
  const demo = ws.writing === "demo";
  const reading = readingNow(state, new Date());
  const last = Object.values(state.crawl).at(-1);
  const evidence = Object.values(state.evidence);
  const used = (id: string) => Object.values(state.variant).filter((v) => v.status !== "archived" && v.claims.some((c) => c.evidenceId === id)).length;
  const old = evidence.filter((e) => isExpired(state, e.id, new Date()));
  const open = Object.values(state.suggestion).filter((s) => s.status === "open");
  const lock = (field: string) => edit && <button className="text" onClick={() => void send({ type: "brand.lock", field, locked: !b.locked.includes(field) })}>{b.locked.includes(field) ? "Unlock" : "Lock"}</button>;
  const field = (name: "tagline" | "tone" | "disclaimer", label: string, rows?: number) => <SaveField label={label} rows={rows} value={b[name]} disabled={!edit || b.locked.includes(name)} hint={lock(name)} onSave={(value) => void send({ type: "brand.update", field: name, value }, "Saved as a new brand version.")} />;
  const list = (name: "valueProps" | "competitors" | "bannedWords", label: string) => <SaveField label={label} rows={4} value={b[name].join("\n")} disabled={!edit || b.locked.includes(name)} hint={<>One on each line. {lock(name)}</>} onSave={(v) => void send({ type: "brand.update", field: name, value: lines(v) }, "Saved as a new brand version.")} />;
  return (
    <>
      <Head title="Brand brain" sub={<>Version {b.version}. {b.crawledAt ? <>Read from <a href={b.website}>{b.website.replace("https://", "")}</a> {ago(b.crawledAt)}. Everything made from now on uses this.</> : <><a href={b.website}>{b.website.replace("https://", "")}</a> hasn't been read yet, so this is only a starting point.</>}</>}>{edit && <Button kind={b.crawledAt ? undefined : "main"} disabled={Boolean(reading)} onClick={() => void send({ type: "brand.recrawl" }, demo ? "Refreshed the sources. This is a demo client, so nothing was really read." : "Reading the website now. This takes a few minutes.")}>{reading ? "Reading the website…" : b.crawledAt ? "Read the website again" : "Read the website"}</Button>}</Head>
      {ws.writing === "off" && <p className="note">No AI service is set up yet, so this client's website can't be read and nothing can be written for it. An Innity platform admin needs to add one under Manage, Settings.</p>}
      {reading && <p className="note" role="status">{reading.stage === "understanding" ? `Read ${reading.pages} ${reading.pages === 1 ? "page" : "pages"}. Now working out the brand and checking every fact against its page.` : reading.pages ? `Reading the website. ${reading.pages} ${reading.pages === 1 ? "page" : "pages"} so far.` : "Opening the website."}</p>}
      {!reading && last?.status === "failed" && <p className="note" role="status">The last reading didn't work. {last.error}</p>}
      {!reading && last?.status === "running" && <p className="note" role="status">The last reading stopped before it finished. Read the website again.</p>}
      {!reading && last?.status === "done" && last.found && <p className="note" role="status">{[`Read ${last.pages} ${last.pages === 1 ? "page" : "pages"} and kept ${last.found.facts} ${last.found.facts === 1 ? "fact" : "facts"} with a source.`, last.found.dropped > 0 && `${last.found.dropped} ${last.found.dropped === 1 ? "was" : "were"} left out because the website doesn't say so word for word.`, last.found.disallowed > 0 && `${last.found.disallowed} ${last.found.disallowed === 1 ? "page was" : "pages were"} skipped because the website asks not to be read there.`, last.found.unread > 0 && `${last.found.unread} ${last.found.unread === 1 ? "page" : "pages"} didn't fit and ${last.found.unread === 1 ? "wasn't" : "weren't"} used.`, "Check the profile below before you generate."].filter(Boolean).join(" ")}</p>}
      <section className="look" style={{ background: b.theme.tint, color: b.theme.deep }}>
        <div><small>Headings</small><b style={{ fontFamily: `"${b.headingFont}", sans-serif` }}>{b.headingFont}</b></div>
        {([["Main", b.theme.main], ["Deep", b.theme.deep], ["Accent", b.theme.accent], ["Tint", b.theme.tint]] as const).map(([n, c]) => <div key={n}><i style={{ background: c }} /><small>{n}<br />{c}</small></div>)}
        {b.logoUrl && <div><small>Logo</small><img src={b.logoUrl} alt={`${b.name} logo`} referrerPolicy="no-referrer" style={{ maxHeight: 40, maxWidth: 160 }} /></div>}
        {edit && <div className="actions"><Button disabled={b.locked.includes("look")} onClick={() => setLooking(true)}>Change the look</Button>{lock("look")}</div>}
      </section>
      {b.adApproval.asked && <Part title={`Do adverts for ${b.name} need a ${b.adApproval.label} number?`} sub={`The website looks like it sells health products. In Malaysia, adverts for medicines, supplements and similar products need approval first. Nothing goes out until somebody answers.`}>{can("admin") ? <div className="actions"><Button kind="main" onClick={() => void send({ type: "brand.regulated", required: true }, "Turned on. Now choose what kind each product is.")}>Yes, ask for numbers</Button><Button onClick={() => void send({ type: "brand.regulated", required: false }, "Saved. No numbers are needed.")}>No, it doesn't</Button></div> : <p>A workspace admin needs to answer this.</p>}</Part>}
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
      <Part title="Advertising approval"><Check checked={b.adApproval.required} disabled={!can("admin")} onChange={() => void send({ type: "brand.regulated", required: !b.adApproval.required }, "Saved.")} label={<><b>Health adverts for this brand need a {b.adApproval.label} number before they go out</b><br /><small>{b.adApproval.why} Only a workspace admin can change this.</small></>} />
        {b.adApproval.required && <>
          <h3>Kind of product</h3>
          <p>Only these kinds need a number: {rules.products.map((k) => PRODUCT_KINDS[k].toLowerCase()).join(", ") || "none"}. A product whose kind isn't set needs one until you choose.</p>
          <Table head={["Product", "Kind", "Its adverts"]} rows={b.products.map((p) => ({ key: p.id, cells: [<b key="n">{p.name}</b>, <KindSelect key="k" name={p.name} value={p.kind} disabled={!can("admin")} onChange={(kind) => void send({ type: "brand.product_kind", productId: p.id, kind }, "Saved.")} />, p.kind && !rules.products.includes(p.kind) ? "No number needed" : rules.content.length === CONTENT.length ? `Need a ${b.adApproval.label} number` : `Need a ${b.adApproval.label} number, except ${CONTENT.filter((c) => !rules.content.includes(c)).map((c) => CONTENT_KINDS[c].toLowerCase()).join(", ")}`] }))} />
        </>}</Part>
      {looking && <Dialog title="Change the look" onClose={() => setLooking(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; if (await send({ type: "brand.look", main: f.main!, accent: f.accent!, headingFont: f.font! }, "Saved as a new brand version.") !== undefined) setLooking(false); }}>
          <Input label="Main colour" name="main" type="color" defaultValue={b.theme.main} />
          <Input label="Accent colour" name="accent" type="color" defaultValue={b.theme.accent} />
          <Input label="Heading font" name="font" defaultValue={b.headingFont} required />
          <p>The darker and lighter shades are worked out from the main colour, so text stays easy to read.</p>
          <Button kind="main" type="submit">Save</Button>
        </form>
      </Dialog>}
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
