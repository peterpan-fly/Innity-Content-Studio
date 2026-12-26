import type { CSSProperties } from "react";
import type { Block, Theme } from "@ics/prototype";
import { ProductArt } from "./art.tsx";

export interface LandingProps {
  brandName: string;
  theme: Theme;
  headingFont?: string;
  blocks: Block[];
  answer?: boolean;
  updated?: string;
  /** Marks the blocks this variant changed. */
  changed?: Set<string>;
}

/** A published page. Uses no hooks, so the server sends complete, readable HTML (PAGE-05). */
export function LandingPage({ brandName, theme, headingFont, blocks, answer, updated, changed }: LandingProps) {
  const style = { "--main": theme.main, "--deep": theme.deep, "--tint": theme.tint, "--accent": theme.accent, "--on": theme.onMain, "--head": headingFont ? `"${headingFont}"` : "inherit" } as CSSProperties;
  return (
    <div className={`lp ${answer ? "lp-answer" : ""}`} style={style}>
      <div className="lp-nav"><b>{brandName}</b><span>Products</span><span>Where to buy</span></div>
      {blocks.map((b) => <section key={b.id} id={`lp-${b.id}`} className={`lp-${b.type} ${changed?.has(b.id) ? "lp-changed" : ""}`}><BlockView block={b} theme={theme} brandName={brandName} answer={answer} updated={updated} /></section>)}
    </div>
  );
}

function BlockView({ block: { type, data: d }, theme, brandName, answer, updated }: { block: Block; theme: Theme; brandName: string; answer?: boolean; updated?: string }) {
  const items = d.items ?? [];
  switch (type) {
    case "hero":
      return (
        <>
          <div className="lp-words">
            <h1>{d.headline}</h1>
            <p>{d.subhead}</p>
            {answer && updated && <small>Updated {updated}. This is general information, not medical advice.</small>}
            <span className="lp-btn">{d.cta}</span>
          </div>
          <ProductArt theme={theme} label={brandName} />
        </>
      );
    case "steps":
      return <><h2>{d.title}</h2><ol>{items.map((i) => <li key={i.title}><h3>{i.title}</h3><p>{i.text}</p></li>)}</ol></>;
    case "faq":
      return items.length ? <><h2>{d.title}</h2><dl>{items.map((i) => <div key={i.title}><dt>{i.title}</dt><dd>{i.text}</dd></div>)}</dl></> : null;
    case "cta":
      return <><h2>{d.headline}</h2><span className="lp-btn">{d.cta}</span></>;
    case "legal":
      return <p>{d.text}</p>;
    default:
      return <><h2>{d.title}</h2><ul>{items.map((i) => <li key={i.title}><h3>{i.title}</h3><p>{i.text}</p></li>)}</ul></>;
  }
}
