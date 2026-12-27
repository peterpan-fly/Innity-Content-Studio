import { similarity } from "./checks.ts";
import { matchProduct } from "./compose.ts";
import type { Campaign, Context, Records, State } from "./types.ts";

type Unit = Records["unit"];

/** Small CSV reader: quoted cells, doubled quotes, commas, tabs or semicolons. */
export function parseCsv(text: string): string[][] {
  const first = text.split("\n", 1)[0] ?? "";
  const sep = ["\t", ",", ";"].find((s) => first.includes(s)) ?? ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some(Boolean)) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { row.push(cell.trim()); cell = ""; }
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  endRow();
  return rows;
}

/** Column names each platform uses in its export (SIG-01). */
const COLUMNS: Record<string, RegExp> = {
  campaign: /^campaign( name)?$|^计划/i,
  group: /^ad ?(group|set)( name)?$|^单元/i,
  ad: /^(ad name|ad)$|^创意/i,
  keyword: /^(keyword|search keyword|关键词)$/i,
  text: /^(headline.*|title|text|body|primary text|ad text|description.*|post text)$/i,
};

const detectLocale = (text: string, fallback: string) =>
  /\p{Script=Han}/u.test(text) ? "zh-Hans-MY" : /\b(untuk|yang|anak|mata|rambut|kulit|apa|bagaimana|adakah)\b/i.test(text) ? "ms-MY" : fallback;

function makeUnit(state: State, ctx: Context, campaign: Campaign, kind: Unit["kind"], name: string, rawText: string, extra: Partial<Unit> = {}): Unit {
  const lower = name.toLowerCase();
  return {
    id: ctx.newId("u"), workspaceId: ctx.workspaceId, campaignId: campaign.id, kind, name, rawText,
    locale: detectLocale(name, campaign.locale),
    intent: { summary: name, stage: /\b(vs|versus|compare|difference|or)\b|比较|区别/.test(lower) ? "compare" : /\b(what|how|why|can|is|are|does)\b|怎么|什么/.test(lower) ? "learn" : "buy" },
    status: "active", selected: true, productId: matchProduct(state, `${name} ${rawText}`).id, ...extra,
  };
}

export interface ImportResult {
  added: Unit[];
  merged: number;
  problems: string[];
}
const active = (state: State, campaign: Campaign) => Object.values(state.unit).filter((u) => u.campaignId === campaign.id && u.status === "active");

export function importAds(state: State, ctx: Context, campaign: Campaign, platform: string, text: string): ImportResult {
  const [head = [], ...rows] = parseCsv(text);
  const col = Object.fromEntries(Object.entries(COLUMNS).map(([k, re]) => [k, head.findIndex((h) => re.test(h))]));
  if (col.group! < 0) return { added: [], merged: 0, problems: ["There is no ad group or ad set column in the first row."] };
  const added: Unit[] = [];
  const problems: string[] = [];
  let merged = 0;
  const node = (kind: Unit["kind"], name: string, raw: string, parentId?: string) => {
    const existing = [...active(state, campaign), ...added].find((u) => u.kind === kind && u.name === name && u.parentId === parentId);
    if (existing) return { unit: existing, fresh: false };
    const unit = makeUnit(state, ctx, campaign, kind, name, raw, { parentId, selected: kind === "ad_group", externalRef: { platform, accountId: "imported", id: name } });
    added.push(unit);
    return { unit, fresh: true };
  };
  rows.forEach((r, i) => {
    const group = r[col.group!];
    if (!group) return void problems.push(`Row ${i + 2} has no ad group, so it was left out.`);
    const parent = col.campaign! >= 0 && r[col.campaign!] ? node("ad_campaign", r[col.campaign!]!, "").unit.id : undefined;
    const raw = (col.text! >= 0 && r[col.text!]) || group;
    const g = node("ad_group", group, raw, parent);
    if (!g.fresh) merged++;
    if (col.keyword! >= 0 && r[col.keyword!]) node("keyword", r[col.keyword!]!, r[col.keyword!]!, g.unit.id);
  });
  return { added, merged, problems };
}

