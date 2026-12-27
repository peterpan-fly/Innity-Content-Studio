import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { textLength } from "@ics/platform-specs";
import type { Records } from "@ics/prototype";
import { useWorkspace } from "./store.tsx";

export type Path = (string | number)[];
/** Draws one piece of text in a preview. The studios swap in an editable one. */
export type TextSlot = (path: Path, value: string, label: string, long?: boolean) => ReactNode;
export const plainText: TextSlot = (_, value) => value;

/** What the studio shows while someone is typing: which text it is and how long it has become. */
export interface Typing { label: string; length: number; max?: number }

interface EditTextProps {
  value: string;
  label: string;
  long?: boolean;
  max?: number;
  /** Characters the platform counts together with this text, such as hashtags. */
  extra?: number;
  onType: (t: Typing | null) => void;
  /** Resolves to false when the change wasn't saved. */
  onSave: (value: string) => Promise<boolean>;
}
/** Text that is edited where it stands. Saves on leaving, or on Enter for a single line. Escape puts it back. */
export function EditText({ value, label, long, max, extra = 0, onType, onSave }: EditTextProps) {
  const ref = useRef<HTMLSpanElement>(null);
  const read = () => (ref.current!.textContent ?? "").replace(/\n+$/, "");
  const type = () => onType({ label, length: textLength(read()) + extra, max });
  useLayoutEffect(() => {
    const el = ref.current!;
    if (document.activeElement !== el && el.textContent !== value) el.textContent = value;
  }, [value]);
  return (
    <span
      ref={ref} className={long ? "edit long" : "edit"} contentEditable="plaintext-only" suppressContentEditableWarning role="textbox" tabIndex={0} aria-label={label} aria-multiline={long} spellCheck
      onFocus={type} onInput={type}
      onKeyDown={(e) => {
        if (e.key === "Escape") ref.current!.textContent = value;
        if (e.key === "Escape" || (e.key === "Enter" && !long && !e.nativeEvent.isComposing)) { e.preventDefault(); ref.current!.blur(); }
      }}
      onBlur={async () => {
        onType(null);
        const text = read();
        if (text !== value && !(await onSave(text)) && ref.current) ref.current.textContent = value;
      }}
    />
  );
}

/** Steps back and forward through an output's versions. Each step is saved as a new version, so nothing is lost. */
export function useUndo(v: Records["variant"]) {
  const { send } = useWorkspace();
  // `at` is the version whose content is on screen, `top` the newest one to go forward to.
  const [mark, setMark] = useState({ at: v.version, top: v.version, tip: v.version });
  const now = mark.tip === v.version ? mark : { at: v.version, top: v.version, tip: v.version };
  const has = (n: number) => v.history.some((h) => h.version === n);
  const move = async (to: number) => {
    if ((await send({ type: "variant.restore", variantId: v.id, version: to })) !== undefined) setMark({ at: to, top: now.top, tip: v.version + 1 });
  };
  return {
    undo: has(now.at - 1) ? () => void move(now.at - 1) : undefined,
    redo: now.at < now.top && has(now.at + 1) ? () => void move(now.at + 1) : undefined,
  };
}
