/** How often the Hardware tool reads while it is shown, in seconds, chosen on its tab (#103). */
export const INTERVALS = [1, 2, 3] as const;
export type Interval = (typeof INTERVALS)[number];

/** A saved interval as it can be used: once a second for anything else. */
export const normalizeInterval = (v: unknown): Interval => (INTERVALS.includes(v as Interval) ? (v as Interval) : 1);
