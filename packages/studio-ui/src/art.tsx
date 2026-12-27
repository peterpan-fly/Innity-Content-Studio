import type { ImageRef } from "@ics/schemas";
import type { Theme } from "@ics/prototype";

/** Stand-in product pictures, drawn in each brand's colours. Real pack shots replace them. */
export function ProductArt({ theme: t, label, inside }: { theme: Theme; label: string; inside?: boolean }) {
  return (
    <svg viewBox="0 0 400 400" {...(inside ? { "aria-hidden": true } : { role: "img", "aria-label": `Illustration of a ${label} product`, className: "art" })}>
      {t.art === "plain" && (
        <>
          <ellipse cx="200" cy="356" rx="130" ry="13" fill={t.deep} opacity=".22" />
          <rect x="104" y="96" width="192" height="256" rx="14" fill="#fff" />
          <path d="M262 96h20a14 14 0 0 1 14 14v228a14 14 0 0 1-14 14h-20z" fill={t.deep} opacity=".1" />
          <rect x="104" y="172" width="192" height="104" fill={t.accent} />
          <text x="200" y="250" textAnchor="middle" fontSize="76" fontWeight="700" fontFamily="sans-serif" fill={t.deep}>{label.trim().charAt(0).toUpperCase()}</text>
        </>
      )}
      {t.art === "effervescent" && (
        <>
          <ellipse cx="205" cy="362" rx="150" ry="14" fill={t.deep} opacity=".22" />
          <path d="M118 120h148l-16 236a12 12 0 0 1-12 11h-92a12 12 0 0 1-12-11z" fill="#fff" opacity=".45" />
          <path d="M122 178h140l-12 176a10 10 0 0 1-10 9h-96a10 10 0 0 1-10-9z" fill={t.accent} />
          <path d="M122 178h140l-3 40c-40 18-90-14-134 6z" fill="#fff" opacity=".45" />
          <path d="M226 178h36l-12 176a10 10 0 0 1-10 9h-24z" fill={t.main} opacity=".28" />
          <g fill="#fff">
            {[[150, 330, 5], [168, 300, 8], [205, 318, 5], [188, 262, 6], [222, 280, 9], [160, 246, 5], [210, 232, 6], [176, 212, 9], [236, 226, 5], [200, 196, 7], [150, 190, 6], [190, 150, 5], [214, 136, 7], [170, 128, 4]].map(([x, y, r]) => (
              <circle key={`${x}${y}`} cx={x} cy={y} r={r} opacity=".9" />
            ))}
          </g>
          <ellipse cx="192" cy="342" rx="34" ry="12" fill="#fff" />
          <ellipse cx="192" cy="337" rx="34" ry="12" fill={t.tint} />
          <path d="M132 130l12 214" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".75" />
          <g transform="rotate(9 320 250)">
            <rect x="284" y="142" width="66" height="218" rx="9" fill={t.deep} />
            <rect x="290" y="150" width="8" height="200" rx="4" fill="#fff" opacity=".22" />
            <rect x="280" y="112" width="74" height="42" rx="8" fill="#fff" />
            <rect x="330" y="112" width="24" height="42" rx="8" fill={t.deep} opacity=".12" />
            <rect x="284" y="196" width="66" height="86" fill="#fff" />
            <circle cx="317" cy="239" r="22" fill={t.accent} />
            <circle cx="317" cy="239" r="11" fill={t.main} />
          </g>
                    <path d="M40 338v12a38 14 0 0 0 76 0v-12z" fill={t.deep} />
          <ellipse cx="78" cy="338" rx="38" ry="14" fill={t.accent} />
        </>
      )}
      {t.art === "chewable" && (
        <>
          <ellipse cx="200" cy="364" rx="160" ry="14" fill={t.deep} opacity=".25" />
          <rect x="112" y="132" width="168" height="230" rx="34" fill="#fff" />
          <path d="M236 132h10a34 34 0 0 1 34 34v162a34 34 0 0 1-34 34h-10z" fill={t.deep} opacity=".1" />
          <rect x="124" y="66" width="144" height="72" rx="14" fill={t.accent} />
          {Array.from({ length: 11 }, (_, i) => <rect key={i} x={132 + i * 12} y="74" width="4" height="56" rx="2" fill={t.deep} opacity=".16" />)}
          <rect x="112" y="186" width="168" height="126" fill={t.deep} />
          <path d="M112 270c50-34 104 28 168-10v52H112z" fill={t.accent} />
          <path d="M196 200l11 23 25 3-18 18 4 25-22-12-22 12 4-25-18-18 25-3z" fill="#fff" />
          {([[60, 336, "#ff6f61"], [318, 340, "#7b5cff"], [352, 322, "#ff9f1c"], [92, 356, t.accent], [306, 306, "#2ec4b6"]] as const).map(([x, y, c]) => (
            <g key={x}>
              <circle cx={x} cy={y + 5} r="24" fill={t.deep} opacity=".25" />
              <circle cx={x} cy={y} r="24" fill={c} />
              <path d={`M${x - 12} ${y - 10}a17 17 0 0 1 16-6`} stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" opacity=".8" />
              <path d={`M${x - 9} ${y + 3}h18M${x} ${y - 6}v18`} stroke={t.deep} strokeWidth="4" strokeLinecap="round" opacity=".25" />
            </g>
          ))}
        </>
      )}
      {t.art === "eyedrops" && (
        <>
          <path d="M20 214C78 118 322 118 380 214 322 310 78 310 20 214z" fill="#fff" />
          <circle cx="200" cy="212" r="74" fill={t.deep} />
          <circle cx="200" cy="212" r="56" fill={t.main} />
          {Array.from({ length: 20 }, (_, i) => <path key={i} d="M200 164v14" stroke="#fff" strokeWidth="3" opacity=".35" transform={`rotate(${i * 18} 200 212)`} />)}
          <circle cx="200" cy="212" r="29" fill={t.deep} />
          <circle cx="222" cy="190" r="13" fill="#fff" />
          <path d="M20 214C78 118 322 118 380 214" fill="none" stroke={t.deep} strokeWidth="9" strokeLinecap="round" />
          <g transform="rotate(38 300 70)">
            <rect x="262" y="-32" width="76" height="98" rx="12" fill="#fff" />
            <rect x="314" y="-32" width="24" height="98" rx="12" fill={t.deep} opacity=".12" />
            <rect x="262" y="-8" width="76" height="46" fill={t.accent} />
            <path d="M276 66h48l-8 26h-32z" fill={t.deep} />
            <path d="M290 92h20l-6 26h-8z" fill="#fff" />
          </g>
          <path d="M236 122c12 17 17 25 17 34a17 17 0 0 1-34 0c0-9 5-17 17-34z" fill={t.accent} />
          <path d="M228 154a8 8 0 0 0 7 9" stroke="#fff" strokeWidth="4" fill="none" strokeLinecap="round" />
        </>
      )}
      {t.art === "shampoo" && (
        <>
          <ellipse cx="200" cy="364" rx="156" ry="13" fill={t.deep} opacity=".3" />
          <g stroke={t.accent} strokeWidth="5" fill="none" strokeLinecap="round" opacity=".85">
            <path d="M44 360C30 270 74 214 58 128M58 128c-22 10-32 30-24 50M58 170c24 4 36 22 32 42M50 232c-24 2-36 20-32 40" />
          </g>
          <rect x="112" y="142" width="118" height="220" rx="22" fill={t.main} />
          <rect x="112" y="142" width="118" height="220" rx="22" fill="#fff" opacity=".14" />
          <path d="M196 142h12a22 22 0 0 1 22 22v176a22 22 0 0 1-22 22h-12z" fill={t.deep} opacity=".4" />
          <rect x="150" y="112" width="42" height="32" rx="5" fill={t.accent} />
          <path d="M165 112V84h-44a9 9 0 0 1 0-18h62v46z" fill={t.accent} />
          <rect x="128" y="206" width="66" height="92" rx="3" fill={t.tint} />
          <path d="M161 220c17 21 17 41 0 62-17-21-17-41 0-62z" fill={t.main} />
          <rect x="258" y="220" width="84" height="142" rx="16" fill={t.accent} />
          <path d="M318 220h8a16 16 0 0 1 16 16v110a16 16 0 0 1-16 16h-8z" fill={t.deep} opacity=".18" />
          <rect x="280" y="180" width="40" height="42" rx="6" fill={t.deep} />
          <path d="M286 180v-22a14 14 0 0 1 28 0v22z" fill={t.tint} />
          <rect x="272" y="262" width="42" height="60" rx="3" fill={t.tint} />
          <path d="M126 160v150" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".4" />
        </>
      )}
    </svg>
  );
}

