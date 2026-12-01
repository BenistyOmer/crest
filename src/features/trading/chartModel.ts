/*
 * The Depot's chart, the rules apart from its drawing (Chart.tsx): which point is under the pointer, where the time labels go and how
 * they read, and which of a stock's points a range draws. Pure, so node tests it.
 */
import type { StockDay } from "../../platform/portfolio";
import type { Range } from "./portfolio";

/** The point nearest to `x` on a line of `n` points across `width`, clamped to its ends; -1 without points. */
export function nearestIndex(x: number, width: number, n: number): number {
  if (n <= 0) return -1;
  if (n === 1 || width <= 0) return 0;
  return Math.min(n - 1, Math.max(0, Math.round((x / width) * (n - 1))));
}

/** Where the value and time under the pointer go: in the chart's other half, so the point stays in sight. */
export const readoutSide = (x: number, width: number): "left" | "right" => (x > width / 2 ? "left" : "right");

/** `count` points spread evenly inside a line of `n`, each in the middle of its stretch so no label hangs over an edge; every point when there are fewer. */
export function tickIndexes(n: number, count: number): number[] {
  if (n < 2) return [];
  if (n <= count) return Array.from({ length: n }, (_, i) => i);
  return Array.from({ length: count }, (_, i) => Math.round(((i + 0.5) * (n - 1)) / count));
}

/** How a time label reads over a chart spanning `spanMs`. */
export function tickFormat(spanMs: number): Intl.DateTimeFormatOptions {
  const hour = 3_600_000;
  // A session, or the Portfolio's day from yesterday's 23:59: the hour.
  if (spanMs <= 36 * hour) return { hour: "2-digit", minute: "2-digit" };
  // 5 days and a month: "27 Nov", short enough for four labels in 520 px.
  if (spanMs <= 100 * 24 * hour) return { day: "numeric", month: "short" };
  return { month: "short" };
}

/** The stock's range for each of the Depot's: its last session, 5 days, a month, a year (Yahoo's widest step that stays readable). */
export const stockRange: Record<Range, "1d" | "1w" | "1m" | "1y"> = { "1d": "1d", "7d": "1w", "30d": "1m", all: "1y" };

/** The points a range draws, times in ms: a day its last session (`day`), a longer range all of them. */
export function visible(d: Pick<StockDay, "line" | "times" | "day">, r: Range): { values: number[]; times: number[] } {
  const from = r === "1d" ? Math.max(0, d.line.length - d.day) : 0;
  return { values: d.line.slice(from), times: d.times.slice(from).map((t) => t * 1000) };
}
