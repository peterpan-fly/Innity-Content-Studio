import type { HTMLElement } from "node-html-parser";
import { COLOUR, distance, hex, isBrandLike, parseColour } from "@ics/schemas";

/** What the website looks like, worked out in code from its styles, never guessed by a model. */
export interface Look {
  main: string | null;
  accent: string | null;
  headingFont: string | null;
  logoUrl: string | null;
  button: { background: string; color: string | null; radius: string | null } | null;
}
interface Rule { selector: string; body: string }
const rulesIn = (css: string): Rule[] =>
  [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1]!.trim(), body: m[2]! }));
const declared = (body: string, property: string) => body.match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`, "i"))?.[1]?.replace(/!important/i, "").trim();

const GENERIC = /^(?:inherit|initial|unset|serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[\w-]+|-apple-system|blinkmacsystemfont|segoe ui|arial|helvetica|helvetica neue|times new roman|.*(?:icon|awesome|emoji|symbol).*)$/i;

export function readLook(root: HTMLElement, css: string, pageUrl: string): Look {
  const rules = rulesIn(css);
  const vars = new Map<string, string>();
  for (const r of rules) for (const m of r.body.matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)) if (!vars.has(m[1]!)) vars.set(m[1]!, m[2]!.trim());
  const resolve = (value: string, depth = 0): string => (depth > 5 ? value : value.replace(/var\(\s*(--[\w-]+)\s*(?:,([^()]*))?\)/g, (_, name: string, other?: string) => resolve(vars.get(name) ?? other ?? "", depth + 1)));

  // Votes for each colour. A named brand colour or a button says more than a passing mention.
  const votes = new Map<string, number>();
  const vote = (value: string | undefined, weight: number) => {
    for (const m of resolve(value ?? "").match(COLOUR) ?? []) {
      const c = parseColour(m);
      if (c && isBrandLike(c)) votes.set(hex(c), (votes.get(hex(c)) ?? 0) + weight);
    }
  };
  for (const [name, value] of vars) if (/^--(?:[\w]+-)?(?:primary|brand|main|theme)(?:-colou?r)?$/i.test(name)) vote(value, 40);
  vote(root.querySelector('meta[name="theme-color"]')?.getAttribute("content"), 25);
  const isButton = /(?:^|[\s,.])(?:button|btn|cta)(?![\w])|\[type=.?submit/i;
  let button: Look["button"] = null;
  for (const r of rules) {
    const background = declared(r.body, "background-color") ?? declared(r.body, "background");
    if (isButton.test(r.selector) && !/:(?:hover|focus|active|disabled)|secondary|outline/i.test(r.selector)) {
      vote(background, 15);
      const c = parseColour(resolve(background ?? "").match(COLOUR)?.[0] ?? "");
      if (!button && c) button = { background: hex(c), color: ((x) => x && hex(x))(parseColour(resolve(declared(r.body, "color") ?? ""))) || null, radius: resolve(declared(r.body, "border-radius") ?? "").match(/^[\d.]+(?:px|rem|em|%)?/)?.[0] ?? null };
    } else vote(background, /header|nav|hero|banner/i.test(r.selector) ? 6 : 2);
    vote(declared(r.body, "color"), 1);
  }
  for (const el of root.querySelectorAll("[style]")) vote(el.getAttribute("style"), 2);
  const ranked = [...votes].sort((a, b) => b[1] - a[1]).map(([c]) => c);
  const main = ranked[0] ?? null;
  const accent = main ? (ranked.find((c) => distance(parseColour(c)!, parseColour(main)!) > 110) ?? null) : null;

  const fontOf = (value: string | undefined) => resolve(value ?? "").split(",").map((f) => f.replace(/["']/g, "").trim()).find((f) => f && !GENERIC.test(f) && /^[\w -]{2,40}$/.test(f)) ?? null;
  const fonts = (test: RegExp) => rules.filter((r) => r.selector.split(",").some((s) => test.test(s.trim()))).map((r) => fontOf(declared(r.body, "font-family") ?? declared(r.body, "font")?.replace(/^.*?\d(?:px|rem|em|%|vw)?(?:\/[\d.]+\w*)?\s+/, ""))).find(Boolean) ?? null;
  const headingFont = fonts(/^(?:[\w.#-]+ )*h[12]$/i) ?? fonts(/head(?:ing|line)|title/i) ?? fontOf([...vars].find(([n]) => /font.*(?:head|display|title)|(?:head|display|title).*font/i.test(n))?.[1]) ?? fonts(/^(?:body|html|:root|\*)$/i);
  return { main, accent, headingFont, logoUrl: logoOf(root, pageUrl), button };
}

function logoOf(root: HTMLElement, pageUrl: string): string | null {
  const images = root.querySelectorAll("img");
  const about = (e: HTMLElement) => ["class", "id", "alt", "src"].map((a) => e.getAttribute(a) ?? "").join(" ");
  const parents = (e: HTMLElement) => { const out: string[] = []; for (let p = e.parentNode as HTMLElement | null; p && out.length < 5; p = p.parentNode as HTMLElement | null) out.push(`${p.tagName ?? ""} ${p.getAttribute?.("class") ?? ""} ${p.getAttribute?.("id") ?? ""}`); return out.join(" "); };
  const scored = images.map((e, i) => ({ e, s: (/logo/i.test(about(e)) ? 4 : 0) + (/logo|brand/i.test(parents(e)) ? 2 : 0) + (/header|\bnav/i.test(parents(e)) ? 2 : 0) - (/footer|partner|client|award|payment/i.test(`${parents(e)} ${about(e)}`) ? 4 : 0) - i / 1000 })).sort((a, b) => b.s - a.s);
  const best = scored[0] && scored[0].s >= 3.5 ? scored[0].e : null;
  const source = best?.getAttribute("src") || best?.getAttribute("data-src") || root.querySelector('meta[property="og:logo"]')?.getAttribute("content") || root.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href");
  if (!source || source.startsWith("data:")) return null;
  try {
    const url = new URL(source, pageUrl);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
