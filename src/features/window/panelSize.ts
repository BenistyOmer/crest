// Translated from BrimDeck (Apache-2.0, github.com/MoFeng2223/BrimDeck), src/BrimDeck.Core/DeckPages.cs (sizes, PanelScales).
// The open panel's size per tool: limits, quick sizes, a drag at an edge, a step of the resize shortcut, and the
// panel scale. Pure; sizes are CSS px before the scale (display.rs zooms the page and grows the window).

export interface Size {
  w: number;
  h: number;
}

/** A tool's default size, and the height its layout needs where that is more than MIN_SHARE of it (the Music tool's controls). */
export interface ToolSize extends Size {
  minH?: number;
}

/** Largest open panel: the window (760 × 560, tauri.conf.json) less a margin for the hit zone. */
export const PANEL_MAX: Size = { w: 740, h: 540 };
/** Never smaller than this, whatever the tool's default. */
const FLOOR: Size = { w: 360, h: 150 };
/** A tool can shrink to this share of its default; below it its layout breaks. */
const MIN_SHARE = 0.8;

export type QuickSize = "compact" | "standard" | "spacious";
export const QUICK_FACTOR: Record<QuickSize, number> = { compact: 0.85, standard: 1, spacious: 1.2 };

/** The top ones belong to a panel above the bar, which grows upwards (ToolPanel.tsx). */
export type Edge = "left" | "right" | "bottom" | "bottom-left" | "bottom-right" | "top" | "top-left" | "top-right";
export type Direction = "left" | "right" | "up" | "down";

