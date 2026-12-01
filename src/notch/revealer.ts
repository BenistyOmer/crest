import { isNotchWindow } from "../lib/windowKind";
import { display } from "../platform/services";
import { settings } from "../settings/store";
import { alertsReveal, withReason } from "./reveal";

/** After the last reason ends, the window stays out this long, so an alert's own exit plays. */
const TAIL_MS = 450;
let reasons: Set<string> = new Set();
let out = false;
let tail = 0;

/** Brings the hidden notch out for `reason` (on) or lets it go back (off) once no reason is left. The notch's own window only. */
export function reveal(reason: string, on: boolean) {
  if (!isNotchWindow) return;
  reasons = withReason(reasons, reason, on);
  clearTimeout(tail);
  if (reasons.size > 0) {
    if (!out) display.alert((out = true));
  } else if (out) {
    tail = window.setTimeout(() => display.alert((out = false)), TAIL_MS);
  }
}

/** Whether alerts bring the notch out now because it is off (#137). */
export function alertsRevealNow(): boolean {
  const s = settings.get();
  return alertsReveal(s.behavior, s.taskbar.enabled);
}
