import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { PRODUCT_KINDS, type ProductKind, type VariantStatus } from "@ics/schemas";

export const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(" ");
export function Button({ kind, busy, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "main" | "quiet" | "danger"; busy?: boolean }) {
  return <button type="button" {...p} disabled={p.disabled || busy} className={cx("btn", kind, p.className)} />;
}
export const LinkButton = ({ to, kind, children }: { to: string; kind?: "main" | "quiet"; children: ReactNode }) => <a className={cx("btn", kind)} href={to}>{children}</a>;

const STATUS: Record<VariantStatus, [string, string]> = {
  draft: ["Draft", "idle"], generating: ["Generating", "idle"], needs_review: ["To review", "wait"], approved: ["Approved", "good"], publishing: ["Publishing", "idle"],
  live: ["Live", "live"], paused: ["Paused on platform", "good"], failed: ["Failed", "bad"], rejected: ["Rejected", "bad"], archived: ["Archived", "idle"],
};
export const Tag = ({ tone = "idle", children }: { tone?: string; children: ReactNode }) => <span className={`tag ${tone}`}>{children}</span>;
export const StatusTag = ({ status, blocked }: { status: VariantStatus; blocked?: boolean }) => (blocked && status === "needs_review" ? <Tag tone="bad">Needs a fix</Tag> : <Tag tone={STATUS[status][1]}>{STATUS[status][0]}</Tag>);

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: (id: string) => ReactNode }) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}{hint && <small>{hint}</small>}</div>;
}
export const Input = ({ label, hint, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode }) => <Field label={label} hint={hint}>{(id) => <input id={id} {...p} />}</Field>;
export const Area = ({ label, hint, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode }) => <Field label={label} hint={hint}>{(id) => <textarea id={id} rows={4} {...p} />}</Field>;
export const Select = ({ label, hint, children, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: ReactNode }) => <Field label={label} hint={hint}>{(id) => <select id={id} {...p}>{children}</select>}</Field>;
export const Check = ({ label, ...p }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) => <label className="check"><input type="checkbox" {...p} /><span>{label}</span></label>;

export const KindSelect = ({ name, value, disabled, onChange }: { name: string; value?: ProductKind; disabled?: boolean; onChange: (kind: ProductKind | null) => void }) => <select aria-label={`Kind of product for ${name}`} value={value ?? ""} disabled={disabled} onChange={(e) => onChange((e.target.value || null) as ProductKind | null)}><option value="">Not set</option>{Object.entries(PRODUCT_KINDS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>;

/** Saves when the person leaves the field, so typing never costs a version per letter. */
export function SaveField({ label, value, onSave, rows, hint, disabled }: { label: string; value: string; onSave: (v: string) => void; rows?: number; hint?: ReactNode; disabled?: boolean }) {
  const [text, setText] = useState(value);
  const [from, setFrom] = useState(value);
  if (from !== value) { setFrom(value); setText(value); }
  const p = { value: text, disabled, onChange: (e: { target: { value: string } }) => setText(e.target.value), onBlur: () => { if (text !== value) onSave(text); } };
  return rows ? <Area label={label} hint={hint} rows={rows} {...p} /> : <Input label={label} hint={hint} {...p} />;
}
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={cx("dialog", wide && "wide")} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div><header><h2 id={id}>{title}</h2><button className="x" onClick={onClose} aria-label="Close">×</button></header>{children}</div>
    </dialog>
  );
}
export const Empty = ({ title, children }: { title: string; children?: ReactNode }) => <div className="empty"><h3>{title}</h3>{children && <div>{children}</div>}</div>;
export const Head = ({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) => <header className="head"><div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>{children && <div className="actions">{children}</div>}</header>;
export const Part = ({ title, sub, side, children }: { title: string; sub?: ReactNode; side?: ReactNode; children: ReactNode }) => <section className="part"><header><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{side}</header>{children}</section>;
export function Table({ head, rows, empty }: { head: string[]; rows: { key: string; cells: ReactNode[] }[]; empty?: string }) {
  if (!rows.length) return <p className="none">{empty ?? "Nothing here yet."}</p>;
  return (
    <table>
      <thead><tr>{head.map((h, i) => <th key={i} scope="col">{h || <span className="sr">Actions</span>}</th>)}</tr></thead>
      <tbody>{rows.map((r) => <tr key={r.key}>{r.cells.map((c, i) => <td key={i} data-l={head[i]}>{c}</td>)}</tr>)}</tbody>
    </table>
  );
}
export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState("");
  return <Button onClick={() => navigator.clipboard.writeText(text).then(() => setDone("Copied"), () => setDone("Select the text to copy it")).then(() => setTimeout(() => setDone(""), 2500))}>{done || label}</Button>;
}
export const ago = (iso: string) => {
  const m = (Date.now() - new Date(iso).getTime()) / 60_000;
  return m < 1 ? "just now" : m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
/** Times are always shown in the workspace's own time zone. */
export const when = (iso: string, zone = "Asia/Kuala_Lumpur") => new Date(iso).toLocaleString("en-GB", { timeZone: zone, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "numeric", month: "short", year: "numeric" });
export const LOCALE: Record<string, string> = { "en-MY": "English", "ms-MY": "Malay", "zh-Hans-MY": "Chinese" };
