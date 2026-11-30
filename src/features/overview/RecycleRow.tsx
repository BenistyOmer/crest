import { useEffect, useId, useRef, useState } from "react";
import { t } from "../../i18n";
import { formatBytes } from "../../lib/format";
import { taskbar, type RecycleBin } from "../../platform/services";
import { Trash } from "../../ui/iconset";
import { emptyWarning, recycleName } from "../taskbar/model";

/*
 * Overview's Recycle Bin row (#123), on the bar's backend (taskbar/recycle.rs): how many items and how much they take, a click on
 * the row opens the bin in File Explorer, and Empty asks first in the row itself, with the warning and the red button of the bar's
 * panel (RecyclePanel.tsx). Windows does not ask again.
 */

/**
 * The bin's count, read again each time Overview shows it (a change Windows did not report would leave an old one, #107) and
 * followed while a bar watches the bin; without a bar nothing watches it, and nothing polls. `on` false reads nothing and gives null.
 */
export function useRecycle(on: boolean): [RecycleBin | null, () => void] {
  const [bin, setBin] = useState<RecycleBin | null>(null);
  const load = useRef(() => void taskbar.recycle(true).then((r) => r && setBin(r), () => {}));
  useEffect(() => {
    if (!on) return;
    load.current();
    return taskbar.onRecycle(setBin);
  }, [on]);
  return [on ? bin : null, load.current];
}

const PILL = "pressable h-8 shrink-0 rounded-[9px] px-3 text-footnote font-semibold material:rounded-full";

export function RecycleRow({ bin, reload }: { bin: RecycleBin | null; reload: () => void }) {
  const [asking, setAsking] = useState(false);
  const items = bin?.items ?? 0;
  const warningId = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const ask = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);
  // The keyboard lands on Cancel, the safe answer, as in the bar's panel; and goes back to Empty when the question goes.
  useEffect(() => {
    if (asking) cancel.current?.focus({ preventScroll: true });
    else if (wasAsking.current) ask.current?.focus({ preventScroll: true });
    wasAsking.current = asking;
  }, [asking]);
  // Emptied elsewhere while the row asks: nothing left to confirm.
  useEffect(() => {
    if (!items) setAsking(false);
  }, [items]);

  const empty = () => {
    setAsking(false);
    void taskbar.recycleDo("empty").then(reload, () => {});
  };
  const [name, nameValues] = recycleName(items);
  const [warning, warningValues] = emptyWarning(items);

  return (
    <div className="flex h-11 shrink-0 items-center gap-1.5 overflow-hidden rounded-[12px] bg-fill-1 pe-1.5 material:rounded-full">
      {asking ? (
        <>
          <p id={warningId} className="line-clamp-2 min-w-0 flex-1 ps-3 text-caption leading-tight text-label-2">
            {t(warning, warningValues)}
          </p>
          <button ref={cancel} onClick={() => setAsking(false)} className={`${PILL} pressable-fill bg-fill-2 text-label`}>
            {t("Abbrechen")}
          </button>
          <button onClick={empty} aria-describedby={warningId} className={`${PILL} bg-red text-notch`}>
            {t("Papierkorb leeren")}
          </button>
        </>
      ) : (
        <>
          <button
            onClick={() => void taskbar.recycleDo("open").catch(() => {})}
            title={t("Im Datei-Explorer öffnen")}
            className="pressable pressable-wide pressable-fill flex h-full min-w-0 flex-1 items-center gap-2.5 ps-2.5 text-start"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-red/15 text-red">
              <Trash size={15} weight="bold" />
            </span>
            <span className="min-w-0 flex-1">
              {/* Until Windows answers, the bin's name alone: "empty" would be a guess. */}
              <span className="block truncate text-footnote font-medium text-label">{bin ? t(name, nameValues) : t("Papierkorb")}</span>
              {items > 0 && <span className="tabular block truncate text-caption text-label-3">{formatBytes(bin!.bytes)}</span>}
            </span>
          </button>
          <button ref={ask} onClick={() => setAsking(true)} disabled={!items} className={`${PILL} pressable-fill bg-fill-2 text-red disabled:opacity-40`}>
            {t("Papierkorb leeren")}
          </button>
        </>
      )}
    </div>
  );
}
