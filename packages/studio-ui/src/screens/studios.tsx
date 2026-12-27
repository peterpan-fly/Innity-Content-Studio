import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Channel } from "@ics/schemas";
import { CHANNEL_NAME, PICTURE_CREDITS, channelsFor, drawing, imageOf, isBlocked, listLimits, mergeBlocks, pictureFor, stepOf, takesPicture, studioFor, type Block, type Records, type StudioName } from "@ics/prototype";
import { specs, textLength, type Spec } from "@ics/platform-specs";
import type { WorkspaceData } from "../api.ts";
import { EditText, useUndo, type Path, type TextSlot, type Typing } from "../edit.tsx";
import { LandingPage, type LandingProps } from "../landing.tsx";
import { Mock, hasPicture, paint, pictureText, type Ratio } from "../mocks.tsx";
import { WorkspaceScope, go, href, useStudio, useWorkspace } from "../store.tsx";
import { Button, Check, cx, Dialog, Empty, Head, Input, LOCALE, SaveField, Select, StatusTag, Tag, day } from "../ui.tsx";
import { BLOCK_NAME, Disclosure, Fields, Inspector, packOf, STUDIO_NAME } from "./review.tsx";

type V = Records["variant"];
const CHANNELS = Object.keys(CHANNEL_NAME) as Channel[];
export const channelsOf = (studio: StudioName) => CHANNELS.filter((c) => studioFor(c) === studio);
const WHAT: Record<StudioName, string> = {
  ads: "Every ad for every platform. Open one to edit it where it stands.",
  posts: "Posts, carousels, notes and video scripts. Open one to edit it where it stands.",
  pages: "One page for each signal, all built on the same original page.",
};

/** The way into a studio, and the studio itself once an output is chosen. */
export function StudioScreen({ studio, id }: { studio: StudioName; id?: string }) {
  const { data } = useStudio();
  if (!data || !id) return <Gallery studio={studio} />;
  if (studio === "pages" && id === "original") return <OriginalEditor />;
  return <VariantEditor key={id} studio={studio} id={id} />;
}

// ---- Gallery

