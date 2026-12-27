import type { CreativeDesign } from "@ics/schemas";
import type { ReactNode } from "react";
import { DESIGN, mergeBlocks, pictureShape, type Records, type Theme } from "@ics/prototype";
import { MadePicture, ProductArt, type PictureUrl } from "./art.tsx";
import { plainText, type TextSlot } from "./edit.tsx";
import { LandingPage } from "./landing.tsx";
import { useWorkspace } from "./store.tsx";
import { day } from "./ui.tsx";

type V = Records["variant"];
export type Ratio = "square" | "portrait" | "story" | "wide";
const one = (x: string | string[] | undefined) => (Array.isArray(x) ? x[0] : x) ?? "";

export function PagePreview({ variant, showChanges }: { variant: V; showChanges?: boolean }) {
  const { state, brand, pictureUrl } = useWorkspace();
  if (variant.content.type !== "page") return null;
  const base = state.base_page[variant.content.basePageId];
  if (!base) return null;
  return <LandingPage brandName={brand.name} theme={brand.theme} headingFont={brand.headingFont} blocks={mergeBlocks(base, variant.content.blocks)} answer={variant.content.purpose === "answer"} updated={day(variant.updatedAt)} pictureUrl={pictureUrl} changed={showChanges ? new Set(Object.keys(variant.content.blocks)) : undefined} />;
}
/** The brand's colour pairs. Words always keep enough contrast with what is behind them. */
export const paint = (t: Theme, background: NonNullable<CreativeDesign["background"]>) =>
  ({ main: { background: t.main, color: t.onMain }, deep: { background: t.deep, color: "#fff" }, tint: { background: t.tint, color: t.deep }, accent: { background: t.accent, color: t.deep } })[background];

function Creative({ theme, words, name, ratio, font, design, url }: { theme: Theme; words: ReactNode; name: string; ratio: Ratio; font: string; design?: CreativeDesign; url?: PictureUrl }) {
  const d = { ...DESIGN, ...design };
  // Words keep a plain brand colour behind them, so they stay readable on any photograph.
  if (d.picture && d.image) return <div className={`creative with-photo ${ratio} at-${d.layout}`} style={paint(theme, d.background)}><MadePicture image={d.image} url={url} theme={theme} label={name} /><b style={{ ...paint(theme, d.background), fontFamily: `"${font}", sans-serif` }}>{words}</b><i style={paint(theme, d.background)}>{name}</i></div>;
  return <div className={`creative ${ratio} at-${d.layout}`} style={paint(theme, d.background)}><b style={{ fontFamily: `"${font}", sans-serif` }}>{words}</b>{d.picture && <ProductArt theme={theme} label={name} />}<i>{name}</i></div>;
}

/** The words on a picture until somebody writes their own. */
export function pictureText(state: ReturnType<typeof useWorkspace>["state"], v: V): string {
  const c = v.content;
  const headline = state.unit[v.signalUnitId]?.brief?.headline;
  if (c.type === "ad") return c.design?.text ?? (v.channel === "xhs_ads" ? one(c.fields.title) : v.channel === "x_ads" ? one(c.fields.cardTitle) : (headline ?? one(c.fields.headline)));
  if (c.type === "post") return c.design?.text ?? (v.channel === "xhs" ? (c.title ?? "") : (headline ?? state.brand.brand!.tagline));
  return "";
}

