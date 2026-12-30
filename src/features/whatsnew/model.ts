import type { UpstreamNews } from "../../lib/updateCheck.ts";
import { compareVersions } from "../../lib/versions.ts";

/**
 * What the closed notch announces: a version of the fork the updater found (with `upstream`, a still newer one there that it
 * lacks), a newer upstream version alone (`unsure`: the fork could not be asked), or the changes of the version just installed.
 */
export type WhatsNew =
  | { kind: "available"; version: string; upstream?: string }
  | { kind: "upstream"; version: string; unsure?: true }
  | { kind: "updated"; version: string }
  | null;

/**
 * An update on offer wins (it asks for a click), unless its version was waved away; then an upstream version newer than the
 * last one announced, so each is announced once however often the check finds it; otherwise the newest version
 * not seen since the last update. A fresh install has nothing unseen (src/lib/changelog.ts), and the Store build
 * never finds an update itself.
 */
export function whatsNew(p: { available: string | null; dismissed: string | null; unseen: string | null; upstream?: UpstreamNews; announced?: string | null }): WhatsNew {
  const upstream = p.upstream && p.upstream.kind !== "failed" ? p.upstream : null;
  if (p.available && p.available !== p.dismissed) return { kind: "available", version: p.available, ...(upstream && { upstream: upstream.version }) };
  if (upstream && (!p.announced || compareVersions(upstream.version, p.announced) > 0))
    return { kind: "upstream", version: upstream.version, ...(upstream.kind === "unsure" && { unsure: true as const }) };
  if (p.unseen) return { kind: "updated", version: p.unseen };
  return null;
}
