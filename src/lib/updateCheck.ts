import { baseVersion, compareVersions } from "./versions.ts";

/*
 * The two checks behind Settings, Updates and the notch's notice: the fork's releases, which can be installed, and upstream's
 * newest version, which is only announced. Each can fail without the other. Pure; update.ts runs it.
 */

export type Phase = "idle" | "checking" | "current" | "available" | "downloading" | "error";

export interface Checks {
  current: string | null;
  /** The fork's check, and the install that follows it. */
  phase: Phase;
  /** The fork's newer version, if there is one; kept as the last known while a check runs or after one failed. */
  version: string | null;
  /** The last finished check of the fork failed; unlike `phase` it stays so while the next one runs. */
  forkFailed: boolean;
  /** Upstream's newest version as last read (null: never), whether that check runs, and whether the last one failed. */
  upstream: { version: string | null; checking: boolean; failed: boolean };
}

export type Outcome<T> = { ok: true; value: T } | { ok: false };

/** `run`'s result, or a failure once it throws or takes longer than `ms`: a check that hangs must not hold up the other. */
function settle<T>(run: () => Promise<T>, ms: number): Promise<Outcome<T>> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false }), ms);
    const done = (outcome: Outcome<T>) => {
      clearTimeout(timer);
      resolve(outcome);
    };
    // In a promise's turn, so a `run` that throws outright counts as failed too.
    Promise.resolve().then(run).then((value) => done({ ok: true, value }), () => done({ ok: false }));
  });
}

/**
 * Both checks at once. The fork's result always goes first: upstream's version alone would say for a moment that the fork
 * lacks a version it is just about to offer.
 */
export async function checkBoth<T>(
  checks: { fork: () => Promise<T | null>; upstream: () => Promise<string> },
  apply: { fork: (found: Outcome<T | null>) => void; upstream: (version: Outcome<string>) => void },
  ms = 30_000,
): Promise<void> {
  const upstream = settle(checks.upstream, ms);
  apply.fork(await settle(checks.fork, ms));
  apply.upstream(await upstream);
}

export const upstreamAfter = (before: Checks["upstream"], result: Outcome<string>): Checks["upstream"] =>
  result.ok ? { version: result.value, checking: false, failed: false } : { ...before, checking: false, failed: true };

/**
 * What to say about upstream:
 * `missing`: `version` is out and no release of the fork has it. `unsure`: it is out, but the fork could not be asked.
 * `failed`: upstream could not be asked. Null: nothing newer there, or a release of the fork on offer covers it.
 */
export type UpstreamNews = { kind: "missing" | "unsure"; version: string } | { kind: "failed" } | null;

export function upstreamNews({ current, version, forkFailed, upstream }: Checks): UpstreamNews {
  const newest = upstream.version;
  // Newer than the base of what runs and of what the fork offers.
  if (newest && [current, version].every((v) => !v || compareVersions(newest, baseVersion(v)) > 0) && current)
    return { kind: forkFailed ? "unsure" : "missing", version: newest };
  return upstream.failed ? { kind: "failed" } : null;
}

/** The line under the version. `current` only when upstream was asked too and has nothing newer; otherwise `forkCurrent`. */
export function updateStatus(u: Checks): Phase | "forkCurrent" {
  if (u.phase !== "current") return u.phase;
  if (u.upstream.checking) return "checking";
  return upstreamNews(u) ? "forkCurrent" : "current";
}

/** The version on offer for the notch's notice; a check that runs again does not take it away meanwhile. */
export const offered = (u: Checks): string | null => (u.phase === "available" || (u.phase === "checking" && !u.forkFailed) ? u.version : null);
