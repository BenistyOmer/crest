import { useEffect, useState } from "react";
import { fetchCloudflareWorkers, fetchCloudflareZone, fetchStripePlans, fetchStripeSales } from "../../platform/services";
import { settings } from "../../settings/store";
import { CLOUDFLARE_POLL_MS, cloudflareSince, type CloudflareNow } from "../cloudflare/cloudflare";
import { usePresenting } from "../privacy/store";
import { REVENUE_POLL_MS, monthRevenue, mrr, revenueSince, todayRevenue, type Revenue } from "../revenue/revenue";
import { variantOf } from "./model";
import { useSlice } from "./slice";

// The notch's sources of the bar's Revenue and Cloudflare widgets, which feed.tsx runs while the widget is on the bar.

/** Errors that mean the key, the zone or the account is wrong: the widget drops its figures and shows its icon. */
const DROP = ["no-key", "not-found", "token-rejected"];

/** `read` now and every `every` ms while `key` (what it reads) stays; a passing error (offline, rate limited) keeps the last value. */
function usePoll<T>(key: string, every: number, read: () => Promise<T | null>): T | null {
  const [got, setGot] = useState<{ key: string; value: T | null } | null>(null);
  useEffect(() => {
    let on = true;
    const once = () =>
      void read().then(
        (value) => on && setGot({ key, value }),
        (e) => on && DROP.includes(String(e)) && setGot({ key, value: null }),
      );
    once();
    const id = window.setInterval(once, every);
    return () => {
      on = false;
      window.clearInterval(id);
    };
    // `read` follows the key.
  }, [key, every]);
  return got?.key === key ? got.value : null;
}

/** The Revenue widget's version: today's or this month's sales, or the MRR of the active subscriptions. Masked while the screen is shared. */
export function RevenueSource(): null {
  const version = variantOf(settings.use().taskbar.variants, "revenue");
  const hidden = usePresenting();
  const got = usePoll<Omit<Revenue, "hidden">>(version, REVENUE_POLL_MS, () => {
    if (version === "mrr") return fetchStripePlans(false).then(({ items }) => {
      const m = mrr(items);
      return m && { version, ...m, sales: items.length, change: null };
    });
    return fetchStripeSales(revenueSince(new Date()), false).then(({ sales }) => {
      const r = version === "month" ? monthRevenue(sales, new Date()) : todayRevenue(sales, new Date());
      return r && { change: null, ...r, version };
    });
  });
  useSlice("revenue", got && { ...got, hidden });
  return null;
}

/** The Cloudflare widget's version for the zone picked in Settings: its visits or traffic today, or the account's Workers. */
export function CloudflareSource(): null {
  const s = settings.use();
  const version = variantOf(s.taskbar.variants, "cloudflare");
  const { zone, account } = s.cloudflare;
  const got = usePoll<CloudflareNow>(`${version}:${zone}:${account}`, CLOUDFLARE_POLL_MS, () => {
    if (!zone) return Promise.resolve(null);
    const since = cloudflareSince(new Date());
    if (version === "workers") return fetchCloudflareWorkers(account, since, false).then(({ requests, errors }) => ({ version, requests, errors }));
    return fetchCloudflareZone(zone, since, false).then((z) =>
      version === "traffic" ? { version, requests: z.requests, bytes: z.bytes } : { version, uniques: z.uniques, pageViews: z.pageViews },
    );
  });
  useSlice("cloudflare", got);
  return null;
}
