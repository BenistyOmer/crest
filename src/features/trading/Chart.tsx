import { useId, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { fade, springs } from "../../design/motion";
import { locale } from "../../i18n";
import { settings } from "../../settings/store";
import { nearestIndex, readoutSide, tickFormat, tickIndexes } from "./chartModel";

/** Room on the right for the highest and lowest value. */
const GUTTER = 64;
const TICK_H = 16;

/**
 * A line with a soft area, green when it ends higher than it starts and red otherwise. Under the pointer a rule, a dot and the point's
 * value and time; with `extremes` the highest and lowest value on the right, with `ticks` a few times under it. `times` in ms, one per
 * value.
 */
export function Chart(props: { values: number[]; times: number[]; w: number; h: number; format: (v: number) => string; extremes?: boolean; ticks?: boolean }) {
  const { values, times, w, h, format, extremes, ticks } = props;
  const fill = useId();
  const [hover, setHover] = useState(-1);
  const lineW = extremes ? w - GUTTER : w;
  const shape = useMemo(() => {
    if (values.length < 2) return null;
    const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
    const pts = values.map((v, i) => [(i / (values.length - 1)) * lineW, h - 4 - ((v - min) / span) * (h - 8)] as const);
    const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    return { pts, line, area: `${line} L${lineW},${h} L0,${h} Z`, min, max, up: values[values.length - 1] >= values[0] };
  }, [values, lineW, h]);
  if (!shape) return null;

  const color = shape.up ? "var(--color-green)" : "var(--color-red)";
  const span = times.length > 1 ? times[times.length - 1] - times[0] : 0;
  const hour12 = settings.get().units.clock === "12";
  const label = new Intl.DateTimeFormat(locale(), { ...tickFormat(span), hour12 });
  // Under the pointer the time reads to the minute when the points are closer than a day, else the whole date.
  const step = times.length > 1 ? span / (times.length - 1) : 0;
  const exact = new Intl.DateTimeFormat(locale(), step < 86_400_000 ? { ...tickFormat(span), hour: "2-digit", minute: "2-digit", hour12 } : { day: "numeric", month: "short", year: "numeric" });
  const at = hover >= 0 ? shape.pts[hover] : null;

  return (
    <div dir="ltr" className="relative shrink-0" style={{ width: w, height: h + (ticks ? TICK_H : 0) }} onPointerLeave={() => setHover(-1)}>
      <svg
        width={lineW}
        height={h}
        viewBox={`0 0 ${lineW} ${h}`}
        className="overflow-visible"
        onPointerMove={(e) => setHover(nearestIndex(e.clientX - e.currentTarget.getBoundingClientRect().left, lineW, values.length))}
        aria-hidden
      >
        <defs>
          <linearGradient id={fill} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity="0.28" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.g key={shape.line} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={fade}>
            <path d={shape.area} fill={`url(#${fill})`} />
            <motion.path d={shape.line} fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={springs.morph} />
          </motion.g>
        </AnimatePresence>
        {at && (
          <>
            <line x1={at[0]} x2={at[0]} y1={0} y2={h} stroke="var(--color-label-3)" strokeWidth={1} />
            <circle cx={at[0]} cy={at[1]} r={4} fill={color} stroke="var(--color-label)" strokeWidth={1.5} />
          </>
        )}
      </svg>
      {extremes && (
        <>
          <span className="tabular absolute right-0 top-0 text-caption text-label-3">{format(shape.max)}</span>
          <span className="tabular absolute right-0 text-caption text-label-3" style={{ top: h - 14 }}>
            {format(shape.min)}
          </span>
        </>
      )}
      {ticks &&
        tickIndexes(times.length, 4).map((i) => (
          <span key={i} className="tabular absolute -translate-x-1/2 text-caption whitespace-nowrap text-label-3" style={{ left: shape.pts[i][0], top: h + 2 }}>
            {label.format(times[i])}
          </span>
        ))}
      {/* Inside the chart's own box: the notch's views clip whatever reaches above them (Notch.tsx), and the Depot's chart sits at the top. */}
      {at && (
        <span
          className="tabular pointer-events-none absolute top-0 rounded-[6px] bg-fill-2 px-1.5 text-caption font-medium whitespace-nowrap text-label"
          style={readoutSide(at[0], lineW) === "left" ? { left: 0 } : { right: w - lineW }}
        >
          {format(values[hover])} <span className="font-normal text-label-3">{times[hover] !== undefined && exact.format(times[hover])}</span>
        </span>
      )}
    </div>
  );
}
