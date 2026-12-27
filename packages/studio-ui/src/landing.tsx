import type { CSSProperties, ReactNode } from "react";
import type { Block, Theme } from "@ics/prototype";
import { MadePicture, ProductArt, type PictureUrl } from "./art.tsx";

export interface LandingProps {
  brandName: string;
  theme: Theme;
  headingFont?: string;
  blocks: Block[];
  answer?: boolean;
  updated?: string;
  /** Where a made picture is read from. The studio and public pages use different addresses. */
  pictureUrl?: PictureUrl;
  /** Marks the blocks this variant changed. */
  changed?: Set<string>;
  /** The landing page studio passes these to make the words and sections editable in place. */
  edit?: {
    /** How the words of one section are drawn. */
    forBlock: (block: Block) => (path: (string | number)[], value: string, label: string, long?: boolean) => ReactNode;
    selected: string | null;
    sectionTools: (block: Block, index: number) => ReactNode;
    itemTools: (block: Block, index: number, count: number) => ReactNode;
  };
}

/** A published page. Uses no hooks, so the server sends complete, readable HTML (PAGE-05). */
export function LandingPage({ brandName, theme, headingFont, blocks, answer, updated, pictureUrl, changed, edit }: LandingProps) {
  const style = { "--main": theme.main, "--deep": theme.deep, "--tint": theme.tint, "--accent": theme.accent, "--on": theme.onMain, "--head": headingFont ? `"${headingFont}"` : "inherit" } as CSSProperties;
  return (
    <div className={`lp ${answer ? "lp-answer" : ""}`} style={style}>
      <div className="lp-nav"><b>{brandName}</b><span>Products</span><span>Where to buy</span></div>
      {blocks.map((b, n) => <section key={b.id} id={`lp-${b.id}`} className={`lp-${b.type} ${changed?.has(b.id) ? "lp-changed" : ""} ${edit?.selected === b.id ? "lp-selected" : ""}`}>{edit?.selected === b.id && edit.sectionTools(b, n)}<BlockView block={b} theme={theme} brandName={brandName} answer={answer} updated={updated} pictureUrl={pictureUrl} edit={edit} /></section>)}
    </div>
  );
}

function BlockView({ block, theme, brandName, answer, updated, pictureUrl, edit }: { block: Block; theme: Theme; brandName: string; answer?: boolean; updated?: string; pictureUrl?: PictureUrl; edit?: LandingProps["edit"] }) {
  const { type, data: d } = block;
  const text = edit?.forBlock(block);
  const t = (k: "headline" | "subhead" | "title" | "text" | "cta", label: string, long?: boolean) => (text && d[k] !== undefined ? text([k], d[k], label, long) : d[k]);
  const it = (i: number, k: "title" | "text") => (text ? text(["items", i, k], items[i]![k], k === "title" ? `Point ${i + 1}` : `Text for point ${i + 1}`, k === "text") : items[i]![k]);
  const tools = (i: number) => edit?.itemTools(block, i, items.length);
  const items = d.items ?? [];
  switch (type) {
    case "hero":
      return (
        <>
          <div className="lp-words">
            <h1>{t("headline", "Headline")}</h1>
            <p>{t("subhead", "Introduction", true)}</p>
            {answer && updated && <small>Updated {updated}. This is general information, not medical advice.</small>}
            <span className="lp-btn">{t("cta", "Button")}</span>
          </div>
          {d.image ? <MadePicture image={d.image} url={pictureUrl} theme={theme} label={brandName} /> : <ProductArt theme={theme} label={brandName} />}
        </>
      );
    case "steps":
      return <><h2>{t("title", "Section title")}</h2><ol>{items.map((_, i) => <li key={i}><h3>{it(i, "title")}</h3><p>{it(i, "text")}</p>{tools(i)}</li>)}</ol></>;
    case "faq":
      return items.length ? <><h2>{t("title", "Section title")}</h2><dl>{items.map((_, i) => <div key={i}><dt>{it(i, "title")}</dt><dd>{it(i, "text")}{tools(i)}</dd></div>)}</dl></> : null;
    case "cta":
      return <><h2>{t("headline", "Headline")}</h2><span className="lp-btn">{t("cta", "Button")}</span></>;
    case "legal":
      return <p>{t("text", "Legal text", true)}</p>;
    default:
      return <><h2>{t("title", "Section title")}</h2><ul>{items.map((_, i) => <li key={i}><h3>{it(i, "title")}</h3><p>{it(i, "text")}</p>{tools(i)}</li>)}</ul></>;
  }
}
