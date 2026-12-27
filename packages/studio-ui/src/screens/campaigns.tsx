import { useState } from "react";
import type { Channel } from "@ics/schemas";
import { CHANNEL_NAME, channelsFor, drawing, pictureFor, planCost, withoutPicture, workflowOf, type Records } from "@ics/prototype";
import { go, useWorkspace } from "../store.tsx";
import { Area, Button, Check, Dialog, Empty, Head, Input, LOCALE, Part, Select, Table, Tag } from "../ui.tsx";

const SAMPLES = {
  ads: "Campaign,Ad group,Headline\nRaya 2027,Gifts for parents,A small thing that shows you noticed\nRaya 2027,Gifts for yourself,You've earned one too\nRaya 2027,Last-minute shoppers,Still time before the drive home",
  prompts: "prompt,volume\nIs it safe to use every day?,1200\nWhere can I buy it online in Malaysia?,900\nWhat should I check on the label?,650",
  accounts: "account,note\nCaring Pharmacy,Pharmacy chain\nBig Pharmacy,Pharmacy chain\nAEON Wellness,Department store pharmacy",
  brief: "Goal: Get first-time buyers to try the range in March\nAudience: Working adults in the Klang Valley\nTone: Light and practical",
};
type Source = keyof typeof SAMPLES;

export function Campaigns() {
  const { state, link, can, send, ws } = useWorkspace();
  const [adding, setAdding] = useState(false);
  const list = Object.values(state.campaign);
  return (
    <>
      <Head title="Campaigns" sub="One goal and one base page, with a matched pack for every ad group, prompt, account or brief angle.">{can("edit") && <Button kind="main" onClick={() => setAdding(true)}>New campaign</Button>}</Head>
      {list.length ? <Table head={["Campaign", "Starts from", "Signals", "Outputs", "Plan"]} rows={list.map((c) => ({ key: c.id, cells: [<><a href={link("campaigns", c.id)}><b>{c.name}</b></a><br /><small>{c.goal}</small></>, c.input, Object.values(state.unit).filter((u) => u.campaignId === c.id && u.status === "active" && u.kind !== "ad_campaign").length, Object.values(state.variant).filter((v) => v.campaignId === c.id && v.status !== "archived").length, <Tag key="t" tone={c.plan.accepted ? "good" : "wait"}>{c.plan.accepted ? "Accepted" : "To plan"}</Tag>] }))} /> : <Empty title="Start with what you already run"><p>Bring ad groups, AI-search prompts, accounts or a brief. Each one becomes a matched page, ads and posts.</p></Empty>}
      {adding && <Dialog title="New campaign" onClose={() => setAdding(false)}>
        <form onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; const r = await send<{ campaignId: string }>({ type: "campaign.create", name: f.name!, goal: f.goal!, input: f.input!, offer: f.offer || undefined }); if (r) { setAdding(false); go(`#${ws.slug}-campaigns-${r.campaignId}`); } }}>
          <Input label="Name" name="name" required placeholder="Raya 2027" />
          <Input label="Goal" name="goal" required placeholder="What should happen if this works?" />
          <Input label="What people are asked to do" name="offer" placeholder="Find us near you" hint="The page, ads and posts in a pack all say this." />
          <Select label="Start from" name="input"><option>Ad export</option><option>AEO/GEO prompts</option><option>Account list</option><option>Brief</option></Select>
          <Button kind="main" type="submit">Create</Button>
        </form>
      </Dialog>}
    </>
  );
}

