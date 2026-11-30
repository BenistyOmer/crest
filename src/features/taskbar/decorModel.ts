// The badges and progress apps report to the taskbar (taskband.rs), as a button shows them. Pure, so the rules are tested alone.

import { countBadge, type Indicator, type Win } from "./model.ts";

export type Progress = { state: "normal" | "paused" | "error" | "indeterminate"; value: number };
/** One window's decorations as Rust sends them: `overlay` keys a picture (`taskbar.decorImages`), `tip` is the overlay's text. */
export type Decor = { id: number; progress: Progress | null; overlay: string | null; tip: string };

/**
 * What a button shows of its windows' decorations: the overlay of the window in front if it has one, else of the first window that
 * has one; the progress of the first window that has one. A pinned app with no window has neither.
 */
export function buttonDecor(windows: Pick<Win, "id">[], decor: Record<number, Decor>, active: number | null): { overlay: { img: string; tip: string } | null; progress: Progress | null } {
  const of = windows.flatMap((w) => decor[w.id] ?? []);
  const shows = of.find((d) => d.id === active && d.overlay) ?? of.find((d) => d.overlay);
  return { overlay: shows?.overlay ? { img: shows.overlay, tip: shows.tip } : null, progress: of.find((d) => d.progress)?.progress ?? null };
}

/** A badge an app sent through Windows' BadgeUpdateManager (badges.rs): a count above 0, or a glyph's name such as "newMessage". */
export type AppBadge = number | string;

/**
 * The badge of a button's app from `badges` (by lower-case AppUserModelID): its group's key, which is that id for a Store app, or
 * its pinned and Start entries (`shell:AppsFolder\<id>`). So every button of the app has it, a pinned one without windows too.
 */
export function appBadge(b: { key: string; pins: { id: string }[] }, badges: Record<string, AppBadge>): AppBadge | null {
  const ids = [b.key.split("\n")[0], ...b.pins.map((p) => p.id)].map((id) => id.replace(/^shell:AppsFolder\\/i, "").toLowerCase());
  return ids.map((id) => badges[id]).find((x) => x !== undefined) ?? null;
}

/** What a button draws of its app's badge and its window's overlay: a count as a pill in the overlay's place, a glyph as a dot where no overlay is. */
export function badgeShown(badge: AppBadge | null, overlay: boolean): { pill: string | null; dot: boolean; overlay: boolean } {
  const pill = typeof badge === "number" ? countBadge(badge) : null;
  return { pill, dot: typeof badge === "string" && !overlay, overlay: overlay && !pill };
}

/** The progress line takes the mark's place, but a window asking for attention keeps its pulsing mark. */
export const lineUnder = (mark: Indicator | undefined, progress: Progress | null): "mark" | "progress" => (progress && mark !== "attention" ? "progress" : "mark");
