import bundled from "../changelog.json";
import { firstRun } from "../settings/store";
import type { ChangelogEntry } from "../platform/services";
import { createStore } from "./store";
import { update } from "./update";
import { between, compareVersions } from "./versions";

export { between } from "./versions";

/*
 * "What's new": the changelog ships with the app (src/changelog.json). After an update,
 * every version since the last one you saw is new (skipped updates included) and a dot
 * on the gear and a line in the closed notch (features/whatsnew) point to it. Nothing opens by itself.
 */
export const changelog: ChangelogEntry[] = bundled;

/** Last version whose changes were seen. */
const seen = createStore<string | null>(null, { persist: "changelog-seen" });

/**
 * First start of a version with changelog support: a fresh install has nothing new;
 * an update from an older version (no "seen" yet) gets the current version's changes.
 */
function initSeen() {
  const current = update.get().current;
  if (!current || seen.get() !== null) return;
  seen.set(firstRun ? current : (changelog.find((e) => compareVersions(e.version, current) < 0)?.version ?? "0.0.0"));
}
update.subscribe(initSeen);
initSeen();

/** Versions not seen yet (newest first). Empty = no dot. */
export function useUnseen(): ChangelogEntry[] {
  const from = seen.use();
  const current = update.use().current;
  if (!current || from === null) return [];
  return between(changelog, from, current);
}

export function markSeen() {
  const current = update.get().current;
  if (current) seen.set(current);
}
