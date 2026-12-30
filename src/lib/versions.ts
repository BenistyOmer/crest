/*
 * The fork's versions: `<upstream base>-fork.<n>`. A fork version holds its upstream base, so it comes after it:
 * 1.5.1 < 1.5.1-fork.1 < 1.5.1-fork.10 < 1.5.2 < 1.5.2-fork.1. The updater itself (Rust) goes by semver, where a suffix comes
 * before its base; among fork versions, the only ones it is offered, both orders are the same.
 */

/** "1.5.1-fork.2" → [1, 5, 1, 2]; a plain version has 0 as its last. */
function parts(version: string): number[] {
  const [base, suffix = ""] = version.split(/-(.*)/s);
  const [major = 0, minor = 0, patch = 0] = base.split(".").map(Number);
  return [major, minor, patch, Number(/^fork\.(\d+)$/.exec(suffix)?.[1] ?? 0)];
}

/** -1 / 0 / 1, numeric per part ("1.10.0" > "1.9.0"). */
export function compareVersions(a: string, b: string): number {
  const pa = parts(a);
  const pb = parts(b);
  for (let i = 0; i < pa.length; i++) {
    const d = pa[i] - pb[i];
    if (d) return Math.sign(d);
  }
  return 0;
}

/** The upstream version a version is built on: "1.5.1" for "1.5.1-fork.2". */
export const baseVersion = (version: string): string => version.split("-")[0];

/** Entries after `from` up to and including `to`. */
export function between<T extends { version: string }>(entries: T[], from: string | null, to: string): T[] {
  return entries.filter((e) => compareVersions(e.version, to) <= 0 && (!from || compareVersions(e.version, from) > 0));
}
