/**
 * The open panel takes a new tool's height at once while the shape that clips it springs there (NotchShape), so a tool bar at the
 * bottom would land below the edge and be cut off until the shape caught up (#155). Instead it rides the shape's bottom edge: `gap`
 * (px) is how far the edge, `h` as it springs, is from the shape's `target`; negative while it grows, positive while it shrinks.
 * Not while the panel opens: the shape then grows from the closed notch and the bar keeps its place, until the shape first reaches
 * the panel (`settled`).
 */
export function rideGap(h: number, target: number, settled: boolean): { gap: number; settled: boolean } {
  // `|| 0`: a rounded -0.4 is -0.
  const gap = Math.round(h - target) || 0;
  if (!settled && gap !== 0) return { gap: 0, settled: false };
  return { gap, settled: true };
}