export interface Limits {
  minW: number;
  maxW: number;
  minH: number;
  maxH: number;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** `monitorH`: the monitor's height in CSS px; the panel keeps 20 px free below it. */
export function limits(def: ToolSize, monitorH?: number): Limits {
  const minW = Math.min(PANEL_MAX.w, Math.max(FLOOR.w, Math.round(def.w * MIN_SHARE)));
  const minH = Math.min(PANEL_MAX.h, Math.max(FLOOR.h, def.minH ?? Math.round(def.h * MIN_SHARE)));
  const maxH = finite(monitorH) ? Math.min(PANEL_MAX.h, Math.round(monitorH - 20)) : PANEL_MAX.h;
  return { minW, maxW: PANEL_MAX.w, minH, maxH: Math.max(minH, maxH) };
}

export function clampSize(s: Size, l: Limits): Size {
  const w = finite(s.w) ? s.w : l.minW, h = finite(s.h) ? s.h : l.minH;
  return { w: Math.round(Math.min(l.maxW, Math.max(l.minW, w))), h: Math.round(Math.min(l.maxH, Math.max(l.minH, h))) };
}

/** The size a tool opens at: its saved size, else its default, within its limits. */
export function sizeFor(def: ToolSize, saved: Size | undefined, monitorH?: number): Size {
  return clampSize(saved ?? def, limits(def, monitorH));
}

export function quickSize(def: ToolSize, q: QuickSize, monitorH?: number): Size {
  const f = QUICK_FACTOR[q];
  return clampSize({ w: def.w * f, h: def.h * f }, limits(def, monitorH));
}

/**
 * The quick size every tool is at, or null when sizes were dragged by hand. No saved sizes = standard. A saved size that
 * is no quick size of its tool's current default (the default changed since) is left out, so an update does not unselect the choice.
 */
export function currentQuick(defs: Record<string, ToolSize>, saved: Record<string, Size>): QuickSize | null {
  const ids = Object.keys(defs);
  const qs = Object.keys(QUICK_FACTOR) as QuickSize[];
  const is = (id: string, q: QuickSize) => {
    const want = quickSize(defs[id], q);
    return saved[id].w === want.w && saved[id].h === want.h;
  };
  const set = ids.filter((id) => saved[id]);
  for (const q of qs) {
    const all = ids.every((id) => (saved[id] ? is(id, q) || !qs.some((o) => is(id, o)) : q === "standard"));
    if (all && (!set.length || set.some((id) => is(id, q)))) return q;
  }
  return null;
}

/** A drag at an edge, `dx`/`dy` the pointer's move. The panel stays centred, so a side edge moves the width twice as far. */
export function dragSize(start: Size, edge: Edge, dx: number, dy: number, l: Limits): Size {
  const right = edge.endsWith("right"), left = edge.endsWith("left");
  const w = start.w + (right ? 2 * dx : left ? -2 * dx : 0);
  const h = start.h + (edge.startsWith("bottom") ? dy : edge.startsWith("top") ? -dy : 0);
  return clampSize({ w, h }, l);
}

/** One press of the resize shortcut: left and right change the width, up and down the height. */
export function stepSize(s: Size, dir: Direction, l: Limits, step = 20): Size {
  const dw = dir === "right" ? step : dir === "left" ? -step : 0;
  const dh = dir === "down" ? step : dir === "up" ? -step : 0;
  return clampSize({ w: s.w + dw, h: s.h + dh }, l);
}

/**
 * A drag or a step `next` made from the width on screen, `shownW`, which the tool bar can hold wider than the tool's own size `own`
 * (notch/geometry.ts openWidth): past it the width is the tool's new one, so the edge follows the pointer; short of it a resize never
 * widens the tool's own, which a height alone would otherwise save as the bar's.
 */
export function fromShown(next: Size, own: Size, shownW: number): Size {
  return next.w > shownW ? next : { w: Math.min(next.w, own.w), h: next.h };
}

/** The panel scales the settings step through, in %; display.rs fit_zoom accepts the same list. */
export const PANEL_SCALES = [80, 90, 100, 110, 125, 150, 175, 200] as const;
export type PanelScale = (typeof PANEL_SCALES)[number];
/** Only the scales the settings offer; anything else is 100 %. */
export function fitScale(v: unknown): PanelScale {
  return PANEL_SCALES.find((s) => s === v) ?? 100;
}

/** The next scale up (+1) or down (-1) from the current one, stopping at either end. */
export function stepScale(current: number, dir: 1 | -1): PanelScale {
  const i = PANEL_SCALES.indexOf(fitScale(current));
  return PANEL_SCALES[Math.min(PANEL_SCALES.length - 1, Math.max(0, i + dir))];
}

/*
 * display.offset and display.y are saved at 100 % scale, so a scale change never rewrites (or drifts) them; the page
 * works in CSS px of the current scale, which Rust multiplies by the zoom again.
 */
export function toPageCss(saved: number, scale: number): number {
  return Number.isFinite(saved) ? (saved * 100) / scale : 0;
}

export function toSaved(css: number, scale: number): number {
  return Number.isFinite(css) ? (css * scale) / 100 : 0;
}

/** Saved sizes from a settings file: finite, positive pairs only. */
export function normalizeSizes(v: unknown): Record<string, Size> {
  const out: Record<string, Size> = {};
  if (!v || typeof v !== "object") return out;
  for (const [id, s] of Object.entries(v as Record<string, unknown>)) {
    const { w, h } = (s ?? {}) as Partial<Size>;
    if (finite(w) && finite(h) && w > 0 && h > 0) out[id] = { w: Math.round(w), h: Math.round(h) };
  }
  return out;
}

/** Saved text sizes per tool (Notes, Calc): the scale steps other than 100 %, which is left out. */
export function normalizeTextSizes(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const [id, s] of Object.entries(v as Record<string, unknown>)) {
    const fit = fitScale(s);
    if (fit === s && fit !== 100) out[id] = fit;
  }
  return out;
}

/** The text sizes after Ctrl + (1), Ctrl - (-1) or Ctrl 0 (0) in tool `id`, through the scale steps; 100 % is left out. */
export function stepTextSize(sizes: Record<string, number>, id: string, step: 1 | -1 | 0): Record<string, number> {
  const out = { ...sizes };
  const next = step === 0 ? 100 : stepScale(sizes[id] ?? 100, step);
  if (next === 100) delete out[id];
  else out[id] = next;
  return out;
}
