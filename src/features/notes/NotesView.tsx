import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { content } from "../../design/motion";
import { locale, t } from "../../i18n";
import { useToolText } from "../window/panel";
import { listEdit } from "./list";
import { note } from "./store";

/** A single note that saves itself, no save button. Ctrl + and Ctrl - change the size of its text. Lines that start with "- " or "1. " continue and indent as lists (list.ts). */
export function NotesView() {
  const value = note.use();
  const scale = useToolText("notes");
  const [saved, setSaved] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  // Segmenter, not a split on spaces: Japanese and Chinese have none.
  const words = useMemo(() => [...new Intl.Segmenter(locale(), { granularity: "word" }).segment(value)].filter((s) => s.isWordLike).length, [value]);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <div className="flex h-full flex-col px-4 pt-1 pb-1">
      <textarea
        value={value}
        maxLength={1_000_000}
        autoFocus
        dir="auto"
        placeholder={t("Schnelle Notiz …")}
        onKeyDown={(e) => {
          // Enter during composition confirms the IME's candidate; it is not a new line.
          if (e.nativeEvent.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
          const field = e.currentTarget;
          const edit = listEdit(field.value, field.selectionStart, field.selectionEnd, e.key, e.shiftKey);
          if (!edit) return;
          e.preventDefault();
          field.setSelectionRange(edit.from, edit.to);
          // Through the field's own editing, which keeps Ctrl+Z and fires onChange. Setting the value would empty the undo history.
          if (!document.execCommand(edit.insert ? "insertText" : "delete", false, edit.insert)) {
            field.setRangeText(edit.insert, edit.from, edit.to);
            note.set(field.value);
          }
          field.setSelectionRange(edit.start, edit.end);
        }}
        onChange={(e) => {
          note.set(e.target.value);
          setSaved(true);
          window.clearTimeout(timer.current);
          timer.current = window.setTimeout(() => setSaved(false), 1200);
        }}
        style={{ fontSize: `calc(var(--text-body) * ${scale})`, lineHeight: `calc(var(--text-body--line-height) * ${scale})` }}
        className="flex-1 resize-none rounded-[12px] bg-fill-1 px-3 py-2.5 text-body text-label outline-none [scrollbar-width:none] placeholder:text-label-4"
      />
      <div className="mt-1.5 flex h-4 items-center justify-between px-1 text-caption text-label-3">
        <span className="tabular">{words} {words === 1 ? t("Wort") : t("Wörter")}</span>
        <AnimatePresence>
          {saved && (
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: content.enter }}
              exit={{ opacity: 0, transition: { duration: 0.4 } }}
            >
              {t("Gespeichert")}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