export function CampaignScreen({ id }: { id: string }) {
  const { state, link, can, send, data, ws } = useWorkspace();
  const c = state.campaign[id];
  const [importing, setImporting] = useState(false);
  const [channels, setChannels] = useState<Channel[] | null>(null);
  if (!c) return <Empty title="That campaign no longer exists"><a href={link("campaigns")}>See all campaigns</a></Empty>;
  const edit = can("edit");
  const units = Object.values(state.unit).filter((u) => u.campaignId === id && u.status === "active");
  const tree = units.filter((u) => !u.parentId || !state.unit[u.parentId]).flatMap((u) => [[u, 0] as const, ...units.filter((k) => k.parentId === u.id).flatMap((k) => [[k, 1] as const, ...units.filter((g) => g.parentId === k.id).map((g) => [g, 2] as const)])]);
  const runs = Object.values(state.run).filter((r) => r.campaignId === id).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const run = runs.find((r) => r.status === "running") ?? runs.at(-1);
  const chosen = channels ?? c.channels;
  const cost = planCost(state, { ...c, channels: chosen }, ws.pictures !== "off");
  const auto = workflowOf(state).auto !== false;
  const now = new Date();
  const bare = withoutPicture(state, now).filter((v) => v.campaignId === id);
  const pictures = Object.values(state.variant).filter((v) => v.campaignId === id).map((v) => pictureFor(state, v.id)).filter((p) => p !== undefined);
  const coming = pictures.filter((p) => drawing(p, now)).length;
  const lost = pictures.filter((p) => p.status === "failed" && bare.some((v) => v.id === p.variantId));
  const left = ws.monthlyCredits - data.account.creditsUsed;
  const made = (u: string) => Object.values(state.variant).filter((v) => v.signalUnitId === u && v.status !== "archived");
  const todo = c.plan.units.filter((u) => channelsFor(state.unit[u], c.channels).some((ch) => !made(u).some((v) => v.channel === ch)));
  const selected = units.filter((u) => u.selected);
  const step = c.questions.length ? "questions" : !selected.length ? "signals" : !c.plan.accepted ? "plan" : todo.length ? "generate" : "review";
  return (
    <>
      <Head title={c.name} sub={`${c.goal}. Everyone is asked to: ${c.offer}.`}>{edit && <Button onClick={() => setImporting(true)}>Add signals</Button>}<a className="btn main" href={link("review", c.id)}>Review packs</a></Head>
      <ol className="flow">{(["signals", "plan", "generate", "review"] as const).map((s) => { const order = ["signals", "questions", "plan", "generate", "review"]; const at = order.indexOf(step); const i = order.indexOf(s); return <li key={s} className={i < at ? "done" : i === at || (s === "signals" && step === "questions") ? "now" : ""} aria-current={i === at ? "step" : undefined}>{{ signals: "Choose signals", plan: "Accept the plan", generate: "Generate", review: "Review" }[s]}</li>; })}</ol>
      {c.questions.length > 0 && <Part title="The brief leaves this open" sub="Only questions that stop the work are asked."><div className="stack">{c.questions.map((q) => <form className="inline" key={q.field} onSubmit={(e) => { e.preventDefault(); void send({ type: "brief.answer", campaignId: id, field: q.field as "offer", answer: String(new FormData(e.currentTarget).get("a")) }); }}><Input label={q.question} name="a" required disabled={!edit} /><Button type="submit" disabled={!edit}>Answer</Button></form>)}</div></Part>}
      <Part title="Signals" sub={`${selected.length} chosen. Anything not chosen uses its parent's page.`} side={edit && units.length > 0 && <Button kind="quiet" onClick={() => void send({ type: "unit.select", unitIds: units.filter((u) => u.kind !== "ad_campaign").map((u) => u.id), selected: !selected.length })}>{selected.length ? "Clear all" : "Choose all"}</Button>}>
        {tree.length ? <Table head={["Signal", "Language", "Outcome", "Pack", ""]} rows={tree.slice(0, 300).map(([u, depth]) => { const vs = made(u.id); return { key: u.id, cells: [
          <div key="n" style={{ paddingLeft: depth * 20 }}><Check checked={u.selected} disabled={!edit || u.promptOutcome?.type === "rejected"} onChange={() => void send({ type: "unit.select", unitIds: [u.id], selected: !u.selected })} label={<><b>{u.name}</b><br /><small>{u.kind.replace("_", " ")}{u.rawText && u.rawText !== u.name ? `. ${u.rawText}` : ""}</small></>} /></div>,
          LOCALE[u.locale] ?? u.locale, u.promptOutcome ? u.promptOutcome.type.replace("_", " ") : "own page", vs.length ? <a key="p" href={link("pack", u.id)}>{vs.length} outputs</a> : <span key="p" className="dim">Not made</span>,
          edit && <Button key="a" kind="quiet" onClick={() => void send({ type: "unit.archive", unitId: u.id }, "Archived. Its content is kept.")}>Archive</Button>] }; })} /> : <Empty title="No signals yet"><p>Paste an ad export, a list of prompts, accounts or a brief.</p>{edit && <Button kind="main" onClick={() => setImporting(true)}>Add signals</Button>}</Empty>}
        {tree.length > 300 && <p className="none">Showing the first 300 of {tree.length}.</p>}
      </Part>
      {selected.length > 0 && !c.questions.length && <Part title="Plan" sub={`${cost.units || selected.length} signals become ${cost.outputs || selected.length * chosen.length} outputs.`} side={<Tag tone={c.plan.accepted ? "good" : "wait"}>{c.plan.accepted ? "Accepted" : "Not accepted"}</Tag>}>
        <fieldset className="chips" disabled={!edit}><legend>Outputs</legend>{(Object.keys(CHANNEL_NAME) as Channel[]).map((ch) => <label key={ch}><input type="checkbox" checked={chosen.includes(ch)} onChange={() => setChannels(chosen.includes(ch) ? chosen.filter((x) => x !== ch) : [...chosen, ch])} /><span>{CHANNEL_NAME[ch]}</span></label>)}</fieldset>
        {c.plan.merges.map((m) => <p className="note" key={m.merged}>{m.reason}</p>)}
        <div className="budget"><div><b>{cost.credits.toLocaleString()}</b> credits for the whole plan{ws.pictures !== "off" && workflowOf(state).pictures !== false && ", pictures included"}</div><div><b>{Math.max(0, left).toLocaleString()}</b> left this month</div></div>
        {edit && <div className="actions"><Button disabled={!chosen.length} onClick={async () => { await send({ type: "plan.build", campaignId: id, channels: chosen }, "Plan rebuilt."); setChannels(null); }}>{c.plan.units.length ? "Rebuild the plan" : "Build the plan"}</Button>{!c.plan.accepted && c.plan.units.length > 0 && !channels && <Button kind="main" onClick={() => void send({ type: "plan.accept", campaignId: id }, auto ? "Plan accepted. Writing starts by itself." : "Plan accepted.")}>{auto ? "Accept and start" : "Accept the plan"}</Button>}</div>}
      </Part>}
      {c.plan.accepted && <Part title="Generate" sub={todo.length ? `${todo.length} of ${c.plan.units.length} signals still need content. ${c.plan.units.length > 5 && !c.plan.sampled ? "Five samples come first, so you can check the direction." : ""}` : "Everything in this plan has been made."}>
        {c.plan.waiting && <p className="note" role="status">Writing starts by itself once it can. Now it is waiting: {c.plan.waiting}</p>}
        {run && <RunView run={run} />}
        {coming > 0 && <p role="status">Making {coming} {coming === 1 ? "picture" : "pictures"}. You can leave this page.</p>}
        {!coming && lost.length > 0 && <p role="status">{lost.length} {lost.length === 1 ? "picture" : "pictures"} didn't work. {[...new Set(lost.map((p) => p.error))].join(" ")}</p>}
        {edit && !coming && run?.status !== "running" && bare.length > 0 && ws.pictures !== "off" && <div className="actions"><Button onClick={() => void send({ type: "picture.make", variantIds: bare.slice(0, 200).map((v) => v.id) }, "Making them now.")}>Make {bare.length === 1 ? "a picture for the output" : `pictures for the ${bare.length} outputs`} without one</Button></div>}
        {edit && todo.length > 0 && run?.status !== "running" && <div className="actions">{!c.plan.sampled && c.plan.units.length > 5 ? <Button kind="main" onClick={() => void send({ type: "plan.generate", campaignId: id, scope: "samples" })}>Generate five samples</Button> : <Button kind="main" onClick={() => void send({ type: "plan.generate", campaignId: id, scope: "rest" })}>{c.plan.sampled ? "Generate the rest" : "Generate everything"}</Button>}</div>}
      </Part>}
      {importing && <ImportDialog campaignId={id} start={c.input} onClose={() => setImporting(false)} />}
    </>
  );
}
function RunView({ run }: { run: Records["run"] }) {
  const { state, link } = useWorkspace();
  const done = run.items.filter((i) => i.status !== "queued").length;
  const failed = run.items.filter((i) => i.status === "failed");
  const reasons = [...new Set(failed.map((i) => i.error).filter(Boolean))];
  const units = [...new Set(run.items.map((i) => i.unitId))];
  return (
    <div className="run">
      <progress value={done} max={run.items.length} aria-label="Generation progress" />
      <p role="status">{done - failed.length} of {run.items.length} made{run.status === "running" ? ". You can leave this page." : "."}{failed.length > 0 && ` ${failed.length} didn't work. ${reasons.join(" ")}`}</p>
      <div className="grid">{units.map((u) => <div key={u}><a href={link("pack", u)}>{state.unit[u]?.name}</a><span>{run.items.filter((i) => i.unitId === u).map((i) => <i key={i.channel} className={i.status} title={`${CHANNEL_NAME[i.channel]}: ${i.status}`} />)}</span></div>)}</div>
    </div>
  );
}
function ImportDialog({ campaignId, start, onClose }: { campaignId: string; start: string; onClose: () => void }) {
  const { send } = useWorkspace();
  const first: Source = /prompt/i.test(start) ? "prompts" : /account/i.test(start) ? "accounts" : /brief/i.test(start) ? "brief" : "ads";
  const [source, setSource] = useState<Source>(first);
  const [text, setText] = useState(SAMPLES[first]);
  const [platform, setPlatform] = useState("meta");
  const [result, setResult] = useState<{ added: number; merged: number; problems: string[] } | null>(null);
  return (
    <Dialog title="Add signals" onClose={onClose} wide>
      {result ? <><p><b>{result.added} added.</b> {result.merged > 0 && `${result.merged} were already here.`}</p>{result.problems.length > 0 && <ul>{result.problems.map((p) => <li key={p}>{p}</li>)}</ul>}<Button kind="main" onClick={onClose}>See the signals</Button></> : (
        <form onSubmit={async (e) => { e.preventDefault(); setResult((await send<typeof result>({ type: "signals.import", campaignId, source, platform, text })) ?? null); }}>
          <div className="pair"><Select label="What are you adding?" value={source} onChange={(e) => { const s = e.target.value as Source; setSource(s); if (Object.values(SAMPLES).includes(text)) setText(SAMPLES[s]); }}><option value="ads">Ad export</option><option value="prompts">AEO/GEO prompts</option><option value="accounts">Accounts or segments</option><option value="brief">A brief</option></Select>
            {source === "ads" && <Select label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value)}>{[["google", "Google Ads"], ["meta", "Meta"], ["tiktok", "TikTok"], ["x", "X"], ["chatgpt", "ChatGPT Ads"], ["xhs", "XHS"]].map(([v, n]) => <option key={v} value={v}>{n}</option>)}</Select>}</div>
          <FilePicker onText={setText} />
          <Area label="Or paste it here" rows={9} value={text} onChange={(e) => setText(e.target.value)} hint={{ ads: "The first row needs an ad group or ad set column. Commas or tabs both work.", prompts: "One prompt on each line, or a table with prompt and volume columns.", accounts: "The first row needs an account, company or segment column.", brief: "Lines such as Goal, Audience and Offer are picked up. You're asked about anything missing." }[source]} />
          <Button kind="main" type="submit" disabled={!text.trim()}>Add these</Button>
        </form>
      )}
    </Dialog>
  );
}
const FilePicker = ({ onText }: { onText: (t: string) => void }) => <Input label="Choose a CSV, TXT or MD file" type="file" accept=".csv,.tsv,.txt,.md" onChange={(e) => void e.target.files?.[0]?.text().then(onText)} />;