export function importPrompts(state: State, ctx: Context, campaign: Campaign, text: string): ImportResult {
  const rows = parseCsv(text);
  const head = rows[0]?.map((h) => h.toLowerCase()) ?? [];
  const at = (n: string) => head.indexOf(n);
  const hasHeader = at("prompt") >= 0;
  const list = hasHeader ? rows.slice(1).map((r) => ({ name: r[at("prompt")] ?? "", volume: Number(r[at("volume")]) || undefined, engine: r[at("engine")] })) : text.split("\n").map((l) => ({ name: l.trim(), volume: undefined, engine: undefined }));
  const added: Unit[] = [];
  let merged = 0;
  for (const { name, volume, engine } of list) {
    if (!name) continue;
    const same = (u: Unit) => u.kind === "prompt" && u.name.toLowerCase() === name.toLowerCase();
    if (added.some(same) || active(state, campaign).some(same)) merged++;
    else added.push(makeUnit(state, ctx, campaign, "prompt", name, name, { volume, engine }));
  }
  return { added, merged, problems: added.length || merged ? [] : ["There were no prompts to import."] };
}

export function importAccounts(state: State, ctx: Context, campaign: Campaign, text: string): ImportResult {
  const [head = [], ...rows] = parseCsv(text);
  const name = head.findIndex((h) => /^(account|company|segment|name)$/i.test(h));
  if (name < 0) return { added: [], merged: 0, problems: ["There is no account, company, segment or name column in the first row."] };
  const problems: string[] = [];
  const added = rows.flatMap((r, i) => {
    if (!r[name]) { problems.push(`Row ${i + 2} has no name, so it was left out.`); return []; }
    return [makeUnit(state, ctx, campaign, "account", r[name]!, r.filter((_, j) => j !== name).join(". "))];
  });
  return { added, merged: 0, problems };
}

export function importBrief(state: State, ctx: Context, campaign: Campaign, text: string): ImportResult & { goal?: string; offer?: string; questions: Campaign["questions"] } {
  const field = (n: string) => text.match(new RegExp(`^\\s*(?:${n})\\s*[:：]\\s*(.+)$`, "im"))?.[1]?.trim();
  const goal = field("goal|objective");
  const audience = field("audience|target");
  const offer = field("offer|promotion");
  const product = matchProduct(state, text);
  const questions = [
    ...(audience ? [] : [{ field: "audience", question: "Who is this for?" }]),
    ...(offer ? [] : [{ field: "offer", question: "What should people be told to do, and where can they buy it?" }]),
  ];
  const added = product.angles.map((a) => makeUnit(state, ctx, campaign, "brief_angle", a.label, a.line, { audience, productId: product.id, locale: campaign.locale }));
  return { added, merged: 0, problems: [], goal, offer, questions };
}

const UNPROVABLE = /\b(cures?|treats?|prevents?|diabetes|cancer|covid|dengue|autism|myopia reversal|permanent)\b|治疗|治愈|预防/i;

/** Gives every prompt exactly one outcome, with the reason (AEO-02, AEO-03). */
export function decidePrompts(state: State, units: Unit[]): Unit[] {
  const done = Object.values(state.unit).filter((u) => u.kind === "prompt" && u.status === "active" && u.promptOutcome && !units.some((n) => n.id === u.id));
  const out: Unit[] = [];
  for (const u of units) {
    const others = [...done, ...out];
    const near = others
      .filter((o) => o.locale === u.locale)
      .map((o) => ({ o, s: similarity(o.name, u.name) }))
      .sort((a, b) => b.s - a.s)[0];
    const product = state.brand.brand!.products.find((p) => p.id === u.productId)!;
    const usedByParent = new Set(others.filter((o) => o.productId === u.productId && o.promptOutcome?.type === "own_page").flatMap(() => product.evidenceIds.slice(0, 2)));
    const unique = product.evidenceIds.filter((e) => !usedByParent.has(e)).length;
    const distinct = !near || near.s < 0.45;
    const gate = { distinct, uniqueEvidence: unique, indexingAllowed: false };
    const outcome: NonNullable<Unit["promptOutcome"]> = UNPROVABLE.test(u.name)
      ? { type: "rejected", reason: "Answering this would need a medical claim the brand can't support." }
      : !distinct
        ? { type: "section", reason: `Same question as “${near!.o.name}”, so it becomes a section there.`, targetPageId: near!.o.promptOutcome?.targetPageId ?? near!.o.id }
        : unique < 2
          ? { type: "offsite_only", reason: `Only ${unique} unused evidence ${unique === 1 ? "item" : "items"}. A page needs two.` }
          : { type: "own_page", reason: `A distinct question with ${unique} pieces of evidence behind it.` };
    out.push({ ...u, gate, similar: near && near.s >= 0.25 ? near.o.id : undefined, promptOutcome: outcome });
  }
  return out;
}