interface MockProps {
  variant: V;
  text?: TextSlot;
  /** Only changes the preview. The same design is used for every size. */
  ratio?: Ratio;
  slideTools?: (index: number, count: number) => ReactNode;
}
/** Shows a variant roughly as people will meet it on that platform. */
export function Mock({ variant: v, text = plainText, ratio, slideTools }: MockProps) {
  const { brand, state, pictureUrl } = useWorkspace();
  const c = v.content;
  const t = brand.theme;
  const pic = (usual: Ratio = "square") => <Creative theme={t} words={text(["design", "text"], pictureText(state, v), "Words on the picture")} name={brand.name} ratio={ratio ?? usual} font={brand.headingFont} design={"design" in c ? c.design : undefined} url={pictureUrl} />;
  const who = (sub: string) => <div className="who"><span style={{ background: t.main, color: t.onMain }}>{brand.name[0]}</span><div><b>{brand.name}</b><small>{sub}</small></div></div>;

  if (c.type === "page") return <div className="mini" inert aria-hidden="true"><PagePreview variant={v} /></div>;
  if (c.type === "video_script") {
    const start = (n: number) => c.scenes.slice(0, n).reduce((sum, s) => sum + s.seconds, 0);
    return (
      <div className="mock video">
        <div className="frames">{c.scenes.map((s, i) => <figure key={i} style={paint(t, i % 2 ? "deep" : "main")}><b>{text(["scenes", i, "onScreen"], s.onScreen, `Words on screen, scene ${i + 1}`)}</b><small>{start(i)}–{start(i + 1)}s</small></figure>)}</div>
        <p>{text(["caption"], c.caption, "Caption", true)}</p>
      </div>
    );
  }
  if (c.type === "ad") {
    const f = c.fields;
    const field = (k: string, label: string, long?: boolean) => text(["fields", k], one(f[k]), label, long);
    const list = (k: string, label: string, n: number, gap: string) => [f[k] ?? []].flat().slice(0, n).map((x, i) => <span key={i}>{i > 0 && gap}{text(["fields", k, i], x, `${label} ${i + 1}`, k === "descriptions")}</span>);
    switch (v.channel) {
      case "google_ads":
        return <div className="mock google"><small>Sponsored · {brand.name.toLowerCase()}.example{c.destination}</small><h4>{list("headlines", "Headline", 3, " | ")}</h4><p>{list("descriptions", "Description", 2, " ")}</p></div>;
      case "chatgpt_ads":
        return <div className="mock chat"><p className="ask">{one(f.contextHint).replace("People asking: ", "")}</p><div><small>Sponsored</small><b>{field("title", "Title")}</b><p>{field("body", "Text", true)}</p></div></div>;
      case "xhs_ads":
        return <div className="mock xhs" lang="zh-Hans">{pic("portrait")}<h4>{field("title", "Title")}</h4><p className={text === plainText ? "clamp" : "pre"}>{field("body", "Text", true)}</p></div>;
      case "x_ads":
        return <div className="mock">{who("Ad")}<p className="pre">{field("text", "Post text", true)}</p>{pic("wide")}<div className="linkrow"><span>{field("cardTitle", "Card title")}</span></div></div>;
      default:
        return <div className="mock">{who("Sponsored")}<p>{field("primaryText", "Primary text", true)}</p>{pic()}<div className="linkrow"><div><b>{field("headline", "Headline")}</b><small>{field("description", "Description")}</small></div><span className="fake">Learn more</span></div></div>;
    }
  }
  const caption = <p className="pre">{text(["caption"], c.caption, "Caption", true)}</p>;
  const tags = c.hashtags.length > 0 && <p className="hash">{c.hashtags.join(" ")}</p>;
  if (v.channel === "xhs") return <div className="mock xhs" lang="zh-Hans">{pic("portrait")}<h4>{c.title !== undefined && text(["title"], c.title, "Title")}</h4>{caption}{tags}</div>;
  if (c.format === "carousel") {
    const slides = c.slides ?? [];
    const cover = c.design?.background ?? DESIGN.background;
    const photo = (c.design?.picture ?? true) ? c.design?.image : undefined;
    const others = (["tint", "accent", "main", "deep"] as const).filter((x) => x !== cover);
    return <div className="mock">{who("Carousel")}<div className="slides" tabIndex={0} role="group" aria-label="Carousel slides">{slides.map((s, i) => <div key={i} className={`at-${c.design?.layout ?? DESIGN.layout} ${i === 0 && photo ? "with-photo" : ""}`} style={paint(t, i === 0 ? cover : others[(i - 1) % 2]!)}>{i === 0 && photo && <MadePicture image={photo} url={pictureUrl} theme={t} label={brand.name} />}<b style={{ ...(i === 0 && photo && paint(t, cover)), fontFamily: `"${brand.headingFont}", sans-serif` }}>{text(["slides", i], s, `Slide ${i + 1}`)}</b>{i === 0 && !photo && (c.design?.picture ?? true) && <ProductArt theme={t} label={brand.name} />}{slideTools?.(i, slides.length)}</div>)}</div>{caption}{tags}</div>;
  }
  return <div className="mock">{who("Just now")}{caption}{tags}{v.channel !== "x" && pic()}</div>;
}
/** Whether this output has a picture whose design can be changed. */
export const hasPicture = (v: V) => v.content.type !== "page" && pictureShape(v.channel) !== null;
