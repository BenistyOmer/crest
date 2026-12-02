// The long break (Settings → Timer, off by default): after every 4th focus round the break set up is the longest break preset.
// Pure, so it is tested without the app.

/** Focus rounds in a set; the break after the last one is the long one. */
export const SET_SIZE = 4;
/** A set left this long since its last round starts over, so yesterday's rounds do not count today. */
const IDLE_MS = 2 * 60 * 60 * 1000;

/** The focus rounds dismissed in the current set and when the last one was. */
export type FocusSet = { done: number; at: number };

/** The rounds of `set` that still count at `now`. */
export const doneIn = (set: FocusSet | undefined, now: number): number =>
  set && now - set.at <= IDLE_MS ? Math.min(set.done, SET_SIZE) : 0;

/** The set after a focus round is dismissed at `now`: one more, or the first of a new set. */
export const afterFocus = (set: FocusSet | undefined, now: number): FocusSet => {
  const done = doneIn(set, now);
  return { done: done >= SET_SIZE ? 1 : done + 1, at: now };
};

/** Whether the break that follows `set` is the long one. */
export const isLong = (set: FocusSet | undefined, now: number): boolean => doneIn(set, now) === SET_SIZE;
