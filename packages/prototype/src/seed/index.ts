import type { Evidence } from "@ics/schemas";
import { channelsFor, emptyState, livePage, makeVariant, packIdOf, refresh, run } from "../engine.ts";
import { decidePrompts } from "../import.ts";
import type { Command } from "../commands.ts";
import type { Context, Records, State } from "../types.ts";
import type { SeedBrand } from "./brands.ts";

import { PEOPLE } from "./people.ts";
import { cards, localDate } from "../work.ts";
import { seedProducts } from "./products.ts";

export { BRANDS } from "./brands.ts";
export * from "./people.ts";

const DAY = 86_400_000;
const all = ["view", "edit", "approve", "publish", "admin"] as const;

/** Builds one brand's workspace by running real commands, so the sample obeys the same rules. */
export function seedWorkspace(seed: SeedBrand, now: Date, people: { approver: { id: string; name: string }; maker: string }): State {
  let n = 0;
  const state: State = emptyState();
  const days = (d: number) => new Date(now.getTime() + d * DAY);
  const ctx = (at: Date): Context => ({
    workspaceId: seed.id, slug: seed.slug, now: at, creditsLeft: 1e9, suspended: false, needsVerifiedDomain: false,
    newId: (p) => `${p}${seed.slug.slice(0, 2)}${(++n).toString(36).padStart(3, "0")}`, actor: { ...people.approver, permissions: all },
  });
  let current = state;
  const act = (cmd: Command, at: Date) => (current = run(current, cmd, ctx(at)).state);

  state.settings.settings = {
    id: "settings", bots: { search: true, ads: true, training: false }, weeklyIndexCap: 10, timezone: "Asia/Kuala_Lumpur", evidenceMaxAgeDays: 180,
    minSessions: 1000, minConversions: 25, xhsPerWeek: 3, consentRequired: true,
  };
  state.brand.brand = {
    id: "brand", version: 3, name: seed.name, website: seed.website, ...seed.brand, locked: ["disclaimer"], crawledAt: days(-12).toISOString(),
    localeRules: { "en-MY": "British spelling. Ringgit as RM.", "ms-MY": "Use “anda”. Keep product names in English.", "zh-Hans-MY": "Simplified Chinese, Malaysian usage. Written fresh, never translated." },
    adApproval: { required: seed.regulated, label: "KKLIU", why: "Malaysia's Medicine Advertisements Board must approve this type of advert, and each post needs its own number." },
    history: [
      { version: 3, at: days(-12).toISOString(), by: people.maker, change: "Tightened the tone of voice" },
      { version: 2, at: days(-19).toISOString(), by: people.approver.name, change: "Added banned words" },
      { version: 1, at: days(-20).toISOString(), by: "Brand crawl", change: "First profile, from the website" },
    ],
  };
  // Champs is left unsorted, so the demo shows both states.
  if (seed.slug === "flavettes") state.brand.brand.products = state.brand.brand.products.map((p) => ({ ...p, kind: "supplement" }));
  for (const e of seed.evidence) {
    const { url, ageDays, ...rest } = e;
    state.evidence[e.id] = { ...rest, workspaceId: seed.id, sourceUrl: url, capturedAt: days(-(ageDays ?? 12)).toISOString(), approvedBy: people.approver.name } satisfies Evidence;
  }
  seed.notes.forEach((text, i) => (state.note[`n${i}`] = { id: `n${i}`, text, by: people.maker, at: days(-18 + i).toISOString() }));
  state.base_page.base = { id: "base", name: seed.base.name, slug: "range", sourceUrl: seed.website, blocks: structuredClone(seed.base.blocks) };

  const [ads, prompts] = seed.campaigns;
  for (const c of seed.campaigns) {
    const units = c.units.map((u): Records["unit"] => ({
      id: u.id, workspaceId: seed.id, campaignId: c.id, kind: u.kind, name: u.name, rawText: u.text ?? u.name, locale: u.locale ?? "en-MY", productId: u.product, brief: u.brief, volume: u.volume,
      parentId: u.kind === "ad_group" ? `${c.id}p` : undefined, externalRef: c.platform ? { platform: c.platform, accountId: "sample", id: u.id } : undefined,
      intent: { summary: u.name, stage: u.kind === "prompt" ? "learn" : "buy" }, status: "active", selected: true,
    }));
    if (c.platform)
      state.unit[`${c.id}p`] = { ...units[0]!, id: `${c.id}p`, kind: "ad_campaign", name: `${c.name} (${c.platform})`, rawText: c.goal, parentId: undefined, selected: false, brief: undefined, externalRef: { platform: c.platform, accountId: "sample", id: `${c.id}p` } };
    for (const u of c === prompts ? decidePrompts(state, units) : units) state.unit[u.id] = u;
    state.campaign[c.id] = {
      id: c.id, name: c.name, goal: c.goal, input: c.input, basePageId: "base", locale: "en-MY", channels: c.channels, offer: c.offer, questions: [], createdAt: days(-14).toISOString(),
      plan: { accepted: true, sampled: true, merges: [], units: Object.values(state.unit).filter((u) => u.campaignId === c.id && u.selected && u.promptOutcome?.type !== "rejected").map((u) => u.id) },
    };
  }
  // Everything is generated except the last campaign, which waits at the plan step.
  const planned = seed.campaigns.length > 2 ? seed.campaigns.at(-1)! : undefined;
  if (planned) Object.assign(state.campaign[planned.id]!.plan, { accepted: false, sampled: false });
  const answered = prompts!.units.filter((u) => state.unit[u.id]!.promptOutcome!.type === "own_page").map((u) => u.id);
  for (const id of answered.slice(0, 2)) state.unit[id]!.gate!.indexingAllowed = true;
  for (const c of seed.campaigns) {
    if (c === planned) continue;
    for (const u of c.units) {
      const outcome = state.unit[u.id]!.promptOutcome?.type;
      if (outcome === "rejected") continue;
      for (const channel of channelsFor(state.unit[u.id], c.channels)) {
        for (let slot = 0; slot < (channel.endsWith("_ads") && channel !== "tiktok_ads" ? 3 : 1); slot++) makeVariant(state, ctx(days(-10)), state.campaign[c.id]!, state.unit[u.id]!, channel, slot);
      }
    }
  }
  current = state;

  // Work in every stage: two packs live, one approved, the rest waiting for review.
  const of = (unitId: string) => Object.values(current.variant).filter((v) => v.packId === packIdOf(unitId));
  const approve = (unitId: string, at: Date) => {
    act({ type: "variant.approve", items: of(unitId).map((v) => ({ variantId: v.id, contentHash: v.contentHash })) }, at);
    if (seed.regulated) for (const v of of(unitId)) if (v.status === "approved") act({ type: "variant.regulatory", variantId: v.id, value: `KKLIU 0000/${at.getFullYear()}` }, at);
  };
  const english = ads!.units.filter((u) => !u.locale).map((u) => u.id);
  const [first, second] = english;
  const fourth = english.at(-1);
  const third = english[2] === fourth ? undefined : english[2];
  for (const [unitId, ago] of [[first, -9], [second, -8], [answered[0], -7]] as const) {
    if (!unitId) continue;
    approve(unitId, days(ago));
    const page = of(unitId).find((v) => v.channel === "landing_page");
    if (page?.status === "approved") act({ type: "page.publish", variantId: page.id }, days(ago));
  }
  if (third) approve(third, days(-1));
  for (const [i, v] of [first, second].flatMap((id) => (id ? of(id) : [])).filter((v) => v.content.type === "post").entries()) {
    const when = new Date(days(i - 1).setUTCHours(i % 2 ? 4 : 12, 0, 0, 0));
    act({ type: "post.schedule", variantId: v.id, at: when.toISOString() }, days(-2));
    if (when < now) act({ type: "post.mark", variantId: v.id, status: "published" }, when);
  }
  // Problems a reviewer should catch, planted on purpose.
  const hero = fourth && of(fourth).find((v) => v.channel === "landing_page");
  if (hero) {
    act({ type: "variant.edit", variantId: hero.id, path: ["blocks", "hero", "subhead"], value: `Malaysia's No. 1 choice, trusted by 50,000 customers.` }, days(-1));
    act({ type: "variant.comment", variantId: hero.id, text: "Where does this number come from? We can't approve it without a source." }, days(-0.5));
  }
  const post = fourth && of(fourth).find((v) => v.content.type === "post" && v.channel !== "xhs");
  if (post) act({ type: "variant.edit", variantId: post.id, path: ["disclosure", "commercial"], value: false }, days(-1));
  if (post) {
    const v = current.variant[post.id]!;
    if (v.content.type === "post") v.content.disclosure.commercial = null;
    refresh(current, v, now);
  }

  // Work with owners and dates. One pack is late, so the dashboard has something to show.
  const makerId = PEOPLE.find((p) => p.name === people.maker)?.id ?? null;
  const team = cards(current).filter((x) => x.step !== "out");
  team.forEach(({ unitId, step }, i) => {
    if (i % 4 === 3) return;
    current.task[unitId] = { id: unitId, assigneeId: step === "approve" || step === "check" ? (i % 2 ? makerId : people.approver.id) : makerId, due: localDate(days([-1, 2, 4][i % 3]!)), priority: i === 0 ? "high" : "normal" };
  });
  current.workflow.workflow = { id: "workflow", internalCheck: seed.slug === "champs", ownerId: makerId, dueDays: 5 };
  if (seed.slug === "champs") {
    const waiting = Object.values(current.variant).filter((v) => v.status === "needs_review" && !v.issues.some((i) => i.severity === "block"));
    const passed = new Set([...new Set(waiting.map((v) => v.packId))].slice(0, 3));
    act({ type: "workflow.check", items: waiting.filter((v) => passed.has(v.packId)).map((v) => ({ variantId: v.id, contentHash: v.contentHash })) }, days(-1));
    for (const v of Object.values(current.variant)) if (v.checked) v.checked.by = people.maker;
  }
  // One output that didn't get written, to try again from the dashboard.
  if (seed.slug === "flavettes") {
    const lost = Object.values(current.variant).filter((v) => v.status === "needs_review" && v.content.type === "post").at(-1);
    if (lost) {
      delete current.variant[lost.id];
      current.run.r0 = { id: "r0", campaignId: lost.campaignId, scope: "rest", status: "done", startedAt: days(-1).toISOString(), items: [{ unitId: lost.signalUnitId, channel: lost.channel, status: "failed", error: "The writer didn't answer in time." }] };
    }
  }

  // Simulated results. The numbers are made up and the screens say so.
  const visits = [[1840, 61, 1865, 88], [1520, 57, 1498, 59], [410, 11, 402, 15]];
  [first, second, answered[0]].forEach((unitId, i) => {
    const page = unitId && livePage(current, packIdOf(unitId));
    if (!page) return;
    const [bs, bc, vs, vc] = visits[i]! as [number, number, number, number];
    const daily = Array.from({ length: 9 - i }, (_, d) => {
      const wave = 1 + 0.35 * Math.sin(d * 1.7 + i + seed.name.length);
      return { date: days(d - 9 + i).toISOString().slice(0, 10), base: +((bc / bs) * 100 * wave).toFixed(2), variant: +((vc / vs) * 100 * (1 + 0.3 * Math.sin(d * 1.3 + i))).toFixed(2) };
    });
    const id = page.variantId;
    current.result[id] = { id, variantId: id, base: { sessions: bs, conversions: bc }, variant: { sessions: vs, conversions: vc }, platformConversions: Math.round(vc * 1.4), daily };
  });
  for (const u of prompts!.units) if (current.unit[u.id]!.promptOutcome!.type !== "rejected") for (let i = 0; i < 6; i++) act({ type: "visibility.sample", unitId: u.id }, days(-6 + i));

  const c = (id: string, platform: string, name: string, status: Records["connection"]["status"], account: string, capabilities: string[]) => (current.connection[id] = { id, platform, name, status, account, capabilities });
  const push = ["Import ads", "Push paused ads", "Read results"];
  c("google", "google", "Google Ads", ads!.platform === "google" ? "connected" : "not_connected", "Sample account 123-456-7890", push);
  c("meta", "meta", "Meta (Facebook and Instagram)", ads!.platform === "meta" ? "connected" : "not_connected", `${seed.name} Malaysia`, [...push, "Publish posts"]);
  c("tiktok", "tiktok", "TikTok", ads!.platform === "tiktok" ? "expired" : "not_connected", `@${seed.slug}.my`, [...push, "Publish posts"]);
  c("x", "x", "X", "not_connected", `@${seed.slug}my`, [...push, "Publish posts"]);
  c("chatgpt", "chatgpt", "ChatGPT Ads", "not_connected", "", push);
  c("linkedin", "linkedin", "LinkedIn", "not_connected", "", ["Publish posts"]);
  c("threads", "threads", "Threads", "not_connected", "", ["Publish posts"]);
  c("xhs", "xhs", "XHS (Xiaohongshu)", "export_only", "", ["Export only"]);
  current.domain.d1 = { id: "d1", host: `go.${seed.slug}.example`, status: seed.mode === "managed" ? "verified" : "pending", token: "ics-verify=sample" };
  current.suggestion.s1 = { id: "s1", text: `Write “${seed.name}” with a capital letter, never in all caps.`, reason: "Reviewers made this edit three times.", status: "open" };
  current.token.t1 = { id: "t1", name: "Reporting agent", scopes: ["results:read", "variants:read"], createdAt: days(-6).toISOString(), lastUsed: days(-0.2).toISOString(), revoked: false };
  current.webhook.w1 = { id: "w1", url: "https://hooks.example.com/content-studio", events: ["variant.approved", "page.published"], lastDelivery: days(-0.4).toISOString() };
  seedProducts(seed, () => current, act, days);
  return current;
}
