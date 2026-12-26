import { useState } from "react";
import type { PromptOutcomeType } from "@ics/schemas";
import { useWorkspace } from "../store.tsx";
import { Button, Check, Dialog, Empty, Head, Input, LOCALE, Part, Select, Table, Tag } from "../ui.tsx";

const OUTCOME: Record<PromptOutcomeType, [string, string]> = {
  own_page: ["Own page", "A distinct question with enough evidence"], section: ["Section", "Answered inside a stronger page"], offsite_only: ["Posts and ads only", "Not enough evidence for a page"],
  existing_page: ["Existing page", "The site already answers it"], rejected: ["Left out", "Unsafe, off brand or can't be proven"],
};
export function Prompts() {
  const { state, link, can, send } = useWorkspace();
  const [open, setOpen] = useState<string | null>(null);
  const prompts = Object.values(state.unit).filter((u) => u.kind === "prompt" && u.status === "active");
  const s = state.settings.settings!;
  const u = open ? state.unit[open] : undefined;
  const [now] = useState(() => Date.now());
  const recent = Object.values(state.published).filter((p) => p.indexing === "index" && !p.fallback && now - new Date(p.publishedAt).getTime() < 7 * 86_400_000).length;
  const admin = can("admin");
  const bot = (k: "search" | "ads" | "training", label: string) => <Check checked={s.bots[k]} disabled={!admin} onChange={() => void send({ type: "settings.update", changes: { bots: { [k]: !s.bots[k] } } }, "Crawler settings saved.")} label={label} />;
  const robots = [["OAI-SearchBot", s.bots.search], ["Googlebot", s.bots.search], ["OAI-AdsBot", s.bots.ads], ["AdsBot-Google", s.bots.ads], ["GPTBot", s.bots.training]].map(([b, on]) => `User-agent: ${b}\n${on ? "Allow" : "Disallow"}: /`).join("\n\n");
  return (
    <>
      <Head title="Prompts" sub="Every question people ask AI gets one outcome. Not every question deserves its own page." />
      {prompts.length ? <>
        <div className="outcomes">{(Object.keys(OUTCOME) as PromptOutcomeType[]).map((k) => { const n = prompts.filter((p) => p.promptOutcome?.type === k).length; return n > 0 && <div key={k} className={k} style={{ flexGrow: n }}><b>{n}</b><span>{OUTCOME[k][0]}</span></div>; })}</div>
        <Table head={["Question", "Searches a month", "Outcome", "Why", ""]} rows={prompts.sort((a, b) => (b.volume ?? 0) - (a.volume ?? 0)).slice(0, 300).map((p) => ({ key: p.id, cells: [<><b>{p.name}</b><br /><small>{LOCALE[p.locale] ?? p.locale}</small></>, p.volume?.toLocaleString() ?? "Unknown", <Tag key="t" tone={p.promptOutcome?.type === "own_page" ? "good" : p.promptOutcome?.type === "rejected" ? "bad" : "idle"}>{OUTCOME[p.promptOutcome!.type][0]}</Tag>, p.promptOutcome!.reason, <Button key="o" onClick={() => setOpen(p.id)}>Open</Button>] }))} />
      </> : <Empty title="No prompts yet"><p>Add a campaign that starts from AEO/GEO prompts.</p><a className="btn main" href={link("campaigns")}>Open campaigns</a></Empty>}
      <div className="cols">
        <Part title="Indexing pace" sub={`${recent} of ${s.weeklyIndexCap} new indexed pages used in the last 7 days.`}><progress value={recent} max={Math.max(1, s.weeklyIndexCap)} aria-label="Indexed pages used" /><form className="inline" onSubmit={(e) => { e.preventDefault(); void send({ type: "settings.update", changes: { weeklyIndexCap: Number(new FormData(e.currentTarget).get("cap")) } }, "Saved."); }}><Input label="New indexed pages a week" name="cap" type="number" min={0} max={100} defaultValue={s.weeklyIndexCap} disabled={!admin} /><Button type="submit" disabled={!admin}>Save</Button></form></Part>
        <Part title="AI and search crawlers">{bot("search", "Search answers: Google and ChatGPT search")}{bot("ads", "Ad checks: Google and ChatGPT ad review")}{bot("training", "Training: GPTBot may use pages to train models")}<details><summary>robots.txt</summary><pre>{robots}</pre></details></Part>
      </div>
      {u && <Dialog title={u.name} onClose={() => setOpen(null)}>
        <p>{u.promptOutcome!.reason}</p>
        <ul className="list"><li><b>{u.gate?.distinct ? "Different from every other question" : "Close to another question"}</b>{u.similar && <span>Nearest: {state.unit[u.similar]?.name}</span>}</li><li><b>{u.gate?.uniqueEvidence ?? 0} unused pieces of evidence</b><span>An own page needs two.</span></li><li><b>{u.gate?.indexingAllowed ? "Indexing is allowed" : "Indexing isn't allowed yet"}</b><span>An approver decides this, page by page.</span></li></ul>
        {can("edit") && <Select label="Outcome" value={u.promptOutcome!.type} onChange={(e) => void send({ type: "prompt.set_outcome", unitId: u.id, outcome: e.target.value as PromptOutcomeType }, "Outcome changed.")}>{(Object.keys(OUTCOME) as PromptOutcomeType[]).map((k) => <option key={k} value={k}>{OUTCOME[k][0]}: {OUTCOME[k][1]}</option>)}</Select>}
        <div className="actions">{can("approve") && u.promptOutcome!.type === "own_page" && <Button onClick={() => void send({ type: "prompt.allow_indexing", unitId: u.id, allowed: !u.gate?.indexingAllowed }, u.gate?.indexingAllowed ? "Hidden from search again." : "Allowed. The page needs a fresh approval.")}>{u.gate?.indexingAllowed ? "Stop indexing" : "Allow indexing"}</Button>}{Object.values(state.variant).some((v) => v.signalUnitId === u.id) && <a className="btn main" href={link("pack", u.id)}>Open the pack</a>}</div>
      </Dialog>}
    </>
  );
}
