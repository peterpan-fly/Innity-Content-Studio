import { useState } from "react";
import {
  CHANNEL_IDS, EMPTY_ITEM, SALES_CHANNELS, activeListings, completeness, feedPath, feedText, fullName, listingId, listingStage, money, readMoney, readyListings, shopOf, isRegulated, issuesOf, policyOf, syncingNow,
  type Item, type ItemFields, type Listing, type ListingStage, type SalesChannel, type State,
} from "@ics/prototype";
import { formatExample } from "@ics/schemas";
import type { WorkspaceData } from "../api.ts";
import { ProductArt } from "../art.tsx";
import { WorkspaceScope, go, href, useStudio, useWorkspace } from "../store.tsx";
import { KindSelect, Area, Button, Check, CopyButton, Dialog, Empty, Head, Input, Part, SaveField, Select, Table, Tag, ago, cx } from "../ui.tsx";

const STAGE: Record<ListingStage, [name: string, tone: string]> = {
  none: ["Not prepared", "idle"], fix: ["Needs a fix", "bad"], review: ["To approve", "wait"], rejected: ["Rejected", "bad"], number: ["Needs a KKLIU number", "wait"],
  ready: ["Ready to send", "good"], sent: ["Sent", "live"], changed: ["Changed, to approve", "wait"], failed: ["Didn't send", "bad"],
};
const GROUPS = [...new Set(CHANNEL_IDS.map((c) => SALES_CHANNELS[c].group))];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const StageTag = ({ stage }: { stage: ListingStage }) => <Tag tone={STAGE[stage][1]}>{STAGE[stage][0]}</Tag>;
const usedChannels = (state: State) => CHANNEL_IDS.filter((c) => shopOf(state, c).status === "on" || Object.values(state.listing).some((l) => l.channel === c));
export const listingsToApprove = (state: State) => Object.values(state.listing).filter((l) => state.item[l.itemId]?.status === "active" && ["review", "changed"].includes(listingStage(state, l)));