/** Demo pictures are drawn here from the brand's colours. Real ones are photographs from the picture service. */
const isDemoPicture = (id: string) => id.startsWith("gdemo");
export type PictureUrl = (id: string) => string;

/** The picture made for one output. Uses no hooks, so public pages can show it too. */
export function MadePicture({ image, url, theme, label }: { image: ImageRef; url?: PictureUrl; theme: Theme; label: string }) {
  if (!isDemoPicture(image.id)) return url ? <img className="photo" src={url(image.id)} alt={image.alt} decoding="async" /> : null;
  return <DemoScene image={image} theme={theme} label={label} />;
}
function DemoScene({ image, theme: t, label }: { image: ImageRef; theme: Theme; label: string }) {
  const n = [...image.id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7);
  const scene = n % 3;
  const sun = 120 + (n % 5) * 90;
  const id = `scene-${image.id}`;
  return (
    <svg className="photo" viewBox="0 0 600 600" preserveAspectRatio="xMidYMid slice" role="img" aria-label={image.alt}>
      <defs>
        <linearGradient id={`${id}-wall`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={t.tint} /><stop offset="1" stopColor={scene === 1 ? t.main : t.accent} stopOpacity={scene === 1 ? 0.55 : 0.75} /></linearGradient>
        <radialGradient id={`${id}-sun`}><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}-table`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={scene === 2 ? t.deep : "#c79a6b"} /><stop offset="1" stopColor={scene === 2 ? t.main : "#9c6d42"} /></linearGradient>
      </defs>
      <rect width="600" height="600" fill={t.tint} /><rect width="600" height="600" fill={`url(#${id}-wall)`} />
      <circle cx={sun} cy="130" r="230" fill={`url(#${id}-sun)`} />
      {scene === 0 && <g><rect x="372" y="60" width="176" height="250" rx="8" fill="#fff" opacity=".55" /><path d="M460 60v250M372 185h176" stroke={t.deep} strokeWidth="7" opacity=".25" /></g>}
      {scene === 1 && <g fill={t.deep} opacity=".3"><path d="M20 470C40 330 10 250 90 170c14 90 0 210-30 300z" /><path d="M60 470c40-110 60-150 150-190-20 90-60 150-110 190z" /></g>}
      {scene === 2 && <g fill="#fff" opacity=".3"><circle cx="90" cy="250" r="54" /><circle cx="500" cy="190" r="82" /><circle cx="420" cy="80" r="34" /></g>}
      <rect y="452" width="600" height="148" fill={`url(#${id}-table)`} /><rect y="452" width="600" height="7" fill="#fff" opacity=".28" />
      <ellipse cx="300" cy="535" rx="180" ry="20" fill={t.deep} opacity=".28" />
      <svg x="110" y="172" width="380" height="380"><ProductArt theme={t} label={label} inside /></svg>
    </svg>
  );
}
