import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  AI_PROVIDERS, AI_PROVIDERS_CHECKED, AI_PROVIDER_IDS, IMAGE_PROVIDER_IDS, CONTENT_KINDS, ContentKind, PARTNERS, PRODUCT_KINDS, PartnerChannel, ProductKind, TIME_ZONES, asksLess, aiWhere, formatExample, staysInMalaysia,
  type AiProviderId, type AiTarget, type ApprovalRules, type ClientDefaults, type SettingsCommand, type SettingsView,
} from "@ics/schemas";
import { useStudio } from "../store.tsx";
import { Button, Check, Dialog, Empty, Head, Input, Part, Select, Table, Tag, day, when } from "../ui.tsx";

type Save = (cmd: SettingsCommand, done?: string) => Promise<Record<string, unknown> | undefined>;
const text = (e: FormEvent<HTMLFormElement>) => Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;

export function Settings() {
  const { api, session, say, refresh } = useStudio();
  const admin = session.me.platformRole === "platform_admin";
  const [view, setView] = useState<SettingsView | null>(null);
  const [failed, setFailed] = useState("");
  const load = useCallback(() => api.settings().then(setView, (e: Error) => setFailed(e.message)), [api]);
  useEffect(() => { if (admin) void load(); }, [admin, load]);
  if (!admin) return <Empty title="This page is for platform admins" />;
  if (failed) return <Empty title="The settings couldn't be opened"><p>{failed}</p></Empty>;
  if (!view) return <p role="status">Loading…</p>;
  const save: Save = async (cmd, done) => {
    try {
      const r = (await api.changeSettings(cmd)) as Record<string, unknown>;
      if (!["ai.models", "ai.check", "image.models", "image.check"].includes(cmd.type)) await Promise.all([load(), refresh()]);
      if (done) say(done);
      return r;
    } catch (e) {
      say((e as Error).message, true);
      return undefined;
    }
  };
  return (
    <>
      <Head title="Settings" sub="These apply to every brand. Only Innity platform admins can see or change them." />
      {view.demo && <p className="note">This is the demo, so it never takes a real key and never calls an AI service or a marketplace. The KKLIU rules and client defaults do work here.</p>}
      {!view.demo && !view.canKeepKeys && <p className="note">This server can't keep keys yet. Set <code>CHANNEL_SECRET_KEY</code> on the server, then come back.</p>}
      <AiService view={view} save={save} />
      <Pictures view={view} save={save} />
      <Approval key={JSON.stringify(view.approval)} rules={view.approval} save={save} />
      <Partners view={view} save={save} />
      <Clients key={JSON.stringify(view.clients)} start={view.clients} save={save} />
      <Part title="Changes to these settings"><Table head={["When", "Who", "What"]} empty="Nothing has been changed yet." rows={view.log.map((l, i) => ({ key: `${l.at}${i}`, cells: [when(l.at), l.by, l.what] }))} /></Part>
    </>
  );
}

// ---- AI service

const Where = ({ target }: { target: AiTarget }) => {
  const { source } = AI_PROVIDERS[target.provider];
  return <p className="note where-kept"><Tag tone={staysInMalaysia(target) ? "good" : "wait"}>{staysInMalaysia(target) ? "Kept in Malaysia" : "Kept outside Malaysia"}</Tag> {aiWhere(target)}{source && <> <a href={source} target="_blank" rel="noreferrer">The provider's own page</a>, read on {day(AI_PROVIDERS_CHECKED)}.</>}</p>;
};
function AiService({ view, save }: { view: SettingsView; save: Save }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { ai, serverAi } = view;
  const check = async () => { setBusy(true); await save({ type: "ai.check" }, "It works. The AI service answered."); setBusy(false); };
  return (
    <Part title="AI service" sub="Reads websites and writes content for real clients. Once a key is saved, work starts by itself: new clients' websites are read, and accepted plans are written. People still approve everything. Demo clients never use it." side={<Button kind={ai ? undefined : "main"} onClick={() => setOpen(true)}>{ai ? "Change" : "Choose a service"}</Button>}>
      {ai ? <>
        <p><b>{AI_PROVIDERS[ai.provider].name}</b>, model <code>{ai.model}</code>{ai.region && <>, region <code>{ai.region}</code></>}{ai.baseUrl && <>, at <code>{ai.baseUrl}</code></>}. {ai.keyEnd && `The key ends in ${ai.keyEnd}. `}Saved by {ai.by}, {when(ai.at)}.</p>
        {ai.broken && <p className="issues"><span className="block">The saved key can't be read any more, so real clients have no AI. Choose the service again and enter the key.</span></p>}
        <Where target={ai} />
        <div className="actions">{!view.demo && <Button busy={busy} onClick={() => void check()}>{busy ? "Testing…" : "Test it"}</Button>}<Button kind="quiet" onClick={() => void save({ type: "ai.remove" }, "Removed.")}>Remove</Button></div>
      </> : serverAi ? <p>The server's own settings choose <b>{AI_PROVIDERS[serverAi.provider as AiProviderId]?.name ?? serverAi.provider}</b>, model <code>{serverAi.model}</code>. A service you choose here is used instead.</p>
        : <p>{view.demo ? "None is chosen. The demo's writing is simulated either way." : "None is set up, so real clients' websites can't be read and nothing can be written for them."}</p>}
      {open && <AiForm view={view} save={save} onClose={() => setOpen(false)} />}
    </Part>
  );
}
function Pictures({ view, save }: { view: SettingsView; save: Save }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const { ai, images, serverImages } = view;
  const check = async () => { setBusy(true); await save({ type: "image.check" }, "It works. The service made a picture."); setBusy(false); };
  return (
    <Part title="Picture service" sub="Makes pictures for landing pages, ads and social posts, as soon as their words are written. It can be another provider than the AI service." side={<Button aria-label={images ? "Change the picture service" : undefined} onClick={() => setOpen(true)}>{images ? "Change" : "Choose a picture service"}</Button>}>
      {images ? <>
        <p><b>{AI_PROVIDERS[images.provider].name}</b>, model <code>{images.model}</code>{images.baseUrl && <>, at <code>{images.baseUrl}</code></>}. {images.auto ? "Turned on by itself, because the AI service's key can make pictures too. " : images.keyEnd && `The key ends in ${images.keyEnd}. `}Saved by {images.by}, {when(images.at)}.</p>
        {images.broken && <p className="issues"><span className="block">The saved key can't be read any more, so no pictures are made. Choose the service again and enter the key.</span></p>}
        <Where target={images} />
        <div className="actions">{!view.demo && <Button aria-label="Test the picture service" busy={busy} onClick={() => void check()}>{busy ? "Testing…" : "Test it"}</Button>}<Button kind="quiet" onClick={() => void save({ type: "image.remove" }, "Pictures are off.")}>Turn pictures off</Button></div>
      </> : serverImages && !view.imagesOff ? <p>The server's own settings choose <b>{AI_PROVIDERS[serverImages.provider as AiProviderId]?.name ?? serverImages.provider}</b>, model <code>{serverImages.model}</code>.</p>
        : <p>{view.imagesOff ? "Pictures are turned off. Choose a service to turn them on again." : view.demo ? "None is chosen. The demo's pictures are simulated either way." : ai ? `${AI_PROVIDERS[ai.provider].name} was saved, but no picture model was found for its key. Choose a service here, and content gets pictures. Until then it shows drawings in the brand's colours.` : "None is set up. Content shows drawings in the brand's colours until then."}</p>}
      {open && <AiForm images view={view} save={save} onClose={() => setOpen(false)} />}
    </Part>
  );
}
function AiForm({ view, save, onClose, images: forImages }: { images?: boolean; view: SettingsView; save: Save; onClose: () => void }) {
  const kind = forImages ? "image" : "ai";
  const modelOf = (id: AiProviderId) => (forImages ? AI_PROVIDERS[id].images?.models[0] : AI_PROVIDERS[id].exampleModel) ?? "";
  // Pictures can use the AI service's key, when that provider makes them.
  const old = forImages ? (view.images ?? (view.ai && AI_PROVIDERS[view.ai.provider].images ? { ...view.ai, model: modelOf(view.ai.provider) } : null)) : view.ai;
  const [t, setT] = useState<AiTarget>(old ? { provider: old.provider, region: old.region, place: old.place, baseUrl: old.baseUrl } : forImages ? { provider: "openai" } : { provider: "bedrock", region: "ap-southeast-5" });
  const [model, setModel] = useState(old?.model ?? modelOf(t.provider));
  const [key, setKey] = useState("");
  const [abroad, setAbroad] = useState(false);
  const [models, setModels] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<"" | "models" | "save">("");
  const p = AI_PROVIDERS[t.provider];
  const same = old?.provider === t.provider && !old.broken;
  const change = (next: AiTarget) => { setT(next); setAbroad(false); setModels(null); };
  const target = { ...t, ...(key && { key }) };
  const find = async () => {
    setBusy("models");
    const r = await save({ type: `${kind}.models`, ...target });
    setBusy("");
    if (r) setModels((r.models as string[] | null) ?? []);
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy("save");
    const ok = await save({ type: `${kind}.save`, ...target, model, acceptAbroad: abroad }, view.demo ? "Saved in the demo. Nothing was tested." : forImages ? "Tested and saved. New content gets pictures from now on." : "Tested and saved. Waiting work starts by itself.");
    setBusy("");
    if (ok) onClose();
  };
  return (
    <Dialog title={forImages ? "Choose the picture service" : "Choose the AI service"} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} autoComplete="off">
        <Select label="Provider" value={t.provider} onChange={(e) => { const provider = e.target.value as AiProviderId; change({ provider, region: provider === "bedrock" ? "ap-southeast-5" : undefined }); setModel(modelOf(provider)); setKey(""); }}>{(forImages ? IMAGE_PROVIDER_IDS : AI_PROVIDER_IDS).map((id) => <option key={id} value={id}>{AI_PROVIDERS[id].name}</option>)}</Select>
        {t.provider === "bedrock" && <Input label="AWS region" value={t.region ?? ""} onChange={(e) => change({ ...t, region: e.target.value })} required hint="ap-southeast-5 is Malaysia." />}
        {p.places && p.places.length > 1 && <Select label="Where it works" value={t.place ?? p.places[0]!.id} onChange={(e) => change({ ...t, place: e.target.value })}>{p.places.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}</Select>}
        {p.address && <Input label="Address" type="url" value={t.baseUrl ?? ""} onChange={(e) => change({ ...t, baseUrl: e.target.value })} placeholder={p.address.hint} required hint={t.provider === "other" ? "The address its guide calls the base URL. It must follow OpenAI's format." : `It looks like ${p.address.hint}.`} />}
        <Where target={t} />
        {view.demo ? <p className="note">On the real server, the API key goes here. The demo doesn't take one.</p>
          : <Input label="API key" type="password" autoComplete="new-password" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} required={!same} hint={same ? "Leave empty to keep the saved key." : "It is encrypted and never shown again."} />}
        <Input label={t.provider === "azure" ? "Deployment name" : "Model"} value={model} onChange={(e) => setModel(e.target.value)} required list="ai-models" spellCheck={false} hint={models ? (models.length ? `This key can use ${models.length} models. Start typing to choose one.` : "This provider gives no list. Copy the name from its console.") : "Use the exact name from the provider."} />
        <datalist id="ai-models">{models?.map((m) => <option key={m} value={m} />)}</datalist>
        {!view.demo && t.provider !== "bedrock" && <div className="actions"><Button busy={busy === "models"} disabled={!key && !same} onClick={() => void find()}>{busy === "models" ? "Looking…" : "Find models for this key"}</Button></div>}
        {!staysInMalaysia(t) && <Check checked={abroad} onChange={(e) => setAbroad(e.target.checked)} required label="Innity accepts that client text is kept outside Malaysia with this choice." />}
        {!view.demo && <p><small>{forImages ? "The test makes one small picture of a cup of coffee, with no client text. The provider charges for it, usually a few cents. Later pictures are charged one by one." : "The test sends one short made-up question, no client text. It costs very little."}</small></p>}
        <Button kind="main" type="submit" busy={busy === "save"}>{busy === "save" ? "Testing…" : view.demo ? "Save" : "Test and save"}</Button>
              </form>
    </Dialog>
  );
}

// ---- Advertising approval

function Approval({ rules, save }: { rules: ApprovalRules; save: Save }) {
  const [r, setR] = useState(rules);
  const flip = <T extends string>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
  const less = asksLess(r);
  return (
    <Part title="KKLIU numbers" sub="Malaysia's approval number for health adverts. It is off for every client until their workspace admin turns it on in the brand brain. Then it covers the kinds ticked here." side={<Tag tone={rules.confirmedBy ? "good" : "wait"}>{rules.confirmedBy ? `Confirmed by ${rules.confirmedBy}` : "Not confirmed by an adviser yet"}</Tag>}>
      <form onSubmit={(e) => { e.preventDefault(); void save({ type: "approval.save", rules: r }, "Saved. Every brand follows this now."); }}>
        <div className="cols">
          <fieldset><legend><b>Products that need a number</b></legend>{ProductKind.options.map((k) => <Check key={k} label={PRODUCT_KINDS[k]} checked={r.products.includes(k)} onChange={() => setR({ ...r, products: flip(r.products, k) })} />)}</fieldset>
          <fieldset><legend><b>Content that needs a number</b></legend>{ContentKind.options.map((k) => <Check key={k} label={CONTENT_KINDS[k]} checked={r.content.includes(k)} onChange={() => setR({ ...r, content: flip(r.content, k) })} />)}</fieldset>
        </div>
        <Input label="What a number looks like" value={r.format} onChange={(e) => setR({ ...r, format: e.target.value })} required hint={`Use # for each digit. People will be asked for something like ${formatExample(r.format)}.`} />
        <div className="pair">
          <Input label="Confirmed by" value={r.confirmedBy} onChange={(e) => setR({ ...r, confirmedBy: e.target.value })} required={less} placeholder="The adviser's name and company" hint={less ? "Needed, because some health adverts will go out without a number." : "Fill this in when the adviser answers."} />
          <Input label="Confirmed on" type="date" value={r.confirmedOn} onChange={(e) => setR({ ...r, confirmedOn: e.target.value })} required={less} />
        </div>
        <Button type="submit">Save the rules</Button>
      </form>
    </Part>
  );
}

// ---- Marketplaces

function Partners({ view, save }: { view: SettingsView; save: Save }) {
  const [open, setOpen] = useState<PartnerChannel | null>(null);
  const saved = (c: PartnerChannel) => view.partners.find((p) => p.channel === c);
  return (
    <Part title="Marketplace partner accounts" sub="Innity's own developer accounts. Saving one gets it ready, but doesn't connect any shop yet: that link still has to be built and tested with a real account. Until then, shops there work by file.">
      <Table head={["Marketplace", "Account", "Key", ""]} rows={PartnerChannel.options.map((c) => { const p = saved(c); return { key: c, cells: [<b key="n">{PARTNERS[c].name}</b>, p ? <>{p.id}{p.serviceId && `, service ${p.serviceId}`} <Tag>{p.mode === "live" ? "Live" : "Test"}</Tag></> : "Not added", p ? (p.keyEnd ? `Ends in ${p.keyEnd}` : view.demo ? "None in the demo" : "Saved") : "", <span key="a" className="actions"><Button aria-label={`${p ? "Change" : "Add"} ${PARTNERS[c].name}`} onClick={() => setOpen(c)}>{p ? "Change" : "Add"}</Button>{p && <Button kind="quiet" aria-label={`Remove ${PARTNERS[c].name}`} onClick={() => void save({ type: "partner.remove", channel: c }, "Removed.")}>Remove</Button>}</span>] }; })} />
      {open && <PartnerForm channel={open} view={view} save={save} onClose={() => setOpen(null)} />}
    </Part>
  );
}
function PartnerForm({ channel, view, save, onClose }: { channel: PartnerChannel; view: SettingsView; save: Save; onClose: () => void }) {
  const p = PARTNERS[channel];
  const old = view.partners.find((x) => x.channel === channel);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = text(e);
    setBusy(true);
    const ok = await save({ type: "partner.save", channel, mode: f.mode as "live", id: f.id!, serviceId: f.service || undefined, key: f.key || undefined }, `${p.name} is saved.`);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog title={`${p.name} partner account`} onClose={onClose}>
      <form onSubmit={(e) => void submit(e)} autoComplete="off">
        <p>{p.where} <a href={p.site} target="_blank" rel="noreferrer">Open {p.name}'s site</a>.</p>
        <Select label="Kind of account" name="mode" defaultValue={old?.mode ?? "live"}><option value="live">Live</option><option value="test">Test</option></Select>
        <Input label={p.id} name="id" defaultValue={old?.id} required />
        {p.serviceId && <Input label={p.serviceId} name="service" defaultValue={old?.serviceId} required />}
        {view.demo ? <p className="note">On the real server, the {p.secret.toLowerCase()} goes here. The demo doesn't take one.</p>
          : <Input label={p.secret} name="key" type="password" autoComplete="new-password" spellCheck={false} required={!old} hint={old ? "Leave empty to keep the saved key." : "It is encrypted and never shown again."} />}
        <Button kind="main" type="submit" busy={busy}>Save</Button>
      </form>
    </Dialog>
  );
}

// ---- Clients

const NUMBERS: [keyof ClientDefaults, label: string, min: number, max: number, hint?: string][] = [
  ["monthlyCredits", "Credits a month", 0, 1_000_000],
  ["weeklyIndexCap", "New indexed pages a week", 0, 100],
  ["xhsPerWeek", "XHS notes a week for each account", 0, 21, "More than a few looks like spam to XHS."],
  ["evidenceMaxAgeDays", "Days before evidence is old", 30, 730],
  ["minSessions", "Visits needed before a result counts", 100, 100_000],
  ["minConversions", "Conversions needed before a result counts", 5, 10_000],
];
function Clients({ start, save }: { start: ClientDefaults; save: Save }) {
  const [d, setD] = useState(start);
  const number = ([k, label, min, max, hint]: (typeof NUMBERS)[number]): ReactNode => <Input key={k} label={label} type="number" required min={min} max={max} hint={hint} value={String(d[k])} onChange={(e) => setD({ ...d, [k]: e.target.valueAsNumber })} />;
  return (
    <Part title="Clients" sub="What a new client starts with. Clients who have already started keep their own settings.">
      <form onSubmit={(e) => { e.preventDefault(); void save({ type: "clients.save", defaults: d }, "Saved."); }}>
        <div className="grid3">
          {NUMBERS.map(number)}
          <Select label="Time zone" value={d.timezone} onChange={(e) => setD({ ...d, timezone: e.target.value as ClientDefaults["timezone"] })}>{Object.entries(TIME_ZONES).map(([z, n]) => <option key={z} value={z}>{n}</option>)}</Select>
        </div>
        <Check label="Start with an internal check before approval" checked={d.internalCheck} onChange={() => setD({ ...d, internalCheck: !d.internalCheck })} />
        <h3 className="gap">Access, for every client</h3>
        <div className="grid3">
          {number(["supportHours", "Longest support access, in hours", 1, 168, "7 days, or 168 hours, is the most."])}
          {number(["inviteDays", "Days before an invitation ends", 1, 30])}
        </div>
        <Button type="submit">Save</Button>
      </form>
    </Part>
  );
}