function Picture({ item }: { item: Pick<Item, "images" | "name"> }) {
  const { brand } = useWorkspace();
  const [broken, setBroken] = useState("");
  const src = item.images[0];
  // Sample products have made-up picture addresses, so a drawing stands in.
  return <span className="pic">{src && src !== broken && !new URL(src).hostname.endsWith(".example") ? <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(src)} /> : <ProductArt theme={brand.theme} label={item.name} />}</span>;
}
function save(file: { name: string; text: string; mime: string }) {
  const url = URL.createObjectURL(new Blob([file.text], { type: file.mime }));
  Object.assign(document.createElement("a"), { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
const Price = ({ item: i }: { item: Pick<Item, "price" | "salePrice"> }) => (i.price === null ? <span className="dim">No price</span> : i.salePrice !== null ? <><b>{money(i.salePrice)}</b> <s>{money(i.price)}</s></> : <b>{money(i.price)}</b>);

/** The product studio: the catalogue, or one product once it is chosen. */
export function ProductStudio({ id }: { id?: string }) {
  const { data } = useStudio();
  const [item, channel] = (id ?? "").split("~");
  return data && item ? <ProductEditor key={item} id={item} start={channel as SalesChannel | undefined} /> : <Catalogue />;
}

// ---- Catalogue

const WORK = { "": "Any state", none: "Not prepared", fix: "Needs a fix", approve: "To approve", number: "Needs a KKLIU number", ready: "Ready to send", sent: "Sent", failed: "Didn't send", archived: "Archived products" };
function Catalogue() {
  const { boards, data, can } = useStudio();
  const [find, setFind] = useState("");
  const [channel, setChannel] = useState("");
  const [state, setState] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [open, setOpen] = useState<"import" | "new" | "prepare" | "campaign" | null>(null);
  if (!boards) return <p role="status">Loading…</p>;
  const matches = (d: WorkspaceData) => Object.values(d.state.item).filter((i) => {
    if ((i.status === "archived") !== (state === "archived")) return false;
    if (find && !`${fullName(i)} ${i.sku} ${i.category} ${i.gtin}`.toLowerCase().includes(find.toLowerCase())) return false;
    const on = channel ? [channel as SalesChannel] : usedChannels(d.state);
    const stages = on.map((c) => listingStage(d.state, d.state.listing[listingId(i.id, c)]));
    return !state || state === "archived" || stages.some((s) => (state === "approve" ? s === "review" || s === "changed" : s === state));
  }).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const lists = boards.map((d) => ({ d, items: matches(d) }));
  const shown = lists.flatMap((l) => l.items.map((i) => i.id));
  const chosen = data ? picked.filter((p) => shown.includes(p)) : [];
  const done = () => { setOpen(null); setPicked([]); };
  const total = boards.reduce((n, d) => n + Object.keys(d.state.item).length, 0);
  return (
    <>
      <Head title="Product studio" sub={`Every product once, with its own listing for each shop, marketplace and catalogue.${data ? "" : " Choose a brand to add or change products."}`}>
        {data && can("edit") && <><Button onClick={() => setOpen("import")}>Import products</Button><Button kind="main" onClick={() => setOpen("new")}>New product</Button></>}
      </Head>
      {total > 0 && <div className="filters">
        <Input label="Find a product" type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Name, code or barcode" />
        <Select label="Channel" value={channel} onChange={(e) => setChannel(e.target.value)}><option value="">All channels</option>{CHANNEL_IDS.map((c) => <option key={c} value={c}>{SALES_CHANNELS[c].name}</option>)}</Select>
        <Select label="State" value={state} onChange={(e) => setState(e.target.value)}>{Object.entries(WORK).filter(([k]) => k !== "number" || boards.some((d) => d.state.brand.brand?.adApproval.required)).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</Select>
      </div>}
      {data && can("edit") && shown.length > 0 && <div className="bulk"><Check label={chosen.length ? `${plural(chosen.length, "product")} chosen` : "Choose all"} checked={chosen.length === shown.length} onChange={(e) => setPicked(e.target.checked ? shown : [])} />
        {chosen.length > 0 && <WorkspaceScope data={data}><Bulk ids={chosen} archived={state === "archived"} onOpen={setOpen} onDone={done} /></WorkspaceScope>}</div>}
      {!total ? <Empty title="No products yet"><p>Import the file your shop or marketplace exports, bring products in from Shopify or WooCommerce, or add the first one by hand.</p>{data && can("edit") && <div className="actions"><Button kind="main" onClick={() => setOpen("import")}>Import products</Button><a className="btn" href={href(data.summary.slug, "channels")}>Connect a shop</a></div>}</Empty>
        : !shown.length ? <Empty title="Nothing matches"><p>Try fewer filters.</p></Empty>
          : lists.filter((l) => l.items.length).map(({ d, items }) => <WorkspaceScope key={d.summary.id} data={d}>{!data && <h2 className="brandname">{d.summary.name}</h2>}<Products items={items} only={channel as SalesChannel | ""} picked={data && can("edit") ? picked : undefined} onPick={setPicked} /></WorkspaceScope>)}
      {data && open === "import" && <ImportDialog onClose={done} />}
      {data && open === "new" && <Dialog wide title="New product" onClose={done}><ItemForm item={EMPTY_ITEM} onSaved={(id) => { done(); go(href(data.summary.slug, "products", id)); }} /></Dialog>}
      {data && open === "prepare" && <PrepareDialog ids={chosen} onClose={done} />}
      {data && open === "campaign" && <CampaignDialog ids={chosen} onClose={done} />}
    </>
  );
}
function Products({ items, only, picked, onPick }: { items: Item[]; only: SalesChannel | ""; picked?: string[]; onPick: (ids: string[]) => void }) {
  const { state, link } = useWorkspace();
  const channels = only ? [only] : usedChannels(state);
  return (
    <div className="products"><Table head={["Product", "Price", "Stock", "Details", ...channels.map((c) => SALES_CHANNELS[c].name)]} rows={items.map((i) => {
      const full = completeness(i);
      return { key: i.id, cells: [
        <div className="prod" key="p">{picked && <input type="checkbox" aria-label={`Choose ${fullName(i)}`} checked={picked.includes(i.id)} onChange={(e) => onPick(e.target.checked ? [...picked, i.id] : picked.filter((p) => p !== i.id))} />}<Picture item={i} /><div><a href={link("products", i.id)}><b>{fullName(i)}</b></a><small>{i.sku}{i.size && `, ${i.size}`}</small></div></div>,
        <Price key="m" item={i} />,
        i.stock === null ? <span className="dim">Not tracked</span> : i.stock === 0 ? <Tag tone="bad">Sold out</Tag> : i.stock.toLocaleString("en-MY"),
        <span key="d" title={full.missing.length ? `Missing: ${full.missing.join(", ")}` : undefined}>{full.percent}% filled in</span>,
        ...channels.map((c) => <a className="plain" key={c} href={link("products", `${i.id}~${c}`)}><StageTag stage={listingStage(state, state.listing[listingId(i.id, c)])} /></a>),
      ] };
    })} /></div>
  );
}
function Bulk({ ids, archived, onOpen, onDone }: { ids: string[]; archived: boolean; onOpen: (d: "prepare" | "campaign") => void; onDone: () => void }) {
  const { send } = useWorkspace();
  const archive = async () => { if ((await send({ type: "product.archive", ids, archived: !archived }, archived ? "Restored." : "Archived. Feeds now show these as out of stock.")) !== undefined) onDone(); };
  return <div className="actions">{!archived && <><Button kind="main" onClick={() => onOpen("prepare")}>Prepare listings</Button><Button onClick={() => onOpen("campaign")}>Make ads, posts and pages</Button></>}<Button onClick={() => void archive()}>{archived ? "Restore" : "Archive"}</Button></div>;
}
function PrepareDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { state, send } = useWorkspace();
  const [on, setOn] = useState<SalesChannel[]>(() => usedChannels(state));
  return (
    <Dialog title={`Prepare listings for ${plural(ids.length, "product")}`} onClose={onClose}>
      <p>Each listing starts from the product's own details, cut to fit the channel. A listing that already exists stays as it is.</p>
      {GROUPS.map((g) => <fieldset key={g}><legend>{g}</legend>{CHANNEL_IDS.filter((c) => SALES_CHANNELS[c].group === g).map((c) => <Check key={c} label={SALES_CHANNELS[c].name} checked={on.includes(c)} onChange={(e) => setOn(e.target.checked ? [...on, c] : on.filter((x) => x !== c))} />)}</fieldset>)}
      <Button kind="main" disabled={!on.length} onClick={async () => { if (await send({ type: "listing.make", ids, channels: on }, "The listings are ready to check.")) onClose(); }}>Prepare {plural(ids.length * on.length, "listing")}</Button>
    </Dialog>
  );
}
function CampaignDialog({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { send, link } = useWorkspace();
  const [name, setName] = useState("");
  const [goal, setGoal] = useState("Sell more of these products");
  const [offer, setOffer] = useState("");
  return (
    <Dialog title="Make ads, posts and pages" onClose={onClose}>
      <p>Starts a campaign with one signal for each of the {plural(ids.length, "product")}. You choose the platforms next, and the other three studios make the content.</p>
      <form onSubmit={async (e) => { e.preventDefault(); const r = await send<{ campaignId: string }>({ type: "product.campaign", ids, name, goal, offer }, "The campaign is ready to plan."); if (r) { onClose(); go(link("campaigns", r.campaignId)); } }}>
        <Input label="Campaign name" value={name} required maxLength={80} onChange={(e) => setName(e.target.value)} />
        <Input label="Goal" value={goal} required maxLength={200} onChange={(e) => setGoal(e.target.value)} />
        <Input label="Offer or button words (optional)" value={offer} maxLength={80} onChange={(e) => setOffer(e.target.value)} />
        <Button kind="main" type="submit">Start the campaign</Button>
      </form>
    </Dialog>
  );
}
function ImportDialog({ onClose }: { onClose: () => void }) {
  const { send } = useWorkspace();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ added: number; updated: number; problems: string[] } | null>(null);
  return (
    <Dialog title="Import products" onClose={onClose}>
      {done ? <><p><b>{done.added} added, {done.updated} updated.</b> Words already written here were kept.</p>{done.problems.length > 0 && <><p>{plural(done.problems.length, "row")} left out:</p><ul className="scrollbox">{done.problems.map((p, i) => <li key={i}>{p}</li>)}</ul></>}<Button kind="main" onClick={onClose}>Done</Button></> : (
        <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const r = await send<NonNullable<typeof done>>({ type: "product.import", text }); setBusy(false); if (r) setDone(r); }}>
          <p>Use the CSV file that Shopify, WooCommerce, EasyStore, Shopee, Lazada, TikTok Shop or Google Merchant Center exports, or your own sheet. It needs a product code and a name in each row. Save an Excel file as CSV first.</p>
          <Input label="CSV file" type="file" accept=".csv,text/csv,text/plain" onChange={async (e) => setText((await e.target.files?.[0]?.text()) ?? "")} />
          <Area label="Or paste the rows" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={"SKU,Name,Price,Stock\nABC-1,Sample product,19.90,40"} />
          <Button kind="main" type="submit" busy={busy} disabled={!text.trim()}>Import</Button>
        </form>)}
    </Dialog>
  );
}

// ---- One product

const cash = (n: number | null) => (n === null ? "" : (n / 100).toFixed(2));
function ItemForm({ item, onSaved }: { item: ItemFields & { id?: string }; onSaved: (id: string) => void }) {
  const { state, send, can, say, brand } = useWorkspace();
  const [f, setF] = useState(() => ({ ...item, brand: item.brand || brand.name, price: cash(item.price), salePrice: cash(item.salePrice), stock: item.stock?.toString() ?? "", highlights: item.highlights.join("\n"), images: item.images.join("\n") }));
  const [busy, setBusy] = useState(false);
  const off = !can("edit");
  const field = (k: Exclude<keyof typeof f, "id">) => ({ value: f[k], disabled: off, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);
  const submit = async () => {
    const [price, salePrice, stock] = [f.price.trim() ? readMoney(f.price) : null, f.salePrice.trim() ? readMoney(f.salePrice) : null, f.stock.trim() ? Number(f.stock) : null];
    if ((f.price.trim() && price === null) || (f.salePrice.trim() && salePrice === null)) return say("Enter prices as numbers, such as 49.90.", true);
    setBusy(true);
    const r = await send<{ id: string }>({ type: "product.save", id: item.id, item: { ...f, price, salePrice, stock, highlights: lines(f.highlights), images: lines(f.images) } }, "Saved.");
    setBusy(false);
    if (r) onSaved(r.id);
  };
  return (
    <form className="itemform" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Input label="Name" required maxLength={150} {...field("name")} />
      <div className="pair"><Input label="Product code (SKU)" required {...field("sku")} hint="The same code in every shop." /><Input label="Brand" {...field("brand")} /></div>
      <div className="pair"><Input label="Price (RM)" inputMode="decimal" {...field("price")} /><Input label="Sale price (RM)" inputMode="decimal" {...field("salePrice")} /><Input label="Stock" type="number" min={0} {...field("stock")} hint="Leave empty if it isn't tracked." /></div>
      <Area label="Description" rows={5} {...field("description")} />
      <Area label="Highlights, one on each line" rows={3} {...field("highlights")} />
      <details open={!item.id || undefined}><summary>More details</summary>
        <div className="pair"><Input label="Option" {...field("option")} hint="Such as a flavour or colour." /><Input label="Option group" {...field("group")} hint="The same words on each option." /><Input label="Size" {...field("size")} /><Input label="Category" {...field("category")} /></div>
        <div className="pair"><Input label="Barcode" inputMode="numeric" {...field("gtin")} /><Input label="Registration number" {...field("registration")} hint={isRegulated(state, item.id ? state.item[item.id]?.kind : undefined) ? "MAL or NOT number on the label. This brand needs it." : "MAL or NOT number, if there is one."} /></div>
        <Area label="How to use" rows={2} {...field("howTo")} />
        <Input label="Product page address" type="url" {...field("link")} />
        <Area label="Picture addresses, one on each line" rows={2} {...field("images")} hint="The first is the main picture. Use at least 500 by 500 pixels: Google requires it from 31 January 2027." />
      </details>
      {!off && <Button kind="main" type="submit" busy={busy}>{item.id ? "Save details" : "Add product"}</Button>}
    </form>
  );
}
function ProductEditor({ id, start }: { id: string; start?: SalesChannel }) {
  const { state, link, send, can, brand } = useWorkspace();
  const item = state.item[id];
  const mine = CHANNEL_IDS.filter((c) => state.listing[listingId(id, c)]);
  const [channel, setChannel] = useState<SalesChannel | undefined>(start && CHANNEL_IDS.includes(start) ? start : mine[0]);
  if (!item) return <Empty title="That product no longer exists"><a className="btn main" href={link("products")}>Back to the product studio</a></Empty>;
  const full = completeness(item);
  const at = channel ?? "shopify";
  const listing = state.listing[listingId(id, at)];
  return (
    <>
      <p className="crumbs"><a href={link("products")}>Product studio</a><span>{item.sku}</span><span>{item.from === "Added by hand" ? item.from : `From ${item.from === "File" ? "a file" : item.from}`}</span></p>
      <Head title={fullName(item)} sub={full.missing.length ? `${full.percent}% filled in. Still missing: ${full.missing.join(", ")}.` : "Every detail is filled in."}>
        {can("edit") && <Button onClick={() => void send({ type: "product.archive", ids: [id], archived: item.status === "active" }, item.status === "active" ? "Archived. Feeds now show it as out of stock." : "Restored.")}>{item.status === "active" ? "Archive" : "Restore"}</Button>}
      </Head>
      <div className="product">
        <Part title="Product details" sub="A change here sends approved listings back for approval. Stock doesn't."><ItemForm key={item.updatedAt} item={item} onSaved={() => {}} />{brand.adApproval.required && <div className="row"><span>Kind of product<br /><small>Decides whether its listings need a {brand.adApproval.label} number. Only a workspace admin can change it.</small></span><KindSelect name={item.name} value={item.kind} disabled={!can("admin")} onChange={(kind) => void send({ type: "product.kind", ids: [id], kind }, "Saved.")} /></div>}</Part>
        <Part title="Listings">
          <div className="tabs" role="group" aria-label="Channel">{CHANNEL_IDS.map((c) => { const s = listingStage(state, state.listing[listingId(id, c)]); return <button key={c} type="button" aria-pressed={c === at} onClick={() => setChannel(c)}>{s !== "none" && <i className={cx("dot", STAGE[s][1])} />}{SALES_CHANNELS[c].name}<span className="sr">, {STAGE[s][0]}</span></button>; })}</div>
          {listing ? <ListingEditor key={listing.id} listing={listing} item={item} /> : <Empty title={`Not on ${SALES_CHANNELS[at].name} yet`}><p>{SALES_CHANNELS[at].about}</p>{can("edit") && item.status === "active" && <Button kind="main" onClick={() => void send({ type: "listing.make", ids: [id], channels: [at] }, "The listing is ready to check.")}>Prepare the listing</Button>}</Empty>}
        </Part>
      </div>
    </>
  );
}
function ListingEditor({ listing: l, item }: { listing: Listing; item: Item }) {
  const { state, send, can, brand } = useWorkspace();
  const [why, setWhy] = useState<string | null>(null);
  const [number, setNumber] = useState("");
  const rule = SALES_CHANNELS[l.channel];
  const stage = listingStage(state, l);
  const issues = issuesOf(state, l);
  const off = !can("edit");
  const edit = (next: { title?: string; description?: string }) => void send({ type: "listing.edit", id: l.id, title: l.title, description: l.description, ...next }, "Saved. This version needs approval.");
  const count = (s: string, max: number) => <span className={[...s].length > max ? "over" : undefined}>{[...s].length} of {max.toLocaleString("en-MY")} characters</span>;
  return (
    <div className="listing">
      <div className="row"><StageTag stage={stage} /><small>Version {l.version}, {ago(l.updatedAt)} by {l.updatedBy}{l.sent && `. Last sent ${ago(l.sent.at)}`}</small></div>
      {l.problem && <p className="issues"><span className="block">{rule.name} didn't take it: {l.problem}</span></p>}
      {l.status === "rejected" && l.approval?.reason && <p className="note">{l.approval.by} rejected this: {l.approval.reason}</p>}
      {issues.length > 0 && <ul className="issues">{issues.map((x, n) => <li key={n} className={x.severity === "block" ? "block" : undefined}>{x.message}</li>)}</ul>}
      <div className="card"><Picture item={item} /><div><small>{rule.name}</small><h3>{l.title || "No title"}</h3><p><Price item={item} /></p><p className="pre">{l.description}</p></div></div>
      <SaveField label="Title" value={l.title} disabled={off} onSave={(title) => edit({ title })} hint={count(l.title, rule.title.max)} />
      <SaveField label="Description" rows={9} value={l.description} disabled={off} onSave={(description) => edit({ description })} hint={count(l.description, rule.description.max)} />
      <small>{rule.source ? <>Limits checked against <a href={rule.source} target="_blank" rel="noreferrer">{rule.name}'s own guide</a>.</> : `Confirm these limits in ${rule.name} before the first upload.`}</small>
      {stage === "number" && can("edit") && <form className="inline" onSubmit={(e) => { e.preventDefault(); void send({ type: "listing.regulatory", id: l.id, value: number }, "Number recorded for this version."); }}><Input label={`${brand.adApproval.label} number for this version`} value={number} onChange={(e) => setNumber(e.target.value)} placeholder={formatExample(policyOf(state).approval.format)} required /><Button kind="main" type="submit">Record</Button></form>}
      {l.regulatoryRef?.contentHash === l.contentHash && <p className="note">{l.regulatoryRef.value} is recorded for this version.</p>}
      <div className="actions">
        {l.status === "needs_review" && can("approve") && <><Button kind="main" disabled={stage === "fix"} onClick={() => void approve(send, [l])}>Approve this version</Button><Button onClick={() => setWhy("")}>Reject</Button></>}
        {can("edit") && <Button kind="quiet" onClick={() => void send({ type: "listing.rewrite", id: l.id }, "Written again from the product details.")}>Write again from the details</Button>}
      </div>
      {why !== null && <Dialog title="Reject this listing" onClose={() => setWhy(null)}><form onSubmit={async (e) => { e.preventDefault(); if ((await send({ type: "listing.reject", id: l.id, reason: why }, "Rejected.")) !== undefined) setWhy(null); }}><Area label="What needs to change?" required value={why} onChange={(e) => setWhy(e.target.value)} /><Button kind="main" type="submit">Reject</Button></form></Dialog>}
    </div>
  );
}
type Send = ReturnType<typeof useWorkspace>["send"];
const approve = (send: Send, ls: Listing[]) => send<{ approved: number; skipped: { reason: string }[] }>({ type: "listing.approve", items: ls.map((l) => ({ id: l.id, contentHash: l.contentHash })) }, ls.length === 1 ? "Approved." : `${ls.length} listings approved.`);

/** Listings in the approval queue, beside the other studios' work. */
export function ListingQueue() {
  const { boards } = useStudio();
  const lists = (boards ?? []).map((d) => ({ d, ls: listingsToApprove(d.state) })).filter((x) => x.ls.length);
  if (!lists.length) return null;
  return <Part title="Product listings" sub="Open one to read it in full. Approving covers this exact version only.">{lists.map(({ d, ls }) => <WorkspaceScope key={d.summary.id} data={d}><QueueRows ls={ls} /></WorkspaceScope>)}</Part>;
}
function QueueRows({ ls }: { ls: Listing[] }) {
  const { state, ws, link, can, send } = useWorkspace();
  return <div>{ls.map((l) => { const item = state.item[l.itemId]!; return (
    <details key={l.id} className="queued"><summary>{fullName(item)}<small> {ws.name}, {SALES_CHANNELS[l.channel].name}{l.sent && ", changed since it was sent"}</small></summary>
      <h3>{l.title}</h3><p><Price item={item} /></p><p className="pre">{l.description}</p>
      <div className="actions">{can("approve") && <Button kind="main" onClick={() => void approve(send, [l])}>Approve</Button>}<a className="btn" href={link("products", `${item.id}~${l.channel}`)}>Open the listing</a></div>
    </details>); })}</div>;
}

// ---- Channels

export function SalesChannels() {
  const { state } = useWorkspace();
  const history = Object.values(state.sync).sort((a, b) => b.startedAt.localeCompare(a.startedAt)).slice(0, 12);
  return (
    <>
      <Head title="Sales channels" sub="Only approved listings leave here. Each shop keeps its own prices and stock." />
      {GROUPS.map((g) => <Part key={g} title={g}><ul className="shops">{CHANNEL_IDS.filter((c) => SALES_CHANNELS[c].group === g).map((c) => <ChannelRow key={c} channel={c} />)}</ul></Part>)}
      <Part title="Recent activity"><Table head={["Channel", "What happened", "By", "When"]} empty="Nothing has been sent or brought in yet." rows={history.map((s) => {
        const failed = s.items.filter((i) => i.status === "failed");
        return { key: s.id, cells: [SALES_CHANNELS[s.channel].name,
          <div key="w">{s.status === "running" ? `${s.direction === "send" ? "Sending" : "Bringing products in"}: ${s.items.filter((i) => i.status !== "queued").length} of ${s.items.length || "…"} done` : s.direction === "send" ? `${plural(s.items.length - failed.length, "listing")} sent${failed.length ? `, ${failed.length} not sent` : ""}` : s.status === "failed" ? "Products weren't brought in" : "Products brought in"}{s.note && <small> {s.note}</small>}{failed.length > 0 && <details><summary>Why {failed.length} didn't go</summary><ul>{failed.map((i) => <li key={i.itemId}>{i.name}: {i.message}</li>)}</ul></details>}</div>, s.by, ago(s.startedAt)] };
      })} /></Part>
    </>
  );
}
function ChannelRow({ channel }: { channel: SalesChannel }) {
  const { state, ws, api, send, can, say, refresh, link } = useWorkspace();
  const [open, setOpen] = useState<"keys" | "feed" | "off" | null>(null);
  const [shown, setShown] = useState<{ name: string; text: string } | null>(null);
  const [now] = useState(() => new Date());
  const rule = SALES_CHANNELS[channel];
  const demo = ws.writing === "demo";
  const shop = shopOf(state, channel);
  const on = shop.status === "on";
  const feed = state.feed[channel];
  const busy = Boolean(syncingNow(state, channel, now));
  const all = activeListings(state, channel);
  const ready = readyListings(state, channel).length;
  const stages = all.map((l) => listingStage(state, l));
  const unsent = stages.filter((s) => s === "ready" || s === "failed").length;
  const counts = ([["to approve", ["review", "changed"]], ["need a fix", ["fix", "rejected"]], ["need a number", ["number"]], ["ready to send", ["ready", "failed"]], ["sent", ["sent"]]] as [string, string[]][]).map(([n, of]) => [n, stages.filter((s) => of.includes(s)).length] as const).filter(([, n]) => n);
  const byFile = !demo && rule.link === "file";
  const toggle = async (connected: boolean) => {
    if (!demo && rule.link === "keys") {
      try { await api.store!(ws.id, { disconnect: channel }); say(`${rule.name} is disconnected and its keys are deleted.`); } catch (e) { say((e as Error).message, true); }
      await refresh();
    } else await send({ type: "shop.connect", channel, connected }, connected ? `${rule.name} is connected.` : `${rule.name} is disconnected.`);
    setOpen(null);
  };
  const address = feed && `${location.origin}${feedPath(ws.slug, feed)}`;
  const file = async () => { const r = await send<{ name: string; text: string; mime: string; count: number; left: number }>({ type: "shop.file", channel }); if (!r) return; if (api.kind === "browser") setShown(r); else { save(r); say(`${plural(r.count, "approved listing")} in the file${r.left ? `, ${r.left} left out` : ""}.`); } };
  return (
    <li>
      <div><h3>{rule.name} {on ? <Tag tone="good">Connected</Tag> : byFile ? <Tag>By file for now</Tag> : null}</h3><p>{on && shop.account ? `${shop.account}. ` : ""}{rule.about}{byFile && " A live connection needs Innity to be an approved partner there first."}</p>
        <p className="counts">{counts.length ? counts.map(([n, x]) => <span key={n}><b>{x}</b> {n}</span>) : <span>No listings yet. <a href={link("products")}>Choose products</a></span>}</p>
        {on && rule.link === "feed" && <p>{feed?.publishedAt ? `${plural(feed.entries.length, "product")} in the feed, updated ${ago(feed.publishedAt)}.` : "The feed is empty until you update it."}</p>}</div>
      <div className="actions">
        {on && can("publish") && <Button kind="main" busy={busy} disabled={rule.link === "feed" ? !ready : !unsent} onClick={() => void send({ type: "shop.send", channel }, demo && rule.link !== "feed" ? "Sent. This is a demo client, so nothing really left." : rule.link === "feed" ? "The feed is up to date." : "Sending now.")}>{busy ? "Working…" : rule.link === "feed" ? "Update the feed" : unsent ? `Send ${unsent}` : "Nothing new to send"}</Button>}
        {on && rule.link === "feed" && <Button onClick={() => setOpen("feed")}>Feed address</Button>}
        {on && rule.link !== "feed" && can("edit") && <Button busy={busy} onClick={() => void send({ type: "shop.pull", channel }, demo ? "Checked." : "Reading the store now.")}>Bring products in</Button>}
        {can("edit") && ready > 0 && <Button onClick={() => void file()}>Download file</Button>}
        {can("admin") && !byFile && (on ? <Button kind="quiet" onClick={() => setOpen("off")}>Disconnect</Button> : <Button kind={rule.link === "feed" || demo ? undefined : "main"} onClick={() => (!demo && rule.link === "keys" ? setOpen("keys") : void toggle(true))}>{rule.link === "feed" ? "Create a feed" : "Connect"}</Button>)}
      </div>
      {shown && <Dialog wide title={shown.name} onClose={() => setShown(null)}><p className="note">The demo page can't save files, so here is what the file holds.</p><pre tabIndex={0}>{shown.text}</pre><div className="actions"><CopyButton text={shown.text} label="Copy the file" /></div></Dialog>}
      {open === "keys" && <KeysDialog channel={channel as "shopify" | "woocommerce"} onClose={() => setOpen(null)} />}
      {open === "off" && <Dialog title={`Disconnect ${rule.name}?`} onClose={() => setOpen(null)}><p>{rule.link === "feed" ? `The feed address stops working at once, and ${rule.name} loses these products at its next visit. Connecting again gives a new address.` : "Products already in the shop stay there. You need the keys again to reconnect."}</p><div className="actions"><Button kind="danger" onClick={() => void toggle(false)}>Disconnect</Button><Button onClick={() => setOpen(null)}>Keep it</Button></div></Dialog>}
      {open === "feed" && feed && <Dialog wide title={`${rule.name} feed`} onClose={() => setOpen(null)}>
        {api.kind === "browser" ? <p className="note">This demo runs only in your browser, so its feed has no web address. In the real studio you copy the address from here.</p> : <><p>{channel === "google_merchant" ? "In Merchant Center, add a product source, choose a file from a link, and paste this address." : "In Meta Commerce Manager, open the catalogue's data sources, choose a data feed from a web address, and paste this one."} Anyone who has the address can read these products.</p><code>{address}</code><div className="actions"><CopyButton text={address!} label="Copy address" /></div></>}
        <h3>What {rule.name} reads</h3><pre tabIndex={0}>{feedText(channel, feed).text}</pre>
      </Dialog>}
    </li>
  );
}
function KeysDialog({ channel, onClose }: { channel: "shopify" | "woocommerce"; onClose: () => void }) {
  const { api, ws, say, refresh } = useWorkspace();
  const [f, setF] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const field = (k: string) => ({ value: f[k] ?? "", required: true, autoComplete: "off", spellCheck: false, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const submit = async () => {
    setBusy(true);
    setProblem("");
    try {
      const { account } = (await api.store!(ws.id, { channel, ...f })) as { account: string };
      await refresh();
      say(`Connected to ${account}.`);
      onClose();
    } catch (e) { setProblem((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog title={`Connect ${SALES_CHANNELS[channel].name}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {channel === "shopify" ? <><p>In Shopify's Dev Dashboard, make an app in the same organisation as the store, give it permission to read and write products, and install it on the store. Then copy its ID and secret.</p><Input label="Store address" placeholder="your-store.myshopify.com" {...field("shop")} /><Input label="Client ID" {...field("clientId")} /><Input label="Client secret" type="password" {...field("clientSecret")} /></>
          : <><p>In WordPress, open WooCommerce, Settings, Advanced, REST API. Add a key with read and write permission, then copy both parts.</p><Input label="Store address" type="url" placeholder="https://shop.example.com" {...field("site")} /><Input label="Consumer key" {...field("consumerKey")} /><Input label="Consumer secret" type="password" {...field("consumerSecret")} /></>}
        <p className="note">The keys are tried once, encrypted, and never shown again.</p>
        {problem && <p className="stop" role="alert">{problem}</p>}
        <Button kind="main" type="submit" busy={busy}>{busy ? "Checking the keys…" : "Connect"}</Button>
      </form>
    </Dialog>
  );
}
