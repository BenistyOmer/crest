import { useEffect, useState } from "react";

/** What /api/stats answers (site/stats-worker/src/handle.js). */
export interface Stats {
  day: string;
  today: { total: number; country: Record<string, number>; platform: Record<string, number>; version: Record<string, number>; channel: Record<string, number> };
  yesterday: number;
  days: { day: string; n: number }[];
  read: string;
}

/** Today's count, read now and again every five minutes, as fresh as the Worker keeps it. Undefined while reading, null once it fails. */
export function useStats() {
  const [s, setS] = useState<Stats | null | undefined>(undefined);
  useEffect(() => {
    const read = () =>
      fetch("/api/stats")
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((d: Stats) => setS(d), () => setS((old) => old ?? null));
    read();
    const id = window.setInterval(read, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);
  return s;
}

/**
 * The download total, the installers, portable zips and Mac builds taken from GitHub (site/stats-worker/src/handle.js), the README
 * badge's figure. Undefined while reading, null once it fails.
 */
export function useDownloads() {
  const [n, setN] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    fetch("/api/downloads")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { total: number }) => setN(d.total), () => setN(null));
  }, []);
  return n;
}

export const num = (n: number) => n.toLocaleString("en-GB");

/** The last seven days' counts added up, today included. Each day counts a computer once, so one that ran every day counts seven times. */
export const weekTotal = (days: Stats["days"]): number => days.slice(-7).reduce((sum, d) => sum + d.n, 0);
