// The bar's Cloudflare widget: today's visits, traffic or Workers of the zone picked in Settings (cloudflare.rs). Pure, so the rules
// can be tested without the app around them.

/** The zone picked in Settings → Connections, with its name and account for the dashboard and the Workers. */
export interface CloudflareZone {
  zone: string;
  zoneName: string;
  account: string;
}

/** What the bar draws for each version. */
export type CloudflareNow =
  | { version: "visits"; uniques: number; pageViews: number }
  | { version: "traffic"; requests: number; bytes: number }
  | { version: "workers"; requests: number; errors: number };

/** The widget's poll; Rust caches a little under it. */
export const CLOUDFLARE_POLL_MS = 5 * 60_000;

/** Local midnight in UTC as Rust takes it, `2026-11-28T23:00:00Z`: Cloudflare counts by UTC hour, the widget by the PC's day. */
export const cloudflareSince = (now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString().replace(/\.\d{3}Z$/, "Z");

/** Where a click opens the dashboard: the zone's page in its account; null before a zone is picked. */
export const dashboardZone = (c: CloudflareZone): { account: string; zone: string } | null => (c.zone && c.account && c.zoneName ? { account: c.account, zone: c.zoneName } : null);

/** A saved zone as a valid one: each field a text, empty when it was anything else. */
export function normalizeCloudflare(v: unknown): CloudflareZone {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const text = (k: keyof CloudflareZone) => (typeof o[k] === "string" ? (o[k] as string) : "");
  return { zone: text("zone"), zoneName: text("zoneName"), account: text("account") };
}
