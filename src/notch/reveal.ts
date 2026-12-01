import { islandOff } from "../features/window/model.ts";

/**
 * Why the hidden notch is out for a moment (display.rs `display_alert`): a status alert shown everywhere, or any alert while the notch
 * is off and its alerts are wanted (#137). One flag in Rust, so every reason goes through one set: one ending never hides another.
 */
export function withReason(reasons: ReadonlySet<string>, reason: string, on: boolean): Set<string> {
  const next = new Set(reasons);
  if (on) next.add(reason);
  else next.delete(reason);
  return next;
}

/** Whether an alert brings the notch out because the notch is off and its alerts are wanted. Pure. */
export function alertsReveal(b: { island: boolean; islandAlerts: boolean }, barOn: boolean): boolean {
  return islandOff(b, barOn) && b.islandAlerts;
}

/**
 * Whether the notch draws nothing: hidden by Rust (a rule, the hotkey, the notch off) and out only for an alert, with none showing. Its
 * window keeps the last frame it drew while hidden and shows it for an instant at the next reveal, so that frame must be empty. Pure.
 */
export function bare(hidden: boolean, status: string, notice: boolean): boolean {
  return hidden && status === "closed" && !notice;
}
