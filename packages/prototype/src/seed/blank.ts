import { CLIENT_DEFAULTS, type ClientDefaults } from "@ics/schemas";
import { emptyState } from "../engine.ts";
import type { Block, Product, State } from "../types.ts";

/** Where a new client starts: a first profile from the website name, and no campaigns yet. */
export function blankState(w: { id: string; name: string; website: string; regulated?: boolean }, now: Date, start: ClientDefaults = CLIENT_DEFAULTS): State {
  const state = emptyState();
  const at = now.toISOString();
  const product: Product = {
    id: "main", name: w.name, description: `${w.name}, as described on the website.`, keywords: [w.name.toLowerCase()], evidenceIds: [],
    angles: [
      { label: "Say what it is", line: `Here is what ${w.name} does, in one line.`, hypothesis: "A plain description beats a slogan for a new brand." },
      { label: "Start with the need", line: `Looking for something like ${w.name}? Start here.`, hypothesis: "Naming the need earns the next sentence." },
      { label: "Make it easy", line: `Three steps, and ${w.name} is yours.`, hypothesis: "Small steps lower the effort people expect." },
    ],
    benefits: [{ title: "First benefit", text: "Add what matters most to your customers." }, { title: "Second benefit", text: "Add a second reason to choose you." }, { title: "Third benefit", text: "Add a third." }],
    steps: [{ title: "Choose", text: "Pick the product that fits." }, { title: "Buy", text: "Order online or in store." }, { title: "Enjoy", text: "Follow the instructions." }],
    xhs: { title: `认识一下 ${w.name}`, body: `想了解 ${w.name}？搜品牌名就能找到。` }, ms: { headline: `Kenali ${w.name}`, subhead: `${w.name}, seperti di laman web.` },
  };
  const block = (id: Block["type"], data: Block["data"], locked = false): Block => ({ id, type: id, locked, data });
  state.settings.settings = { id: "settings", bots: { search: true, ads: true, training: false }, weeklyIndexCap: start.weeklyIndexCap, timezone: start.timezone, evidenceMaxAgeDays: start.evidenceMaxAgeDays, minSessions: start.minSessions, minConversions: start.minConversions, xhsPerWeek: start.xhsPerWeek, consentRequired: true };
  if (start.internalCheck) state.workflow.workflow = { id: "workflow", internalCheck: true, ownerId: null, dueDays: null };
  state.brand.brand = {
    id: "brand", version: 1, name: w.name, website: w.website, tagline: `Welcome to ${w.name}`, tone: "Clear and friendly.", headingFont: "Figtree", products: [product], valueProps: [], competitors: [], bannedWords: [],
    disclaimer: "Add the legal text every page must show.", localeRules: {}, theme: { main: "#3451d1", deep: "#141d4d", tint: "#edf0fd", accent: "#ffc83d", onMain: "#ffffff", art: "plain" }, locked: [], crawledAt: "",
    adApproval: { required: w.regulated ?? false, label: "KKLIU", why: "Medicines and supplements need approval from the Medicine Advertisements Board." },
    history: [{ version: 1, at, by: "Content Studio", change: "Starting point, before the website is read" }],
  };
  state.base_page.base = {
    id: "base", name: `${w.name} page`, slug: "range", sourceUrl: w.website,
    blocks: [block("hero", { headline: w.name, subhead: product.description, cta: "Find out more" }), block("benefits", { title: "Why choose us", items: product.benefits }), block("steps", { title: "How it works", items: product.steps }), block("faq", { title: "Good to know", items: [] }), block("cta", { headline: `Find ${w.name} near you`, cta: "Find out more" }), block("legal", { text: "Add the legal text every page must show." }, true)],
  };
  state.connection.xhs = { id: "xhs", platform: "xhs", name: "XHS (Xiaohongshu)", status: "export_only", account: "", capabilities: ["Export only"] };
  for (const [id, name] of [["google", "Google Ads"], ["meta", "Meta (Facebook and Instagram)"], ["tiktok", "TikTok"], ["x", "X"]] as const)
    state.connection[id] = { id, platform: id, name, status: "not_connected", account: "", capabilities: ["Import ads", "Push paused ads", "Read results"] };
  return state;
}
