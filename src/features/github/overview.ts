// The GitHub widget's Overview: the stars, open pull requests and open issues of one repo, or of all the user's own (github.rs
// `github_overview`). Pure, so the rules can be tested without the app around them.

/** What Rust reads, every 5 minutes while the widget is on the bar. */
export interface GithubOverview {
  stars: number;
  prs: number;
  issues: number;
  fetchedAt: number;
}

/** The widget's poll; Rust caches a little under it, so each poll reads GitHub again. */
export const OVERVIEW_POLL_MS = 5 * 60_000;

/** A count read at a glance: whole up to 999, then k and M with one decimal while it is under 10. */
export function compactCount(n: number): string {
  const unit = (v: number, s: string) => (v < 9.95 ? `${+v.toFixed(1)}${s}` : `${Math.round(v)}${s}`);
  if (n < 1000) return String(n);
  if (Math.round(n / 1000) < 1000) return unit(n / 1000, "k");
  return unit(n / 1_000_000, "M");
}

/** What the overview reads: the repo picked (`owner/name`), else the user, whose own repos it adds up; null without either. */
export function overviewScope(g: { user: string; repo: string }): string | null {
  return g.repo.trim() || g.user.trim() || null;
}
