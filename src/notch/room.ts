// Keep room for the notch (#63, Windows): which monitors keep a strip on the notch's edge, and how far the closed notch reaches in from
// that edge. Pure; src-tauri/src/notch_strip.rs turns the reach into physical px and a Windows appbar, which spans the monitor's width.
import { capsuleY, hasBridge } from "./capsule.ts";
import type { ClosedSize } from "./collapsed.ts";
import type { Edge } from "./edge.ts";
import type { MonitorMode, Style } from "./follow.ts";

/**
 * The monitors that keep a strip: each one with "all", where each shows a notch; the main one with "follow", as the notch hops with the
 * pointer and a strip following it would resize the maximized windows of two monitors at every hop; else the notch's own (`placed`,
 * the main one when it is missing, as display.rs places it).
 */
export function roomMonitors(mode: MonitorMode, placed: string | null, monitors: readonly { name: string; primary: boolean }[]): string[] {
  if (mode === "all") return monitors.map((m) => m.name);
  const main = monitors.find((m) => m.primary);
  const own = mode === "chosen" ? (monitors.find((m) => m.name === placed) ?? main) : main;
  return own ? [own.name] : [];
}

/** Where the notch hangs on one monitor, CSS px: the frame line from the monitor's top (follow.ts spotFor), its height and work area's top. */
export interface RoomPlace { line: number; height: number; workTop: number }

/**
 * How far the closed surface reaches in from its monitor's edge, in the page's CSS px: where it hangs plus its depth, the line's own gap
 * included. The capsule floats on top at its saved place and counts only while it stays near the top, where the strip up to the edge is
 * part of it (capsule.ts hasBridge); lower down it floats over the windows as before. 0 on a side edge, where no strip is kept.
 * `capsuleTop` and `lineTop` are in the page's px already (panelSize.ts toPageCss).
 */
export function roomReach(style: Style, edge: Edge, at: RoomPlace, size: ClosedSize, capsuleTop: number, lineTop: number): number {
  let reach = 0;
  if (style === "capsule") {
    const y = capsuleY(capsuleTop, size.capsuleHeight, at.height);
    reach = hasBridge(style, y, at.workTop) ? y + size.capsuleHeight : 0;
  } else if (edge === "top" || edge === "bottom") {
    const depth = style === "line" ? lineTop + size.lineThickness : size.notchHeight;
    reach = (edge === "top" ? at.line : at.height - at.line) + depth;
  }
  return Number.isFinite(reach) ? Math.max(0, reach) : 0;
}
