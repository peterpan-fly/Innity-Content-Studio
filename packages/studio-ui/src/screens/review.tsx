import { useState, type ReactNode } from "react";
import { CHANNEL_NAME, approvalOf, isAd, isBlocked, isChecked, isPost, mergeBlocks, needsNumber, policyOf, publishBlockers, stepOf, studioFor, type Records } from "@ics/prototype";
import { formatExample } from "@ics/schemas";
import { specs, textLength, type Spec } from "@ics/platform-specs";
import { LandingPage } from "../landing.tsx";
import { Mock, PagePreview } from "../mocks.tsx";
import { useWorkspace } from "../store.tsx";
import { ago, Area, Button, Check, cx, Dialog, Empty, Head, Input, LOCALE, Part, SaveField, Select, StatusTag, Tag, when } from "../ui.tsx";

type V = Records["variant"];
const live = (v: V) => v.status !== "archived";
export const packOf = (vs: Record<string, V>, unitId: string) => Object.values(vs).filter((v) => v.signalUnitId === unitId && live(v)).sort((a, b) => a.id.localeCompare(b.id));

export function Review({ filter }: { filter?: string }) {
  const { state, link, can, send, say } = useWorkspace();
  const [campaign, setCampaign] = useState(filter && state.campaign[filter] ? filter : "");
  const [show, setShow] = useState(filter === "fix" ? "fix" : "open");
  const [picked, setPicked] = useState<string[]>([]);
  const [fixing, setFixing] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [skipped, setSkipped] = useState<{ variantId: string; reason: string }[]>([]);
  const units = Object.values(state.unit).filter((u) => (!campaign || u.campaignId === campaign) && packOf(state.variant, u.id).some((v) => show === "all" || (show === "fix" ? (v.status === "needs_review" && isBlocked(v)) || v.status === "rejected" : v.status === "needs_review")));
  const approve = async () => {
    const items = picked.flatMap((u) => packOf(state.variant, u)).filter((v) => v.status === "needs_review").map((v) => ({ variantId: v.id, contentHash: v.contentHash }));
    if (!items.length) return say("Nothing in these packs is waiting for review.");
    const r = await send<{ approved: number; skipped: typeof skipped }>({ type: "variant.approve", items });
    if (r) { say(`${r.approved} approved${r.skipped.length ? `, ${r.skipped.length} left out` : ""}.`); setSkipped(r.skipped); setPicked([]); }
  };
  return (
    <>
      <Head title="Review by pack" sub="A pack holds every output for one signal. Decide on it as a whole or piece by piece."><Button onClick={() => setSharing(true)}>Client review link</Button>{can("edit") && <Button onClick={() => setFixing(true)}>Fix many at once</Button>}</Head>
      <div className="filters">
        <Select label="Campaign" value={campaign} onChange={(e) => setCampaign(e.target.value)}><option value="">All campaigns</option>{Object.values(state.campaign).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <Select label="Show" value={show} onChange={(e) => setShow(e.target.value)}><option value="open">Waiting for review</option><option value="fix">Needs a fix</option><option value="all">Everything</option></Select>
        {can("approve") && <Button kind="main" disabled={!picked.length} onClick={() => void approve()}>{picked.length ? `Approve ${picked.length} ${picked.length === 1 ? "pack" : "packs"}` : "Choose packs to approve"}</Button>}
      </div>
      {skipped.length > 0 && <Part title="Left out of the approval"><ul className="list">{skipped.map((s) => { const v = state.variant[s.variantId]!; return <li key={s.variantId}><a href={link("pack", v.signalUnitId)}><b>{CHANNEL_NAME[v.channel]}: {state.unit[v.signalUnitId]?.name}</b><span>{s.reason}</span></a></li>; })}</ul></Part>}
      {units.length ? <div className="packs">{units.map((u) => { const vs = packOf(state.variant, u.id); const first = vs.find((v) => v.channel === "landing_page") ?? vs[0]!; const blocked = vs.filter((v) => isBlocked(v) && v.status === "needs_review").length; return (
        <article key={u.id} className={cx(picked.includes(u.id) && "on")}>
          <a href={link("pack", u.id)} aria-label={`Open ${u.name}`} tabIndex={-1}><Mock variant={first} /></a>
          <div><h3><a href={link("pack", u.id)}>{u.name}</a></h3><p>{vs.length} outputs, {LOCALE[u.locale] ?? u.locale}{blocked > 0 && <> <Tag tone="bad">{blocked} to fix</Tag></>}</p>
            {can("approve") && <Check label="Choose" checked={picked.includes(u.id)} onChange={() => setPicked(picked.includes(u.id) ? picked.filter((x) => x !== u.id) : [...picked, u.id])} />}</div>
        </article>); })}</div> : <Empty title={show === "fix" ? "Nothing needs a fix" : "Nothing is waiting"}><p>Choose “Everything” to see finished packs.</p></Empty>}
      {fixing && <FixMany onClose={() => setFixing(false)} campaign={campaign} />}
      {sharing && <ShareLink onClose={() => setSharing(false)} campaign={campaign} />}
    </>
  );
}
function FixMany({ onClose, campaign }: { onClose: () => void; campaign: string }) {
  const { state, send } = useWorkspace();
  const [find, setFind] = useState("");
  const [replace, setReplace] = useState("");
  const [off, setOff] = useState<string[]>([]);
  const hits = find.trim() ? Object.values(state.variant).filter((v) => live(v) && (!campaign || v.campaignId === campaign) && JSON.stringify(v.content).includes(JSON.stringify(find).slice(1, -1))) : [];
  const chosen = hits.filter((v) => !off.includes(v.id));
  return (
    <Dialog title="Fix many at once" onClose={onClose} wide>
      <div className="pair"><Input label="Replace" value={find} onChange={(e) => setFind(e.target.value)} /><Input label="With" value={replace} onChange={(e) => setReplace(e.target.value)} /></div>
      <p>{find ? `${hits.length} ${hits.length === 1 ? "output contains" : "outputs contain"} this. Each one you change needs a new approval.` : "Type the words to change. You'll see every output they appear in first."}</p>
      <div className="scrollbox" tabIndex={0} role="group" aria-label="Outputs that contain it">{hits.map((v) => <Check key={v.id} checked={!off.includes(v.id)} onChange={() => setOff(off.includes(v.id) ? off.filter((x) => x !== v.id) : [...off, v.id])} label={<>{CHANNEL_NAME[v.channel]}: {state.unit[v.signalUnitId]?.name} <StatusTag status={v.status} /></>} />)}</div>
      <Button kind="main" disabled={!chosen.length} onClick={async () => { if (await send({ type: "variant.fix_all", variantIds: chosen.map((v) => v.id), find, replace }, `Changed ${chosen.length} ${chosen.length === 1 ? "output" : "outputs"}.`) !== undefined) onClose(); }}>Change {chosen.length} {chosen.length === 1 ? "output" : "outputs"}</Button>
    </Dialog>
  );
}
function ShareLink({ onClose, campaign }: { onClose: () => void; campaign: string }) {
  const { state, send, link, can } = useWorkspace();
  const [c, setC] = useState(campaign || Object.keys(state.campaign)[0] || "");
  const links = Object.values(state.review_link);
  return (
    <Dialog title="Client review link" onClose={onClose}>
      <p>Shows one campaign's packs and nothing else in the workspace. It stops working after 7 days.</p>
      {can("edit") && <div className="inline"><Select label="Campaign" value={c} onChange={(e) => setC(e.target.value)}>{Object.values(state.campaign).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select><Button disabled={!c} onClick={() => void send({ type: "review_link.create", campaignId: c }, "Link created.")}>Create link</Button></div>}
      <ul className="list">{links.map((l) => { const ended = l.revoked || new Date(l.expiresAt) < new Date(); return <li key={l.id} className="row"><div><b>{state.campaign[l.campaignId]?.name}</b><span>{ended ? "Ended" : `Ends ${ago(l.expiresAt).replace("just now", "in 7 days")}`}, made by {l.createdBy}</span></div>{!ended && <span className="actions"><a className="btn" href={link("shared", l.id)}>Preview</a>{can("edit") && <Button kind="quiet" onClick={() => void send({ type: "review_link.revoke", id: l.id })}>End</Button>}</span>}</li>; })}</ul>
    </Dialog>
  );
}
/** What a client sees from a link: the packs of one campaign, with no way into the rest. */
export function Shared({ id }: { id: string }) {
  const { state, brand, link } = useWorkspace();
  const l = state.review_link[id];
  if (!l || l.revoked || new Date(l.expiresAt) < new Date()) return <Empty title="This review link has ended"><p>Ask the person who sent it for a new one.</p></Empty>;
  return (
    <div className="shared"><p className="note">This is what the client sees. <a href={link("review")}>Back to review</a></p>
      <h1>{brand.name}: {state.campaign[l.campaignId]?.name}</h1>
      {Object.values(state.unit).filter((u) => u.campaignId === l.campaignId && packOf(state.variant, u.id).length).map((u) => <Part key={u.id} title={u.name} sub={u.kind.replace("_", " ")}><div className="board">{packOf(state.variant, u.id).map((v) => <figure key={v.id} className={v.channel === "landing_page" ? "big" : ""}><figcaption>{CHANNEL_NAME[v.channel]} <StatusTag status={v.status} blocked={isBlocked(v)} /></figcaption><Mock variant={v} /></figure>)}</div></Part>)}
    </div>
  );
}

export function Pack({ unitId }: { unitId: string }) {
  const { state, link, can, send, say } = useWorkspace();
  const unit = state.unit[unitId];
  const [openId, setOpen] = useState<string | null>(null);
  if (!unit) return <Empty title="That signal no longer exists"><a href={link("review")}>Back to review</a></Empty>;
  const vs = packOf(state.variant, unitId);
  const c = state.campaign[unit.campaignId]!;
  const siblings = c.plan.units.filter((u) => packOf(state.variant, u).length);
  const at = siblings.indexOf(unitId);
  const open = vs.find((v) => v.id === openId) ?? vs.find((v) => v.channel === "landing_page") ?? vs[0];
  const waiting = vs.filter((v) => v.status === "needs_review");
  const ok = waiting.filter((v) => stepOf(state, v) === "approve");
  const check = waiting.filter((v) => stepOf(state, v) === "check");
  const evidence = [...new Set(vs.flatMap((v) => v.claims.map((x) => x.evidenceId)))].filter((x): x is string => Boolean(x && state.evidence[x]));
  return (
    <>
      <nav className="crumbs" aria-label="Pack"><a href={link("campaigns", c.id)}>{c.name}</a><span>{at >= 0 && `${at + 1} of ${siblings.length}`}</span>{at > 0 && <a href={link("pack", siblings[at - 1])}>Previous</a>}{at >= 0 && at < siblings.length - 1 && <a href={link("pack", siblings[at + 1])}>Next</a>}</nav>
      <Head title={unit.name} sub={<>{unit.kind.replace("_", " ")}{unit.audience || unit.rawText !== unit.name ? `. ${unit.audience ?? unit.rawText}` : ""} · {LOCALE[unit.locale] ?? unit.locale} · Promise: {c.offer}</>}>
        {can("edit") && check.length > 0 && <Button onClick={async () => { const r = await send<{ checked: number }>({ type: "workflow.check", items: check.map((v) => ({ variantId: v.id, contentHash: v.contentHash })) }); if (r) say(`${r.checked} passed the internal check.`); }}>Pass the check for {check.length}</Button>}
        {can("approve") && waiting.length > 0 && <Button kind="main" disabled={!ok.length} onClick={async () => { const r = await send<{ approved: number; skipped: unknown[] }>({ type: "variant.approve", items: waiting.map((v) => ({ variantId: v.id, contentHash: v.contentHash })) }); if (r) say(`${r.approved} approved${r.skipped.length ? `, ${r.skipped.length} aren't ready` : ""}.`); }}>Approve {ok.length} of {waiting.length}</Button>}
      </Head>
      {!vs.length || !open ? <Empty title="Nothing has been made for this signal"><a className="btn main" href={link("campaigns", c.id)}>Open the campaign</a></Empty> : (
        <div className="studio">
          <div>
            <div className="tabs" role="tablist" aria-label="Outputs">{vs.map((v) => { const same = vs.filter((x) => x.channel === v.channel); return <button key={v.id} role="tab" aria-selected={v.id === open.id} onClick={() => setOpen(v.id)}>{CHANNEL_NAME[v.channel]}{same.length > 1 && ` ${same.indexOf(v) + 1}`}<i className={cx("dot", v.status === "needs_review" ? (isBlocked(v) ? "bad" : "wait") : v.status === "rejected" ? "bad" : v.status === "live" ? "live" : "good")} /></button>; })}</div>
            {open.channel === "landing_page" ? <PageStage key={open.id} variant={open} /> : <div className="stage"><Mock variant={open} /></div>}
            <Part title="Evidence used in this pack">{evidence.length ? <ul className="list">{evidence.map((e) => <li key={e}><b>{state.evidence[e]!.statement}</b><span>“{state.evidence[e]!.quote}” <a href={state.evidence[e]!.sourceUrl} target="_blank" rel="noreferrer">Source</a></span></li>)}</ul> : <p className="none">This pack makes no number, price or comparison claims.</p>}</Part>
          </div>
          <Inspector key={open.id} v={open}><a className="btn" href={link(studioFor(open.channel), open.id)}>Open in the {STUDIO_NAME[studioFor(open.channel)].toLowerCase()}</a><Fields v={open} /></Inspector>
        </div>
      )}
    </>
  );
}
function PageStage({ variant }: { variant: V }) {
  const { state, brand } = useWorkspace();
  const [device, setDevice] = useState("desktop");
  const [view, setView] = useState("variant");
  if (variant.content.type !== "page") return null;
  const base = state.base_page[variant.content.basePageId]!;
  return (
    <div className="stage">
      <div className="toggles"><div role="group" aria-label="Version">{[["variant", "This variant"], ["base", "Original"], ["both", "Side by side"]].map(([k, n]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k!)}>{n}</button>)}</div><div role="group" aria-label="Device">{["desktop", "phone"].map((d) => <button key={d} aria-pressed={device === d} onClick={() => setDevice(d)}>{d === "phone" ? "Phone" : "Desktop"}</button>)}</div><small>/{variant.content.slug}, {variant.content.indexing === "index" ? "can be indexed" : "hidden from search"}</small></div>
      <div className={cx("device", device, view === "both" && "both")}>{view !== "variant" && <div className="frame" tabIndex={0} role="group" aria-label="Page preview"><LandingPage brandName={brand.name} theme={brand.theme} headingFont={brand.headingFont} blocks={mergeBlocks(base, {})} /></div>}{view !== "base" && <div className="frame" tabIndex={0} role="group" aria-label="Page preview"><PagePreview variant={variant} showChanges={view === "both"} /></div>}</div>
    </div>
  );
}

const PAGE_FIELDS = [["headline", "Headline"], ["subhead", "Introduction"], ["title", "Section title"], ["text", "Text"], ["cta", "Button"]] as const;
export const BLOCK_NAME: Record<string, string> = { hero: "Opening", benefits: "Benefits", proof: "Proof", steps: "Steps", comparison: "Comparison", faq: "Questions", form: "Form", cta: "Closing action", legal: "Legal text" };

export const STUDIO_NAME = { ads: "Ads studio", posts: "Social post studio", pages: "Landing page studio" } as const;

export function Fields({ v, bare }: { v: V; bare?: boolean }) {
  const { state, send, can } = useWorkspace();
  const off = !can("edit");
  const save = (path: (string | number)[]) => (value: string) => void send({ type: "variant.edit", variantId: v.id, path, value }, "Saved. This version needs approval.");
  const c = v.content;
  const rule = (f: string) => (specs as Record<string, Spec | undefined>)[v.channel]?.fields[f];
  const count = (f: string, s: string) => { const r = rule(f); return r && <span className={textLength(s) > r.max ? "over" : ""}>{textLength(s)} of {r.max} characters</span>; };
  if (c.type === "page")
    return <>{mergeBlocks(state.base_page[c.basePageId]!, c.blocks).map((b) => <details key={b.id} open={b.type === "hero"}><summary>{BLOCK_NAME[b.type]}{b.locked ? <Tag>Locked</Tag> : c.blocks[b.id] && <Tag tone="wait">Changed</Tag>}</summary>
      {PAGE_FIELDS.map(([k, n]) => b.data[k] !== undefined && <SaveField key={k} label={n} value={b.data[k]!} rows={k === "subhead" || k === "text" ? 4 : undefined} disabled={off || b.locked} onSave={save(["blocks", b.id, k])} />)}
      {b.data.items?.map((it, i) => <div className="item" key={i}><SaveField label={`Item ${i + 1}`} value={it.title} disabled={off || b.locked} onSave={save(["blocks", b.id, "items", i, "title"])} /><SaveField label="Text" rows={2} value={it.text} disabled={off || b.locked} onSave={save(["blocks", b.id, "items", i, "text"])} /></div>)}
    </details>)}</>;
  const disclosure = !bare && <Disclosure v={v} />;
  if (c.type === "ad")
    return <>{Object.entries(c.fields).map(([k, val]) => Array.isArray(val) ? val.map((x, i) => <SaveField key={k + i} label={`${rule(k)?.label ?? k} ${i + 1}`} value={x} disabled={off} hint={count(k, x)} onSave={save(["fields", k, i])} />) : <SaveField key={k} label={rule(k)?.label ?? k} rows={val.length > 60 ? 4 : undefined} value={val} disabled={off} hint={count(k, val)} onSave={save(["fields", k])} />)}</>;
  if (c.type === "video_script")
    return <><SaveField label="Hook" value={c.hook} disabled={off} onSave={save(["hook"])} />{c.scenes.map((s, i) => <details key={i}><summary>Scene {i + 1}, {s.seconds} seconds</summary><SaveField label="Shot" value={s.shot} disabled={off} onSave={save(["scenes", i, "shot"])} /><SaveField label="On screen" value={s.onScreen} disabled={off} onSave={save(["scenes", i, "onScreen"])} /><SaveField label="Spoken" rows={2} value={s.spoken} disabled={off} onSave={save(["scenes", i, "spoken"])} /></details>)}<SaveField label="Caption" rows={3} value={c.caption} disabled={off} hint={count("caption", c.caption)} onSave={save(["caption"])} />{disclosure}</>;
  return <>{c.title !== undefined && <SaveField label="Title" value={c.title} disabled={off} hint={count("title", c.title)} onSave={save(["title"])} />}<SaveField label="Caption" rows={8} value={c.caption} disabled={off} hint={count("caption", c.caption)} onSave={save(["caption"])} />{c.slides?.map((s, i) => <SaveField key={i} label={`Slide ${i + 1}`} value={s} disabled={off} onSave={save(["slides", i])} />)}{disclosure}</>;
}

export function Disclosure({ v }: { v: V }) {
  const { send, can } = useWorkspace();
  const c = v.content;
  if (!("disclosure" in c)) return null;
  return <fieldset className="disclose" disabled={!can("edit")}><legend>Disclosure</legend>{(["ai", "commercial"] as const).map((k) => <Select key={k} label={k === "ai" ? "Made with AI" : "Commercial content"} value={String(c.disclosure[k])} onChange={(e) => { if (e.target.value !== "null") void send({ type: "variant.edit", variantId: v.id, path: ["disclosure", k], value: e.target.value === "true" }); }}><option value="null">Choose one</option><option value="true">Yes, declare it</option><option value="false">No</option></Select>)}</fieldset>;
}

/** Status, problems and every decision a person can take on one output. The approval queue and the studios share it. */
export function Decide({ v }: { v: V }) {
  const { state, send, can, brand, link } = useWorkspace();
  const [rejecting, setRejecting] = useState(false);
  const approval = approvalOf(state, v);
  const stops = publishBlockers(state, v);
  const reg = brand.adApproval;
  const hasNumber = v.regulatoryRef?.contentHash === v.contentHash;
  const step = stepOf(state, v);
  const mine = [{ variantId: v.id, contentHash: v.contentHash }];
  const slot = state.post_slot[v.id];
  return (
    <>
      <header><h2>{CHANNEL_NAME[v.channel]}</h2><StatusTag status={v.status} blocked={isBlocked(v)} /></header>
      {v.issues.length > 0 && <ul className="issues">{v.issues.map((i, n) => <li key={n} className={i.severity}>{i.message}</li>)}</ul>}
      {isChecked(v) && <p className="note">Checked by {v.checked!.by}, {ago(v.checked!.at)}.</p>}
      {step === "check" && (can("edit") ? <div className="actions"><Button kind="main" onClick={async () => { await send({ type: "workflow.check", items: mine }, "Checked. It can be approved now."); }}>Pass the internal check</Button></div> : <p className="note">The team checks this before it can be approved.</p>)}
      {v.status === "needs_review" && can("approve") && <div className="actions">{step !== "check" && <Button kind="main" disabled={isBlocked(v)} onClick={() => void send({ type: "variant.approve", items: mine }, "Approved.")}>Approve this version</Button>}<Button onClick={() => setRejecting(true)}>Reject</Button></div>}
      {step === "approve" && !can("approve") && <p className="note">Waiting for the client. Your role can edit this but not approve it.</p>}
      {approval && <p className="note">{approval.decision === "approved" ? "Approved" : "Rejected"} by {approval.userName}, {ago(approval.at)}{approval.note && `: ${approval.note}`}. Version {v.version}, <code>{v.contentHash.slice(0, 10)}</code></p>}
      {(hasNumber || needsNumber(state, v)) && approval?.decision === "approved" && (hasNumber ? <p className="note">Advertising approval: {v.regulatoryRef!.value}</p> : can("edit") || can("publish") ? <form className="inline" onSubmit={(e) => { e.preventDefault(); void send({ type: "variant.regulatory", variantId: v.id, value: String(new FormData(e.currentTarget).get("ref")) }, "Number saved for this version."); }}><Input label={`${reg.label} number`} name="ref" placeholder={formatExample(policyOf(state).approval.format)} required hint={reg.why} /><Button type="submit">Save</Button></form> : null)}
      {v.status === "approved" && v.content.type === "page" && can("publish") && <><Button kind="main" disabled={stops.length > 0} onClick={() => void send({ type: "page.publish", variantId: v.id }, "The page is live.")}>Publish the page</Button>{stops.length > 0 && <p className="note">{stops.join(" ")}</p>}</>}
      {isPost(v.channel) && slot && <p className="note">{slot.status === "published" ? "Posted" : slot.status === "to_post_by_hand" ? "To post by hand" : "Scheduled"}, {when(slot.at)}. <a href={link("calendar")}>Open the calendar</a></p>}
      {isPost(v.channel) && !slot && v.status === "approved" && can("publish") && (stops.length ? <p className="note">{stops.join(" ")}</p> : <form className="inline" onSubmit={(e) => { e.preventDefault(); void send({ type: "post.schedule", variantId: v.id, at: `${String(new FormData(e.currentTarget).get("at"))}:00+08:00` }, "Scheduled."); }}><Input label="Post at, Malaysia time" name="at" type="datetime-local" required /><Button type="submit">Schedule</Button></form>)}
      {isAd(v.channel) && v.status === "approved" && <p className="note">{stops.length ? stops.join(" ") : <>Ready. <a href={link("publish")}>Make the files or push it</a></>}</p>}
      {v.status === "live" && v.content.type === "page" && <a className="btn" href={link("publish")}>See it in Publish</a>}
      {rejecting && <Dialog title="Reject with a reason" onClose={() => setRejecting(false)}><form onSubmit={async (e) => { e.preventDefault(); if (await send({ type: "variant.reject", variantId: v.id, reason: String(new FormData(e.currentTarget).get("reason")) }, "Rejected. The maker can see your reason.") !== undefined) setRejecting(false); }}><Area label="What needs to change?" name="reason" required /><Button kind="danger" type="submit">Reject</Button></form></Dialog>}
    </>
  );
}
export function Comments({ v }: { v: V }) {
  const { send } = useWorkspace();
  return <details open={v.comments.length > 0}><summary>Comments{v.comments.length > 0 && ` (${v.comments.length})`}</summary><ul className="list">{v.comments.map((c, i) => <li key={i}><b>{c.text}</b><span>{c.by}, {ago(c.at)}</span></li>)}</ul><form className="inline" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; const text = String(new FormData(f).get("t")); f.reset(); void send({ type: "variant.comment", variantId: v.id, text }); }}><Input label="Add a comment" name="t" required /><Button type="submit">Add</Button></form></details>;
}
/** The panel beside a preview: decisions first, then `children`, then help, comments and history. */
export function Inspector({ v, children }: { v: V; children: ReactNode }) {
  const { send, can } = useWorkspace();
  const [reply, setReply] = useState("");
  return (
    <aside className="inspector" aria-label={`${CHANNEL_NAME[v.channel]} details`}>
      <Decide v={v} />
      {v.hypothesis && <p className="why"><b>Why this angle</b>{v.hypothesis}</p>}
      {children}
      {can("edit") && <form className="chat" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget; const text = String(new FormData(f).get("t")); f.reset(); setReply((await send<{ reply: string }>({ type: "variant.chat", variantId: v.id, text }))?.reply ?? ""); }}><Input label="Ask for a change" name="t" placeholder="Make it shorter" required /><Button type="submit">Send</Button>{reply && <p role="status">{reply}</p>}</form>}
      <Comments v={v} />
      <details><summary>Version history</summary><ul className="list"><li><b>Version {v.version}, current</b><span>{ago(v.updatedAt)}</span></li>{[...v.history].reverse().map((h) => <li key={h.version} className="row"><div><b>Version {h.version}</b><span>Replaced by {h.by}, {ago(h.at)}</span></div>{can("edit") && <Button kind="quiet" onClick={() => void send({ type: "variant.restore", variantId: v.id, version: h.version }, `Version ${h.version} is back as a new version.`)}>Restore</Button>}</li>)}</ul></details>
    </aside>
  );
}
