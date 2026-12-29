// How tall the notch has to be for Volume per app, which covers the player instead of hanging under it (#4).
// Pure (no DOM, no JSX) so it can be tested; Mixer.tsx re-exports it and NowPlayingView.tsx asks the notch for the size.

/** What the shortcut asks for: "toggle" while the Music tool is in sight, "show" when it only now comes out. */
export type MixerAsk = "toggle" | "show";

/** Whether the mixer is open after `ask`: coming into sight it always is, also where it was left open while hidden. */
export const mixerAfter = (ask: MixerAsk, open: boolean): boolean => ask === "show" || !open;

/** Row height + gap of a volume row; the list grows by this per app. */
export const MIXER_ROW = 34;
/** How many rows a panel that only hangs under something shows before it scrolls (the player list, the output list). */
export const MIXER_MAX_ROWS = 5;

/**
 * Everything in the Music panel that is not a volume row, so the rows get the rest: the header
 * (notch/geometry.ts HEADER_HEIGHT + 4), the tool bar (DOCK_HEIGHT) and the view's own padding.
 */
export const MIXER_CHROME = 94;

/** The panel height `rows` rows need, never taller than `max` (the window's usable height). */
export function mixerPanelHeight(rows: number, max: number): number {
  return Math.min(max, MIXER_CHROME + Math.max(1, rows) * MIXER_ROW);
}

/** How many whole rows fit in a panel `panelH` px tall, at least one. */
export function mixerRowsFit(panelH: number): number {
  return Math.max(1, Math.floor((panelH - MIXER_CHROME) / MIXER_ROW));
}
