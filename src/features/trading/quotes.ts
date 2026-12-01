import { useEffect, useState } from "react";
import { fetchStock, type StockDay } from "../../platform/portfolio";

/** A symbol's day from Yahoo Finance: null for one Yahoo does not know, undefined while it cannot be read (offline, rate limit). */
export type Quotes = Record<string, StockDay | null | undefined>;

/** Today's quote of each symbol, read together; Rust answers from its one-minute cache, which the bar's Stock widget shares. */
export async function loadQuotes(symbols: readonly string[]): Promise<Quotes> {
  const read = await Promise.all(symbols.map((s) => fetchStock(s, "1d").then((d) => [s, d] as const, () => [s, undefined] as const)));
  return Object.fromEntries(read);
}

/** The quotes of `symbols`, read now and every `every` ms while they stay the same; a failed read keeps the last one. */
export function useQuotes(symbols: readonly string[], every: number): Quotes {
  const key = [...new Set(symbols)].sort().join(" ");
  const [quotes, setQuotes] = useState<Quotes>({});
  useEffect(() => {
    if (!key) return;
    let on = true;
    const read = () =>
      void loadQuotes(key.split(" ")).then((q) => {
        if (on) setQuotes((last) => ({ ...last, ...Object.fromEntries(Object.entries(q).filter(([, d]) => d !== undefined)) }));
      });
    read();
    const id = window.setInterval(read, every);
    return () => {
      on = false;
      window.clearInterval(id);
    };
  }, [key, every]);
  return quotes;
}
