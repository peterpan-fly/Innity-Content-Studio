import type { Records, Theme } from "@ics/prototype";
import { mergeBlocks } from "@ics/prototype";
import { ProductArt } from "./art.tsx";
import { LandingPage } from "./landing.tsx";
import { useWorkspace } from "./store.tsx";
import { day } from "./ui.tsx";

type V = Records["variant"];
const one = (x: string | string[] | undefined) => (Array.isArray(x) ? x[0] : x) ?? "";

export function PagePreview({ variant, showChanges }: { variant: V; showChanges?: boolean }) {
  const { state, brand } = useWorkspace();
  if (variant.content.type !== "page") return null;
  const base = state.base_page[variant.content.basePageId];
  if (!base) return null;
  return <LandingPage brandName={brand.name} theme={brand.theme} headingFont={brand.headingFont} blocks={mergeBlocks(base, variant.content.blocks)} answer={variant.content.purpose === "answer"} updated={day(variant.updatedAt)} changed={showChanges ? new Set(Object.keys(variant.content.blocks)) : undefined} />;
}
const Creative = ({ theme: t, text, name, tall, font }: { theme: Theme; text: string; name: string; tall?: boolean; font: string }) => (
  <div className={`creative ${tall ? "tall" : ""}`} style={{ background: t.main, color: t.onMain }}><b style={{ fontFamily: `"${font}", sans-serif` }}>{text}</b><ProductArt theme={t} label={name} /><i>{name}</i></div>
);

/** Shows a variant roughly as people will meet it on that platform. */
export function Mock({ variant: v }: { variant: V }) {
  const { brand, state } = useWorkspace();
  const c = v.content;
  const t = brand.theme;
  const pic = (text: string, tall = false) => <Creative theme={t} text={text} name={brand.name} tall={tall} font={brand.headingFont} />;
  const who = (sub: string) => <div className="who"><span style={{ background: t.main, color: t.onMain }}>{brand.name[0]}</span><div><b>{brand.name}</b><small>{sub}</small></div></div>;
  const headline = state.unit[v.signalUnitId]?.brief?.headline;

  if (c.type === "page") return <div className="mini" inert aria-hidden="true"><PagePreview variant={v} /></div>;
  if (c.type === "video_script") {
    const start = (n: number) => c.scenes.slice(0, n).reduce((sum, s) => sum + s.seconds, 0);
    return (
      <div className="mock video">
        <div className="frames">{c.scenes.map((s, i) => <figure key={i} style={{ background: i % 2 ? t.deep : t.main, color: i % 2 ? "#fff" : t.onMain }}><b>{s.onScreen}</b><small>{start(i)}–{start(i + 1)}s</small></figure>)}</div>
        <p>{c.caption}</p>
      </div>
    );
  }
  if (c.type === "ad") {
    const f = c.fields;
    switch (v.channel) {
      case "google_ads":
        return <div className="mock google"><small>Sponsored · {brand.name.toLowerCase()}.example{c.destination}</small><h4>{[f.headlines].flat().slice(0, 2).join(" | ")}</h4><p>{[f.descriptions].flat().join(" ")}</p></div>;
      case "chatgpt_ads":
        return <div className="mock chat"><p className="ask">{one(f.contextHint).replace("People asking: ", "")}</p><div><small>Sponsored</small><b>{one(f.title)}</b><p>{one(f.body)}</p></div></div>;
      case "xhs_ads":
        return <div className="mock xhs">{pic(one(f.title), true)}<h4>{one(f.title)}</h4><p className="clamp">{one(f.body)}</p></div>;
      case "x_ads":
        return <div className="mock">{who("Ad")}<p className="pre">{one(f.text)}</p>{pic(one(f.cardTitle))}<div className="linkrow"><span>{one(f.cardTitle)}</span></div></div>;
      default:
        return <div className="mock">{who("Sponsored")}<p>{one(f.primaryText)}</p>{pic(headline ?? one(f.headline))}<div className="linkrow"><div><b>{one(f.headline)}</b><small>{one(f.description)}</small></div><span className="fake">Learn more</span></div></div>;
    }
  }
  if (v.channel === "xhs") return <div className="mock xhs" lang="zh-Hans">{pic(c.title ?? "", true)}<h4>{c.title}</h4><p className="pre">{c.caption}</p><p className="hash">{c.hashtags.join(" ")}</p></div>;
  if (c.format === "carousel")
    return <div className="mock">{who("Carousel")}<div className="slides" tabIndex={0} role="group" aria-label="Carousel slides">{(c.slides ?? []).map((s, i) => <div key={i} style={i === 0 ? { background: t.main, color: t.onMain } : i % 2 ? { background: t.tint, color: t.deep } : { background: t.accent, color: t.deep }}><b style={{ fontFamily: `"${brand.headingFont}", sans-serif` }}>{s}</b>{i === 0 && <ProductArt theme={t} label={brand.name} />}</div>)}</div><p className="pre">{c.caption}</p><p className="hash">{c.hashtags.join(" ")}</p></div>;
  return <div className="mock">{who("Just now")}<p className="pre">{c.caption}</p>{c.hashtags.length > 0 && <p className="hash">{c.hashtags.join(" ")}</p>}{v.channel !== "x" && pic(headline ?? brand.tagline)}</div>;
}
