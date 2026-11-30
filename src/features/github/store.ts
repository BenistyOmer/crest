import { askNotch } from "../../lib/tauriTransport";
import { isNotchWindow } from "../../lib/windowKind";
import { useEffect, useState } from "react";
import { createStore } from "../../lib/store";
import { rowVisible } from "../../notch/row/visibility";
import { fetchGithub, fetchGithubOverview, type GithubContributions } from "../../platform/services";
import { OVERVIEW_POLL_MS, overviewScope } from "./overview";
import { settings } from "../../settings/store";
import { onBarShows } from "../taskbar/barPanels";

/** Rust caches for an hour; asking more often would only return the cache. */
const POLL_MS = 3_600_000;

/** Calendar shared by the GitHub tool and the closed-row part; `error` is a code from Rust. */
export const github = createStore<{ data: GithubContributions | null; error: string | null; loading: boolean }>({ data: null, error: null, loading: false });

const viewers = createStore(0);
let timer: ReturnType<typeof setInterval> | null = null;
let timerUser = "";
let latest = 0;
/** The user the last request was for: a different one is always fetched at once. */
let askedUser = "";
/** One retry a few minutes after an error, then the hourly poll takes over again. */
const RETRY_MS = 4 * 60_000;
let retry: ReturnType<typeof setTimeout> | null = null;
let retried = false;

export function refreshGithub(force = false): Promise<void> {
  // The notch fetches; a token saved in the settings window forces it past Rust's cache.
  if (!isNotchWindow) {
    askNotch({ kind: "refresh", what: "github", force });
    return Promise.resolve();
  }
  const call = ++latest, user = settings.get().github.user.trim();
  askedUser = user.toLowerCase();
  github.set((g) => ({ ...g, loading: true }));
  return fetchGithub(user, force).then(
    (data) => {
      if (call !== latest) return;
      retried = false;
      github.set({ data, error: null, loading: false });
    },
    (e) => {
      if (call !== latest) return;
      // Keep the last calendar on a passing error (offline); drop it when the user or token is wrong.
      const drop = e === "not-found" || e === "no-user" || e === "token-rejected";
      github.set((g) => ({ data: drop ? null : g.data, error: String(e), loading: false }));
      if (!retried && !retry && e !== "no-user") {
        retried = true;
        retry = setTimeout(() => {
          retry = null;
          if (wanted()) void refreshGithub();
        }, RETRY_MS);
      }
    },
  );
}

function wanted(): boolean {
  const s = settings.get();
  return !!s.github.user.trim() && ((s.closed.parts.github && rowVisible.get()) || viewers.get() > 0);
}

function apply() {
  const user = settings.get().github.user.trim();
  if (!wanted()) {
    if (timer) clearInterval(timer);
    timer = null;
    if (retry) clearTimeout(retry);
    retry = null;
    if (!user && (github.get().data || github.get().error)) {
      latest++;
      askedUser = "";
      github.set({ data: null, error: null, loading: false });
    }
    return;
  }
  if (timer && timerUser === user) return;
  if (timer) clearInterval(timer);
  const { data, loading } = github.get();
  if (askedUser !== user.toLowerCase()) {
    // Another user: never show the old one's calendar, and do not wait for a request still running for it.
    retried = false;
    github.set({ data: null, error: null, loading: false });
    void refreshGithub();
  } else if (!loading && (!data || Date.now() - data.fetchedAt >= POLL_MS)) void refreshGithub();
  timer = setInterval(() => void refreshGithub(), POLL_MS);
  timerUser = user;
}
export function startGithub() {
  apply();
  settings.subscribe(apply);
  rowVisible.subscribe(apply);
  viewers.subscribe(apply);
  // A bar's panel showing GitHub counts as one more open view, so the notch fetches for it.
  onBarShows("github", (shown) => viewers.set((n) => n + (shown ? 1 : -1)));
}

/** For views that show the calendar: polling while mounted. */
export function useGithubViewer() {
  useEffect(() => {
    viewers.set((n) => n + 1);
    return () => viewers.set((n) => n - 1);
  }, []);
}

/**
 * The GitHub widget's Overview, in the notch while the widget shows it: read at once and every 5 minutes (OVERVIEW_POLL_MS), again
 * when the repo or the user changes. A passing error (offline, rate limited) keeps the last counts; a wrong repo, user or token drops them.
 */
export function useGithubOverview(): { stars: number; prs: number; issues: number } | null {
  const g = settings.use().github;
  const scope = overviewScope(g);
  const [data, setData] = useState<{ stars: number; prs: number; issues: number } | null>(null);
  useEffect(() => {
    setData(null);
    if (!scope) return;
    let live = true;
    const { user, repo } = settings.get().github;
    const read = () =>
      fetchGithubOverview(user.trim(), repo.trim(), false).then(
        ({ stars, prs, issues }) => live && setData({ stars, prs, issues }),
        (e) => live && (e === "not-found" || e === "no-user" || e === "token-rejected") && setData(null),
      );
    void read();
    const id = setInterval(() => void read(), OVERVIEW_POLL_MS);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, [scope]);
  return data;
}
