import { STALE_AFTER_MS } from "../weather/stale.ts";

/*
 * The temperature now beside each city of the Clocks tool (#103): one Open-Meteo request for all of them, which takes lists of
 * latitudes and longitudes, asked only while the tool is shown and again after FRESH_MS. In °C, as the Weather tool's.
 */

export interface Spot {
  lat: number;
  lon: number;
}

/** Temperatures read less than this long ago are not asked for again. */
export const FRESH_MS = 30 * 60_000;

/** The temperatures last read, for the places of `url`. */
export interface SavedTemps {
  url: string;
  at: number;
  temps: (number | null)[];
}

export const tempsUrl = (spots: Spot[]): string =>
  `https://api.open-meteo.com/v1/forecast?latitude=${spots.map((s) => s.lat).join(",")}&longitude=${spots.map((s) => s.lon).join(",")}&current=temperature_2m`;

/** The `n` temperatures of an answer, in the order asked: one place answers as an object, several as a list. null where one is missing. */
export function parseTemps(body: unknown, n: number): (number | null)[] {
  const list: unknown[] = Array.isArray(body) ? body : [body];
  return Array.from({ length: n }, (_, i) => {
    const v = (list[i] as { current?: { temperature_2m?: unknown } } | null | undefined)?.current?.temperature_2m;
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  });
}

/** The saved temperatures while they are for these places and not too old to pass for now; another window's value is checked here. */
export function savedTemps(saved: SavedTemps | null, url: string, now: number): (number | null)[] | null {
  return saved && saved.url === url && Array.isArray(saved.temps) && now - saved.at < STALE_AFTER_MS ? saved.temps : null;
}

/** One temperature per city: the answers in order to the cities that have a place, none to the others. */
export function cityTemps(spots: (Spot | null)[], temps: (number | null)[] | null): (number | null)[] {
  let k = 0;
  return spots.map((s) => (s ? (temps?.[k++] ?? null) : null));
}
