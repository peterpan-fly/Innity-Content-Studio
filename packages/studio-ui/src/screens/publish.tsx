import { useState } from "react";
import type { Channel } from "@ics/schemas";
import { CHANNEL_NAME, isAd, pageUrl, publishBlockers, type Records } from "@ics/prototype";
import { LandingPage } from "../landing.tsx";
import { Mock } from "../mocks.tsx";
import { useWorkspace } from "../store.tsx";
import { ago, Button, CopyButton, day, Dialog, Empty, Head, Input, Part, Select, StatusTag, Table, Tag, when } from "../ui.tsx";

export function Publish() {
  const { api, state, link, can, send, ws, brand } = useWorkspace();
  const [view, setView] = useState<string | null>(null);
  const [exported, setExported] = useState<string | null>(null);
  const [c, setC] = useState(Object.keys(state.campaign)[0] ?? "");
  const [set, setSet] = useState<string | null>(null);
  const pages = Object.values(state.published);
  const ready = Object.values(state.variant).filter((v) => v.channel === "landing_page" && v.status === "approved" && !state.published[(v.content as { slug: string }).slug]);
  const p = view ? state.published[view] : undefined;
  const x = exported ? state.export[exported] : undefined;
  const change = set ? state.changeset[set] : undefined;
  const campaign = state.campaign[c];
  const pub = can("publish");
  const dry = async (platform: string, mode: "copy" | "urls") => { const r = await send<{ changeSetId: string }>({ type: "push.dry_run", campaignId: c, platform, mode }); if (r) setSet(r.changeSetId); };
  return (
    <>
      <Head title="Publish" sub="Pages go live here. Ads leave paused, and posts go to the calendar."><a className="btn" href={link("calendar")}>Open the calendar</a></Head>
      <Part title="Landing pages">
        <Table head={["Page", "Address", "Search", "Published", ""]} rows={pages.map((g) => { const v = state.variant[g.variantId]; const newer = v && v.contentHash !== g.contentHash; return { key: g.id, cells: [<><b>{g.title}</b>{newer && <><br /><Tag tone="wait">Newer version waiting</Tag></>}</>, api.kind === "server" ? <a key="u" href={`/p/${ws.slug}/${g.id}`} target="_blank" rel="noreferrer">/{g.id}</a> : <button key="u" className="text" onClick={() => setView(g.id)}>/{g.id}</button>, g.indexing === "index" ? "Indexed" : "Hidden", g.fallback ? <Tag key="f">Showing the original</Tag> : ago(g.publishedAt), pub && <span key="a" className="actions">{newer && v.status === "approved" && <Button kind="main" onClick={() => void send({ type: "page.publish", variantId: v.id }, "The new version is live.")}>Update</Button>}{g.previous.length > 0 && <Button onClick={() => void send({ type: "page.rollback", slug: g.id }, "Visitors see the previous version now.")}>Roll back</Button>}{!g.fallback && <Button kind="quiet" onClick={() => void send({ type: "page.unpublish", slug: g.id }, "Visitors now get the original page.")}>Unpublish</Button>}</span>] }; })} empty="No page has been published yet." />
        {ready.length > 0 && <><h3>Approved, not live yet</h3><Table head={["Page", "Before it can go live", ""]} rows={ready.map((v) => { const stop = publishBlockers(state, v); return { key: v.id, cells: [<a key="a" href={link("pack", v.signalUnitId)}>{state.unit[v.signalUnitId]?.name}</a>, stop.join(" ") || "Ready", pub && <Button key="p" kind="main" disabled={stop.length > 0} onClick={() => void send({ type: "page.publish", variantId: v.id }, "The page is live.")}>Publish</Button>] }; })} /></>}
      </Part>
      {campaign ? <Part title="Ads and post files" sub="Only approved items with a live page are included." side={<Select label="Campaign" value={c} onChange={(e) => setC(e.target.value)}>{Object.values(state.campaign).map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</Select>}>
        <Table head={["Platform", "Approved", "Ready", ""]} rows={campaign.channels.filter((ch) => ch !== "landing_page").map((ch) => { const all = Object.values(state.variant).filter((v) => v.campaignId === c && v.channel === ch && v.status !== "archived"); const good = all.filter((v) => ["approved", "live", "paused"].includes(v.status)); const go = good.filter((v) => !publishBlockers(state, v).length); const conn = isAd(ch) ? state.connection[ch.replace("_ads", "")] : undefined; return { key: ch, cells: [<b key="b">{CHANNEL_NAME[ch]}</b>, `${good.length} of ${all.length}`, go.length, <span key="a" className="actions">{can("edit") && <Button disabled={!go.length} onClick={async () => { const r = await send<{ exportId: string }>({ type: "export.create", campaignId: c, channel: ch }); if (r) setExported(r.exportId); }}>Make files</Button>}{conn?.status === "connected" && can("edit") && <><Button onClick={() => void dry(conn.platform, "copy")}>Copy campaign</Button><Button onClick={() => void dry(conn.platform, "urls")}>Update links</Button></>}{conn && conn.status !== "connected" && conn.status !== "export_only" && <a href={link("connections")}>Connect to push</a>}</span>] }; })} />
        {Object.keys(state.export).length > 0 && <><h3>Files made</h3><Table head={["Platform", "Items", "Made", ""]} rows={Object.values(state.export).reverse().map((e) => ({ key: e.id, cells: [CHANNEL_NAME[e.channel], `${e.count}${e.skipped ? `, ${e.skipped} left out` : ""}`, `${e.by}, ${ago(e.createdAt)}`, <Button key="o" onClick={() => setExported(e.id)}>Open</Button>] }))} /></>}
      </Part> : null}
      {p && <Dialog title={pageUrl(ws.slug, p.id)} onClose={() => setView(null)} wide><p className="note">{p.fallback ? "This page is unpublished, so visitors see the original." : `Live since ${day(p.publishedAt)}.`} {p.indexing === "noindex" ? "Search engines are told not to list it." : "Search engines may list it."}</p><div className="frame" tabIndex={0} role="group" aria-label="Page preview"><LandingPage brandName={p.brandName} theme={p.theme} headingFont={brand.headingFont} blocks={p.blocks} answer={p.purpose === "answer" && !p.fallback} updated={day(p.publishedAt)} /></div></Dialog>}
      {x && <Dialog title={`${CHANNEL_NAME[x.channel]} files`} onClose={() => setExported(null)} wide>{x.files.map((f) => <div key={f.name}><div className="row"><h3>{f.name}</h3><CopyButton text={f.text} /></div><pre>{f.text}</pre></div>)}</Dialog>}
      {change && <ChangeSet change={change} onClose={() => setSet(null)} />}
    </>
  );
}
function ChangeSet({ change, onClose }: { change: Records["changeset"]; onClose: () => void }) {
  const { send, can } = useWorkspace();
  return (
    <Dialog title={change.status === "applied" ? "Changes made" : "Check before anything changes"} onClose={onClose} wide>
      <p>{change.mode === "copy" ? "This copies the campaign and adds new ads, all paused." : "This changes only where existing ads link to."} Bids, budgets, keywords and existing text stay as they are.</p>
      <Table head={["Where", "What", "Before", "After"]} rows={change.changes.map((c, i) => ({ key: String(i), cells: [c.target, c.field, c.before ?? "Nothing", c.after] }))} empty="There is nothing to change." />
      {change.blocked.length > 0 && <><h3>Left out</h3><ul>{change.blocked.map((b) => <li key={b}>{b}</li>)}</ul></>}
      {change.status === "applied" ? <p className="note">Applied by {change.appliedBy}. This is simulated: no ad account was touched.</p> : can("publish") && <Button kind="main" disabled={!change.changes.length} onClick={() => void send({ type: "push.apply", id: change.id }, "Done. New ads are paused.")}>Make {change.changes.length} changes</Button>}
    </Dialog>
  );
}

const POSTS: Channel[] = ["instagram", "facebook", "tiktok", "x", "linkedin", "threads", "xhs"];
const key = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
export function Calendar() {
  const { state, link, can, send } = useWorkspace();
  const [week, setWeek] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [placing, setPlacing] = useState<string | null>(null);
  const today = new Date();
  const start = new Date(today.getTime() + (week * 7 - ((new Date(`${key(today)}T12:00:00Z`).getUTCDay() + 6) % 7)) * 86_400_000);
  const days = Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * 86_400_000));
  const slots = Object.values(state.post_slot).filter((s) => state.variant[s.id]);
  const waiting = Object.values(state.variant).filter((v) => POSTS.includes(v.channel) && v.status === "approved" && !state.post_slot[v.id]);
  const o = open ? state.variant[open] : undefined;
  const slot = open ? state.post_slot[open] : undefined;
  const label = { scheduled: "Scheduled", published: "Published", failed: "Failed", to_post_by_hand: "Post by hand" };
  return (
    <>
      <Head title="Calendar" sub={`Malaysia time, ${days[0]!.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kuala_Lumpur" })} to ${days[6]!.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "Asia/Kuala_Lumpur" })}`}><Button onClick={() => setWeek(week - 1)}>Earlier</Button><Button onClick={() => setWeek(0)} disabled={!week}>This week</Button><Button onClick={() => setWeek(week + 1)}>Later</Button></Head>
      <div className="week">{days.map((d) => <section key={key(d)} className={key(d) === key(today) ? "today" : ""}><h2>{d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", timeZone: "Asia/Kuala_Lumpur" })}</h2>{slots.filter((s) => key(new Date(s.at)) === key(d)).sort((a, b) => a.at.localeCompare(b.at)).map((s) => { const v = state.variant[s.id]!; return <button key={s.id} className={s.status} onClick={() => setOpen(s.id)}><small>{new Date(s.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kuala_Lumpur" })} {CHANNEL_NAME[v.channel]}</small><b>{state.unit[v.signalUnitId]?.name}</b><span>{label[s.status]}</span></button>; })}</section>)}</div>
      <Part title="Approved and not scheduled" sub="XHS notes are always posted by a person, because XHS bans accounts that post through tools.">
        <Table head={["Post", "Platform", ""]} rows={waiting.map((v) => { const stop = publishBlockers(state, v); return { key: v.id, cells: [<a key="a" href={link("pack", v.signalUnitId)}>{state.unit[v.signalUnitId]?.name}</a>, CHANNEL_NAME[v.channel], stop.length ? stop[0] : can("publish") && <Button key="s" onClick={() => setPlacing(v.id)}>Schedule</Button>] }; })} empty="Every approved post has a time." />
      </Part>
      {placing && <Dialog title="Choose a time" onClose={() => setPlacing(null)}><form onSubmit={async (e) => { e.preventDefault(); const at = String(new FormData(e.currentTarget).get("at")); if (await send({ type: "post.schedule", variantId: placing, at: `${at}:00+08:00` }, "Scheduled.") !== undefined) setPlacing(null); }}><Input label="Date and time, Malaysia" name="at" type="datetime-local" required defaultValue={`${key(new Date(today.getTime() + 86_400_000))}T12:00`} />{state.variant[placing]?.channel === "x" && <p className="note">X charges $0.015 for a post, or $0.20 when it has a link.</p>}<Button kind="main" type="submit">Schedule</Button></form></Dialog>}
      {o && slot && <Dialog title={`${CHANNEL_NAME[o.channel]}, ${when(slot.at)}`} onClose={() => setOpen(null)}>
        <Mock variant={o} /><p><StatusTag status={o.status} /></p>
        {slot.status === "to_post_by_hand" && <ol><li>Copy the note and save the images.</li><li>Post it from the brand's own XHS account.</li><li>Declare AI-made content and the brand partnership.</li><li>Come back and mark it as posted.</li></ol>}
        <div className="actions">{"caption" in o.content && <CopyButton text={[("title" in o.content && o.content.title) || "", o.content.caption].filter(Boolean).join("\n\n")} label="Copy the text" />}{can("publish") && slot.status !== "published" && <><Button kind="main" onClick={async () => { await send({ type: "post.mark", variantId: o.id, status: "published" }, "Marked as published."); setOpen(null); }}>{slot.status === "to_post_by_hand" ? "Mark as posted" : "Publish now (simulated)"}</Button><Button kind="quiet" onClick={async () => { await send({ type: "post.unschedule", variantId: o.id }); setOpen(null); }}>Take off the calendar</Button></>}</div>
      </Dialog>}
      {!slots.length && !waiting.length && <Empty title="No posts yet"><p>Approve a pack with social posts first.</p></Empty>}
    </>
  );
}
