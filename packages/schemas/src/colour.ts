/** The colours a page needs. */
export interface ThemeColours {
  main: string;
  deep: string;
  tint: string;
  accent: string;
  onMain: string;
}

export type Rgb = [number, number, number];
export const hex = (c: Rgb) => `#${c.map((x) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0")).join("")}`;
export const COLOUR = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\([^)]*\)|hsla?\([^)]*\)/gi;

export function parseColour(text: string): Rgb | null {
  const t = text.trim().toLowerCase();
  if (t.startsWith("#")) {
    const h = t.slice(1);
    const full = h.length < 6 ? [...h.slice(0, 3)].map((x) => x + x).join("") : h.slice(0, 6);
    return /^[0-9a-f]{6}$/.test(full) ? [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as Rgb : null;
  }
  const n = (t.match(/-?[\d.]+%?/g) ?? []).map((x) => (x.endsWith("%") ? { v: parseFloat(x), pct: true } : { v: parseFloat(x), pct: false }));
  if (n.length < 3) return null;
  if (n[3] && (n[3].pct ? n[3].v / 100 : n[3].v) < 0.5) return null;
  if (t.startsWith("rgb")) return n.slice(0, 3).map((x) => (x.pct ? x.v * 2.55 : x.v)) as Rgb;
  if (t.startsWith("hsl")) {
    const [h, s, l] = [n[0]!.v, n[1]!.v / 100, n[2]!.v / 100];
    const f = (k0: number) => {
      const k = (k0 + h / 30) % 12;
      return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
    };
    return [f(0), f(8), f(4)];
  }
  return null;
}
const chroma = (c: Rgb) => Math.max(...c) - Math.min(...c);
/** Greys, near-whites and near-blacks are furniture, not a brand colour. */
export const isBrandLike = (c: Rgb) => chroma(c) > 45 && Math.max(...c) > 50;
export const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const mix = (a: Rgb, b: Rgb, t: number) => a.map((x, i) => x + (b[i]! - x) * t) as Rgb;
const luminance = (c: Rgb) => {
  const [r, g, b] = c.map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(parseColour(a)!), luminance(parseColour(b)!)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

/** Builds a full set of page colours from the one or two found, with readable text on each. */
export function themeFrom(look: { main: string | null; accent: string | null }): ThemeColours | null {
  if (!look.main) return null;
  const main = parseColour(look.main)!;
  let deep = mix(main, [10, 12, 24], 0.55);
  const tint = mix(main, [255, 255, 255], 0.92);
  while (contrast(hex(deep), hex(tint)) < 7) deep = mix(deep, [0, 0, 0], 0.2);
  const white = contrast(hex(main), "#ffffff");
  return { main: hex(main), deep: hex(deep), tint: hex(tint), accent: look.accent ?? hex(mix(main, [255, 255, 255], 0.55)), onMain: white >= 4.5 || white >= contrast(hex(main), hex(deep)) ? "#ffffff" : hex(deep) };
}