const STATES = { "": "Any state", approve: "To approve", check: "Internal check", fix: "Needs a fix", number: "Needs a number", ready: "Approved", out: "Live or posted" };
function Gallery({ studio }: { studio: StudioName }) {
  const { boards, data, can } = useStudio();
  const [channel, setChannel] = useState("");
  const [state, setState] = useState("");
  const [campaign, setCampaign] = useState("");
  const [find, setFind] = useState("");
  const [shown, setShown] = useState(24);
  const [making, setMaking] = useState(false);
  if (!boards) return <p role="status">Loading…</p>;
  const channels = channelsOf(studio);
  // Versions of the same ad sit behind one card.
  const groups = boards.flatMap((d) => {
    const by = new Map<string, V[]>();
    for (const v of Object.values(d.state.variant).sort((a, b) => a.id.localeCompare(b.id))) {
      if (v.status === "archived" || !channels.includes(v.channel) || (channel && v.channel !== channel) || (campaign && v.campaignId !== campaign) || (state && stepOf(d.state, v) !== state)) continue;
      if (find && !(d.state.unit[v.signalUnitId]?.name ?? "").toLowerCase().includes(find.toLowerCase())) continue;
      const key = `${v.signalUnitId} ${v.channel}`;
      by.set(key, [...(by.get(key) ?? []), v]);
    }
    return [...by.values()].map((vs) => ({ d, vs }));
  });
  const base = data && studio === "pages" ? Object.values(data.state.base_page)[0] : undefined;
  return (
    <>
      <Head title={STUDIO_NAME[studio]} sub={data ? WHAT[studio] : `${WHAT[studio]} Choose a brand to make something new.`}>
        {base && <a className="btn" href={href(data!.summary.slug, "pages", "original")}>Edit the original page</a>}
        {data && can("edit") && <Button kind="main" onClick={() => setMaking(true)}>{{ ads: "New ad", posts: "New post", pages: "New page" }[studio]}</Button>}
      </Head>
      <div className="filters">
        {channels.length > 1 && <Select label="Platform" value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">All platforms</option>{channels.map((c) => <option key={c} value={c}>{CHANNEL_NAME[c]}</option>)}</Select>}
        {data && <Select label="Campaign" value={campaign} onChange={(e) => setCampaign(e.target.value)}><option value="">All campaigns</option>{Object.values(data.state.campaign).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>}
        <Select label="State" value={state} onChange={(e) => setState(e.target.value)}>{Object.entries(STATES).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select>
        <Input label="Find a signal" type="search" value={find} onChange={(e) => setFind(e.target.value)} />
      </div>
      {groups.length ? <div className="gallery">{groups.slice(0, shown).map(({ d, vs }) => <Thumb key={d.summary.id + vs[0]!.id} d={d} vs={vs} brand={!data} />)}</div>
        : <Empty title="Nothing matches"><p>{channel || state || campaign || find ? "Try fewer filters." : "Generate a campaign first, and its content appears here."}</p></Empty>}
      {groups.length > shown && <div className="actions"><Button onClick={() => setShown(shown + 24)}>Show more</Button><small>{shown} of {groups.length}</small></div>}
      {making && data && <WorkspaceScope data={data}><MakeOne studio={studio} onClose={() => setMaking(false)} /></WorkspaceScope>}
    </>
  );
}
function Thumb({ d, vs, brand }: { d: WorkspaceData; vs: V[]; brand: boolean }) {
  const v = vs[0]!;
  const name = d.state.unit[v.signalUnitId]?.name ?? "Removed signal";
  const to = href(d.summary.slug, studioFor(v.channel), v.id);
  return (
    <article>
      <a href={to} tabIndex={-1} aria-hidden="true"><div inert><WorkspaceScope data={d}><Mock variant={v} /></WorkspaceScope></div></a>
      <h2><a href={to}>{name}</a></h2>
      <p>{brand && `${d.summary.name}, `}{CHANNEL_NAME[v.channel]}{vs.length > 1 && `, ${vs.length} versions`}</p>
      <StatusTag status={v.status} blocked={isBlocked(v)} />
    </article>
  );
}
function MakeOne({ studio, onClose }: { studio: StudioName; onClose: () => void }) {
  const { state, send, link } = useWorkspace();
  const free = (unitId: string) => channelsFor(state.unit[unitId], channelsOf(studio)).filter((c) => !packOf(state.variant, unitId).some((v) => v.channel === c));
  const units = Object.values(state.campaign).filter((c) => c.plan.accepted).flatMap((c) => c.plan.units).filter((u) => state.unit[u]?.status === "active" && free(u).length);
  const [unit, setUnit] = useState(units[0] ?? "");
  const [channel, setChannel] = useState("");
  const open = unit ? free(unit) : [];
  const chosen = open.includes(channel as Channel) ? channel : (open[0] ?? "");
  return (
    <Dialog title={{ ads: "New ad", posts: "New post", pages: "New page" }[studio]} onClose={onClose}>
      {units.length ? <form onSubmit={async (e) => { e.preventDefault(); if (await send({ type: "output.request", unitId: unit, channel: chosen as Channel }, "Writing it now. It appears here in a moment.")) onClose(); }}>
        <Select label="For which signal?" value={unit} onChange={(e) => setUnit(e.target.value)}>{units.map((u) => <option key={u} value={u}>{state.unit[u]!.name}</option>)}</Select>
        <Select label="Platform" value={chosen} onChange={(e) => setChannel(e.target.value)} hint="Only platforms this signal doesn't have yet. To try another idea on the same platform, open the ad or post and copy it.">{open.map((c) => <option key={c} value={c}>{CHANNEL_NAME[c]}</option>)}</Select>
        <Button kind="main" type="submit">Write it</Button>
      </form> : <><p>Every signal in an accepted plan already has {studio === "pages" ? "its page" : "one for each platform"}. Add signals to a campaign to make more.</p><a className="btn main" href={link("campaigns")}>Open campaigns</a></>}
    </Dialog>
  );
}

// ---- Shared editor frame

const Tool = ({ label, onClick, disabled, children }: { label: string; onClick?: () => void; disabled?: boolean; children: ReactNode }) => <button type="button" className="tool" aria-label={label} title={label} disabled={disabled || !onClick} onClick={onClick}>{children}</button>;
/** Move and remove buttons for one entry in a list. */
function EntryTools({ name, i, n, min, onMove, onRemove, sideways }: { name: string; i: number; n: number; min: number; onMove: (to: number) => void; onRemove: () => void; sideways?: boolean }) {
  return <span className="entry" role="group" aria-label={name}><Tool label={`Move ${name} ${sideways ? "left" : "up"}`} disabled={i === 0} onClick={() => onMove(i - 1)}>{sideways ? "←" : "↑"}</Tool><Tool label={`Move ${name} ${sideways ? "right" : "down"}`} disabled={i === n - 1} onClick={() => onMove(i + 1)}>{sideways ? "→" : "↓"}</Tool><Tool label={`Remove ${name}`} disabled={n <= min} onClick={onRemove}>×</Tool></span>;
}
const Counter = ({ typing }: { typing: Typing | null }) => <span className={cx("counter", typing?.max !== undefined && typing.length > typing.max && "over")}>{typing ? <>{typing.label}: {typing.length}{typing.max !== undefined && ` of ${typing.max}`} characters</> : "Click any words to change them."}</span>;
const Toggles = <T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) => <div role="group" aria-label={label}>{options.map(([k, n]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{n}</button>)}</div>;

/** Turns the words of an ad or post into fields that save themselves. */
function useSlot(onType: (t: Typing | null) => void) {
  const { send, can } = useWorkspace();
  const off = !can("edit");
  return (v: V): TextSlot => (path, value, label, long) => {
    if (off) return value;
    const field = String(path[0] === "fields" ? path[1] : path[0]);
    const max = field === "design" ? 120 : (specs as Record<string, Spec | undefined>)[v.channel]?.fields[field]?.max;
    const extra = field === "caption" && v.content.type === "post" && v.content.hashtags.length ? textLength(v.content.hashtags.join(" ")) + 1 : 0;
    const save = async (text: string) => (field === "design" ? await send({ type: "variant.design", variantId: v.id, design: { text } }, "Saved. This version needs approval.") : await send({ type: "variant.edit", variantId: v.id, path, value: text }, "Saved. This version needs approval.")) !== undefined;
    return <EditText key={path.join(".")} value={value} label={label} long={long} max={max} extra={extra} onType={onType} onSave={save} />;
  };
}

function VariantEditor({ studio, id }: { studio: StudioName; id: string }) {
  const { state, link, can, send, brand } = useWorkspace();
  const v = state.variant[id];
  const [typing, setTyping] = useState<Typing | null>(null);
  const [ratio, setRatio] = useState<"" | Ratio>("");
  const [all, setAll] = useState(false);
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [compare, setCompare] = useState(false);
  const slot = useSlot(setTyping);
  if (!v || studioFor(v.channel) !== studio || !state.unit[v.signalUnitId]) return <Empty title="That output no longer exists"><p>It may have been removed.</p><a className="btn main" href={link(studio)}>Back to the {STUDIO_NAME[studio].toLowerCase()}</a></Empty>;
  const unit = state.unit[v.signalUnitId]!;
  const pack = packOf(state.variant, unit.id);
  const mine = pack.filter((x) => studioFor(x.channel) === studio);
  const versions = mine.filter((x) => x.channel === v.channel);
  const edit = can("edit") && v.status !== "archived";
  // One stop for each signal that has something in this studio.
  const stops = [...new Map(Object.values(state.variant).filter((x) => x.campaignId === v.campaignId && x.status !== "archived" && studioFor(x.channel) === studio).sort((a, b) => a.id.localeCompare(b.id)).map((x) => [x.signalUnitId, x] as const).reverse()).entries()].reverse();
  const at = stops.findIndex(([u]) => u === unit.id);
  const to = (i: number) => { const u = stops[i]![0]; const same = packOf(state.variant, u).filter((x) => studioFor(x.channel) === studio); return link(studio, (same.find((x) => x.channel === v.channel) ?? same[0]!).id); };
  const image = hasPicture(v) && !(v.content.type === "post" && v.content.format === "carousel");
  const list = (path: string[], op: "add" | "remove" | "move", index: number, toIndex?: number) => void send({ type: "variant.list", variantId: v.id, path, op, index, to: toIndex }, "Saved. This version needs approval.");
  const slides = v.content.type === "post" ? v.content.slides : undefined;
  return (
    <>
      <nav className="crumbs" aria-label="Where you are"><a href={link(studio)}>{STUDIO_NAME[studio]}</a><a href={link("campaigns", v.campaignId)}>{state.campaign[v.campaignId]?.name}</a><span>{at + 1} of {stops.length}</span>{at > 0 && <a href={to(at - 1)}>Previous signal</a>}{at < stops.length - 1 && <a href={to(at + 1)}>Next signal</a>}</nav>
      <Head title={unit.name} sub={<>{LOCALE[v.locale] ?? v.locale}. Everyone is asked to: {state.campaign[v.campaignId]?.offer}.</>}>
        {(["pages", "ads", "posts"] as const).filter((s) => s !== studio).map((s) => { const first = pack.find((x) => studioFor(x.channel) === s); return first && <a key={s} className="btn" href={link(s, first.id)}>{{ pages: "Its page", ads: "Its ads", posts: "Its posts" }[s]}</a>; })}
        <a className="btn" href={link("pack", unit.id)}>Whole pack</a>
      </Head>
      <div className="studio wide">
        <div>
          {studio !== "pages" && <nav className="tabs" aria-label="Platforms and versions">{mine.map((x) => { const same = mine.filter((y) => y.channel === x.channel); return <a key={x.id} href={link(studio, x.id)} aria-current={x.id === v.id ? "page" : undefined}>{CHANNEL_NAME[x.channel]}{same.length > 1 && ` ${same.indexOf(x) + 1}`}<i className={cx("dot", x.status === "needs_review" ? (isBlocked(x) ? "bad" : "wait") : x.status === "rejected" ? "bad" : x.status === "live" ? "live" : "good")} /></a>; })}</nav>}
          <div className="stage">
            <div className="toggles">
              {edit && <History v={v} />}
              {studio === "pages" && <><Toggles label="Device" value={device} options={[["desktop", "Desktop"], ["phone", "Phone"]]} onChange={setDevice} /><Toggles label="View" value={compare ? "both" : "one"} options={[["one", "Edit"], ["both", "Compare with the original"]]} onChange={(x) => setCompare(x === "both")} /></>}
              {image && <Toggles label="Picture size" value={ratio} options={[["", "Usual size"], ["square", "1:1"], ["portrait", "4:5"], ["story", "9:16"], ["wide", "1.91:1"]]} onChange={setRatio} />}
              {versions.length > 1 && <Toggles label="Versions" value={all ? "all" : "one"} options={[["one", "One"], ["all", `All ${versions.length} side by side`]]} onChange={(x) => setAll(x === "all")} />}
              {edit && <Counter typing={typing} />}
            </div>
            {v.content.type === "page" ? <PageCanvas v={v} device={device} compare={compare} onType={setTyping} />
              : v.content.type === "video_script" ? <Storyboard v={v} text={slot(v)} onList={list} />
              : <div className={all ? "lineup" : "solo"}>{(all ? versions : [v]).map((x) => <figure key={x.id} className={cx(all && x.id === v.id && "on")}>
                {all && <figcaption><a href={link(studio, x.id)}>Version {versions.indexOf(x) + 1}</a> <StatusTag status={x.status} blocked={isBlocked(x)} /></figcaption>}
                <Mock variant={x} text={edit ? slot(x) : undefined} ratio={ratio || undefined} slideTools={edit && x.id === v.id ? (i, n) => <EntryTools sideways name={`slide ${i + 1}`} i={i} n={n} min={listLimits(x.channel, ["slides"]).min} onMove={(t) => list(["slides"], "move", i, t)} onRemove={() => list(["slides"], "remove", i)} /> : undefined} />
              </figure>)}</div>}
            {edit && slides && <Button disabled={slides.length >= listLimits(v.channel, ["slides"]).max} onClick={() => list(["slides"], "add", slides.length - 1)}>Add a slide before the last one</Button>}
          </div>
          {v.content.type === "ad" && Object.entries(v.content.fields).filter((f): f is [string, string[]] => Array.isArray(f[1])).map(([k, values]) => <AssetList key={k} v={v} name={k} values={values} edit={edit} onList={list} />)}
        </div>
        <Inspector v={v}>
          {edit && takesPicture(state, v) && <MakePicture v={v} />}
          {edit && studio === "pages" && <SectionList v={v} />}
          {edit && hasPicture(v) && <Design v={v} />}
          {v.content.type === "post" && <SaveField label="Hashtags" value={v.content.hashtags.join(" ")} disabled={!edit} hint="Separate them with spaces." onSave={(t) => void send({ type: "variant.edit", variantId: v.id, path: ["hashtags"], value: t.split(/\s+/).filter(Boolean).map((x) => (x.startsWith("#") ? x : `#${x}`)) }, "Saved. This version needs approval.")} />}
          <Disclosure v={v} />
          <details><summary>Edit as a form</summary><Fields v={v} bare /></details>
          {edit && <div className="actions">{studio !== "pages" && <Button onClick={async () => { const r = await send<{ variantId: string }>({ type: "variant.duplicate", variantId: v.id }, "Copied. Change the copy to test another idea."); if (r) go(link(studio, r.variantId)); }}>Copy as a new version</Button>}<Remove v={v} back={link(studio, versions.find((x) => x.id !== v.id)?.id)} /></div>}
          <small>Colours come from {brand.name}'s brand brain, so every choice stays on brand.</small>
        </Inspector>
      </div>
    </>
  );
}
function History({ v }: { v: V }) {
  const { undo, redo } = useUndo(v);
  return <div role="group" aria-label="Undo and redo"><button type="button" disabled={!undo} onClick={undo}>Undo</button><button type="button" disabled={!redo} onClick={redo}>Redo</button></div>;
}
function Remove({ v, back }: { v: V; back: string }) {
  const { send } = useWorkspace();
  const [sure, setSure] = useState(false);
  return sure ? <Button kind="danger" onClick={async () => { if ((await send({ type: "variant.archive", variantId: v.id, archived: true }, "Removed from the pack.")) !== undefined) go(back); }}>Yes, remove it</Button> : <Button kind="quiet" onClick={() => setSure(true)}>Remove</Button>;
}

/** Asks for a picture, or for another one. The old one stays in the version history. */
function MakePicture({ v }: { v: V }) {
  const { state, send, ws, pictureUrl } = useWorkspace();
  const image = imageOf(state, v);
  const last = pictureFor(state, v.id);
  const busy = Boolean(last && drawing(last, new Date()));
  const saved = "Saved. This version needs approval.";
  return (
    <fieldset className="design"><legend>Picture</legend>
      {ws.pictures === "off" ? <p className="note">No picture service is set up, so this shows a drawing in the brand's colours. An Innity platform admin can add one under Manage, Settings.</p>
        : <p>{busy ? <span role="status">Making the picture. You can leave this page.</span> : image ? (ws.pictures === "demo" ? "A sample drawing stands in for the picture AI would make." : "Made by AI. Check that it suits the brand and shows nothing untrue about the product.") : "This shows a drawing in the brand's colours until a picture is made."}</p>}
      {!busy && last?.status === "failed" && <p className="issues"><span className="block">{last.error}</span></p>}
      {ws.pictures !== "off" && <div className="actions"><Button busy={busy} onClick={() => void send({ type: "picture.make", variantIds: [v.id] }, `Making it now. It uses ${PICTURE_CREDITS} credits.`)}>{image ? "Make another picture" : "Make a picture"}</Button>
        {image && !busy && <Button kind="quiet" onClick={() => void send({ type: "picture.remove", variantId: v.id }, saved)}>Remove it</Button>}
        {image && pictureUrl && ws.pictures === "real" && <a className="btn" href={pictureUrl(image.id)} download={`${v.channel}-${image.id}`}>Download</a>}</div>}
      {image && <SaveField label="Description for people who can't see it" value={image.alt} onSave={(alt) => void send({ type: "picture.describe", variantId: v.id, alt }, saved)} />}
    </fieldset>
  );
}

// ---- Ads and posts

function Design({ v }: { v: V }) {
  const { state, brand, send } = useWorkspace();
  const d = { background: "main", layout: "top", picture: true, image: undefined, ...("design" in v.content ? v.content.design : {}) } as const;
  const set = (design: Extract<Parameters<typeof send>[0], { type: "variant.design" }>["design"]) => void send({ type: "variant.design", variantId: v.id, design }, "Saved. This version needs approval.");
  const carousel = v.content.type === "post" && v.content.format === "carousel";
  return (
    <fieldset className="design"><legend>Words and colours</legend>
      {!carousel && <SaveField label="Words on the picture" value={pictureText(state, v)} onSave={(text) => set({ text })} />}
      <div className="swatches" role="group" aria-label={carousel ? "Colour of the first slide" : "Background colour"}>{(["main", "deep", "tint", "accent"] as const).map((k) => <button key={k} type="button" aria-pressed={d.background === k} aria-label={`${{ main: "Main", deep: "Deep", tint: "Tint", accent: "Accent" }[k]} brand colour`} style={paint(brand.theme, k)} onClick={() => set({ background: k })}>Aa</button>)}</div>
      <div className="toggles"><Toggles label="Where the words sit" value={d.layout} options={[["top", "Top"], ["middle", "Middle"], ["bottom", "Bottom"]]} onChange={(layout) => set({ layout })} /></div>
      <Check label={d.image ? "Show the picture" : "Show the product"} checked={d.picture} onChange={() => set({ picture: !d.picture })} />
    </fieldset>
  );
}
/** Google mixes headlines and descriptions itself, so each one is edited on its own. */
function AssetList({ v, name, values, edit, onList }: { v: V; name: string; values: string[]; edit: boolean; onList: (path: string[], op: "add" | "remove" | "move", index: number, to?: number) => void }) {
  const { send } = useWorkspace();
  const rule = (specs as Record<string, Spec | undefined>)[v.channel]?.fields[name];
  const { min, max } = listLimits(v.channel, ["fields", name]);
  const label = rule?.label ?? name;
  const single = label.replace(/s$/, "");
  return (
    <section className="assets" aria-label={label}><header><h2>{label}</h2><small>{values.length} of {max}. The platform mixes them, so each should make sense alone.</small></header>
      <ol>{values.map((x, i) => <li key={i}><SaveField label={`${single} ${i + 1}`} value={x} disabled={!edit} hint={<span className={rule && textLength(x) > rule.max ? "over" : ""}>{textLength(x)}{rule && ` of ${rule.max}`} characters</span>} onSave={(value) => void send({ type: "variant.edit", variantId: v.id, path: ["fields", name, i], value }, "Saved. This version needs approval.")} />{edit && <EntryTools name={`${single.toLowerCase()} ${i + 1}`} i={i} n={values.length} min={min} onMove={(t) => onList(["fields", name], "move", i, t)} onRemove={() => onList(["fields", name], "remove", i)} />}</li>)}</ol>
      {edit && <Button disabled={values.length >= max} onClick={() => onList(["fields", name], "add", values.length)}>Add a {single.toLowerCase()}</Button>}
    </section>
  );
}
function Storyboard({ v, text, onList }: { v: V; text: TextSlot; onList: (path: string[], op: "add" | "remove" | "move", index: number, to?: number) => void }) {
  const { brand, send, can } = useWorkspace();
  if (v.content.type !== "video_script") return null;
  const { scenes, caption, hook } = v.content;
  const edit = can("edit");
  const total = scenes.reduce((n, s) => n + s.seconds, 0);
  return (
    <div className="storyboard">
      <p><b>Hook</b> {text(["hook"], hook, "Hook")}</p>
      <div className="timeline" role="img" aria-label={`${scenes.length} scenes, ${total} seconds`}>{scenes.map((s, i) => <i key={i} style={{ flexGrow: s.seconds, ...paint(brand.theme, i % 2 ? "deep" : "main") }}>{s.seconds}s</i>)}</div>
      <ol>{scenes.map((s, i) => <li key={i}>
        <div className="shot" style={paint(brand.theme, i % 2 ? "deep" : "main")}><b>{text(["scenes", i, "onScreen"], s.onScreen, `Words on screen, scene ${i + 1}`)}</b></div>
        <div><div className="row"><h2>Scene {i + 1}</h2>{edit && <EntryTools name={`scene ${i + 1}`} i={i} n={scenes.length} min={1} onMove={(t) => onList(["scenes"], "move", i, t)} onRemove={() => onList(["scenes"], "remove", i)} />}</div>
          <p><b>Shot</b> {text(["scenes", i, "shot"], s.shot, `Shot, scene ${i + 1}`, true)}</p><p><b>Spoken</b> {text(["scenes", i, "spoken"], s.spoken, `Spoken, scene ${i + 1}`, true)}</p>
          <label className="secs">Seconds <input key={s.seconds} type="number" min={1} max={60} defaultValue={s.seconds} disabled={!edit} onBlur={(e) => { const n = Number(e.target.value); if (n && n !== s.seconds) void send({ type: "variant.edit", variantId: v.id, path: ["scenes", i, "seconds"], value: n }, "Saved. This version needs approval."); }} /></label></div>
      </li>)}</ol>
      {edit && <Button disabled={scenes.length >= 12} onClick={() => onList(["scenes"], "add", scenes.length)}>Add a scene</Button>}
      <p><b>Caption</b> {text(["caption"], caption, "Caption", true)}</p>
    </div>
  );
}

// ---- Landing pages

/** Keeps the section someone clicked or tabbed into, so its tools can show on the page itself. */
function useSection() {
  const [selected, setSelected] = useState<string | null>(null);
  const pick = (e: { target: EventTarget }) => {
    const id = (e.target as HTMLElement).closest?.("section[id^=lp-]")?.id.slice(3);
    if (id && id !== selected) setSelected(id);
  };
  return { selected, setSelected, on: { onClick: pick, onFocus: pick } };
}
const PICK = "ics-pick-section";
/** The section list sits in the side panel, away from the page, so it asks the page to select one. */
const askFor = (id: string) => dispatchEvent(new CustomEvent(PICK, { detail: id }));
function Canvas({ device, children, setSelected, on }: { device: string; children: ReactNode; setSelected: (id: string) => void; on: ReturnType<typeof useSection>["on"] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pick = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      setSelected(id);
      const section = ref.current?.querySelector<HTMLElement>(`[id="lp-${id}"]`);
      if (section) ref.current!.scrollTo({ top: section.offsetTop - ref.current!.offsetTop - 10 });
    };
    addEventListener(PICK, pick);
    return () => removeEventListener(PICK, pick);
  }, [setSelected]);
  return <div className={cx("device", device)}><div ref={ref} className="frame editing" role="group" aria-label="Page editor" {...on}>{children}</div></div>;
}

function PageCanvas({ v, device, compare, onType }: { v: V; device: string; compare: boolean; onType: (t: Typing | null) => void }) {
  const { state, brand, send, can, link, pictureUrl } = useWorkspace();
  const { selected, setSelected, on } = useSection();
  if (v.content.type !== "page") return null;
  const page = v.content;
  const base = state.base_page[page.basePageId]!;
  const blocks = mergeBlocks(base, page.blocks);
  const saved = "Saved. This version needs approval.";
  const look = { brandName: brand.name, theme: brand.theme, headingFont: brand.headingFont, pictureUrl };
  if (compare) return <div className={cx("device both", device)}>{[mergeBlocks(base, {}), blocks].map((b, i) => <div key={i} className="frame" tabIndex={0} role="group" aria-label={i ? "This page" : "The original page"}><LandingPage {...look} blocks={b} answer={i === 1 && page.purpose === "answer"} updated={day(v.updatedAt)} changed={i ? new Set(Object.keys(page.blocks)) : undefined} /></div>)}</div>;
  const list = (block: Block, op: "add" | "remove" | "move", index: number, to?: number) => void send({ type: "variant.list", variantId: v.id, path: ["blocks", block.id, "items"], op, index, to }, saved);
  const edit: LandingProps["edit"] = can("edit") ? {
    selected,
    forBlock: (block) => (path, value, label, long) => block.locked ? value : <EditText key={path.join(".")} value={value} label={`${label}, ${BLOCK_NAME[block.type]!.toLowerCase()}`} long={long} onType={onType} onSave={async (text) => (await send({ type: "variant.edit", variantId: v.id, path: ["blocks", block.id, ...path] as Path, value: text }, saved)) !== undefined} />,
    itemTools: (block, i, n) => selected === block.id && !block.locked && <EntryTools name={`point ${i + 1}`} i={i} n={n} min={1} onMove={(t) => list(block, "move", i, t)} onRemove={() => list(block, "remove", i)} />,
    sectionTools: (block) => <div className="section-tools"><b>{BLOCK_NAME[block.type]}</b>{block.locked ? <span>Locked on the original page</span> : <>{block.data.items && <button type="button" onClick={() => list(block, "add", block.data.items!.length)}>Add a point</button>}{page.blocks[block.id] ? <button type="button" onClick={() => void send({ type: "variant.reset_block", variantId: v.id, blockId: block.id }, "This section matches the original again.")}>Back to the original</button> : <span>Same as the original</span>}</>}<a href={link("pages", "original")}>Change the layout</a></div>,
  } : undefined;
  return <><Canvas device={device} setSelected={setSelected} on={on}><LandingPage {...look} blocks={blocks} answer={page.purpose === "answer"} updated={day(v.updatedAt)} edit={edit} /></Canvas><small className="address">/{page.slug}, {page.indexing === "index" ? "search engines may list it" : "hidden from search"}</small></>;
}
function SectionList({ v }: { v: V }) {
  const { state } = useWorkspace();
  if (v.content.type !== "page") return null;
  const page = v.content;
  return <section aria-label="Sections"><h3>Sections</h3><ul className="sections">{state.base_page[page.basePageId]!.blocks.map((b) => <li key={b.id}><button type="button" onClick={() => askFor(b.id)}>{BLOCK_NAME[b.type]}{b.locked ? <Tag>Locked</Tag> : page.blocks[b.id] && <Tag tone="wait">Changed</Tag>}</button></li>)}</ul></section>;
}

const ADDABLE = ["benefits", "proof", "steps", "comparison", "faq", "cta"] as const;
function OriginalEditor() {
  const { state, brand, send, can, link } = useWorkspace();
  const base = Object.values(state.base_page)[0]!;
  const { selected, setSelected, on } = useSection();
  const [device, setDevice] = useState<"desktop" | "phone">("desktop");
  const [typing, setTyping] = useState<Typing | null>(null);
  const edit = can("edit");
  const pages = Object.values(state.variant).filter((v) => v.content.type === "page" && v.status !== "archived");
  const cleared = pages.filter((v) => v.status === "approved" || v.status === "live").length;
  const saved = "Saved on the original page.";
  const items = (block: Block, change: (list: { title: string; text: string }[]) => void) => {
    const next = structuredClone(block.data.items ?? []);
    change(next);
    return send({ type: "base.items", basePageId: base.id, blockId: block.id, items: next }, saved);
  };
  const add = async (block: (typeof ADDABLE)[number]) => { const r = await send<{ blockId: string }>({ type: "base.add_block", basePageId: base.id, block, after: selected ?? base.blocks.filter((b) => b.type !== "legal").at(-1)?.id }, "Section added to every page."); if (r) setSelected(r.blockId); };
  return (
    <>
      <nav className="crumbs" aria-label="Where you are"><a href={link("pages")}>{STUDIO_NAME.pages}</a></nav>
      <Head title={base.name} sub={`The original page. A change here reaches all ${pages.length} pages built on it.${cleared ? ` ${cleared} of them are approved now, and any whose words or order change go back to review. Live pages keep showing what was approved.` : ""}`} />
      <div className="studio wide">
        <div><div className="stage">
          <div className="toggles"><Toggles label="Device" value={device} options={[["desktop", "Desktop"], ["phone", "Phone"]]} onChange={setDevice} />{edit && <Counter typing={typing} />}</div>
          <Canvas device={device} setSelected={setSelected} on={on}><LandingPage brandName={brand.name} theme={brand.theme} headingFont={brand.headingFont} blocks={base.blocks} edit={edit ? {
            selected,
            forBlock: (block) => (path, value, label, long) => <EditText key={path.join(".")} value={value} label={`${label}, ${BLOCK_NAME[block.type]!.toLowerCase()}`} long={long} onType={setTyping} onSave={async (text) => (path[0] === "items" ? await items(block, (l) => { l[path[1] as number]![path[2] as "title"] = text; }) : await send({ type: "base.edit", basePageId: base.id, blockId: block.id, data: { [String(path[0])]: text } }, saved)) !== undefined} />,
            itemTools: (block, i, n) => selected === block.id && <EntryTools name={`point ${i + 1}`} i={i} n={n} min={1} onMove={(t) => void items(block, (l) => l.splice(t, 0, ...l.splice(i, 1)))} onRemove={() => void items(block, (l) => l.splice(i, 1))} />,
            sectionTools: (block, i) => <div className="section-tools"><b>{BLOCK_NAME[block.type]}</b>
              <button type="button" disabled={i === 0} onClick={() => void send({ type: "base.move", basePageId: base.id, blockId: block.id, by: -1 })}>Move up</button><button type="button" disabled={i === base.blocks.length - 1} onClick={() => void send({ type: "base.move", basePageId: base.id, blockId: block.id, by: 1 })}>Move down</button>
              {block.data.items && block.data.items.length < 12 && <button type="button" onClick={() => void items(block, (l) => l.push({ title: "New point", text: "Say what it means for the reader." }))}>Add a point</button>}
              <button type="button" onClick={() => void send({ type: "base.lock", basePageId: base.id, blockId: block.id, locked: !block.locked })}>{block.locked ? "Unlock" : "Lock"}</button>
              {block.type !== "hero" && block.type !== "legal" && !block.locked && <button type="button" onClick={() => { setSelected(null); void send({ type: "base.remove_block", basePageId: base.id, blockId: block.id }, "Section removed from every page."); }}>Remove</button>}</div>,
          } : undefined} /></Canvas>
        </div></div>
        <aside className="inspector" aria-label="Sections"><header><h2>Sections</h2></header>
          <ul className="sections">{base.blocks.map((b) => <li key={b.id}><button type="button" aria-pressed={selected === b.id} onClick={() => askFor(b.id)}>{BLOCK_NAME[b.type]}{b.locked && <Tag>Locked</Tag>}</button></li>)}</ul>
          {edit && <><h3>Add a section</h3><small>It goes below the selected section.</small><div className="actions">{ADDABLE.map((b) => <Button key={b} onClick={() => void add(b)}>{BLOCK_NAME[b]}</Button>)}</div></>}
          <p className="note">A locked section stays the same on every page. Lock legal text and anything a regulator has agreed.</p>
        </aside>
      </div>
    </>
  );
}
