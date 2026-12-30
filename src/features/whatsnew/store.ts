import { markSeen, useUnseen } from "../../lib/changelog";
import { createStore } from "../../lib/store";
import { update } from "../../lib/update";
import { offered, upstreamNews } from "../../lib/updateCheck";
import { whatsNew, type WhatsNew } from "./model";

/** An offered version the user waved away: no notice for it again, the next one gets its own. */
const dismissed = createStore<string | null>(null, { persist: "update-dismissed" });

/** The last upstream version announced: seen once, it is not announced again. */
const announced = createStore<string | null>(null, { persist: "upstream-announced" });

/** The notice the page was opened from; the page marks it seen, so it keeps its own copy. */
export const opened = createStore<WhatsNew>(null);

export function useWhatsNew(): WhatsNew {
  const unseen = useUnseen();
  const u = update.use();
  return whatsNew({
    available: offered(u),
    dismissed: dismissed.use(),
    unseen: unseen[0]?.version ?? null,
    // Not over a download: the notice of the version it installs has just been seen.
    upstream: u.phase === "downloading" ? null : upstreamNews(u),
    announced: announced.use(),
  });
}

/** The ✕ on the notice, or the page it opens: either way it has been seen. */
export function dismissWhatsNew(news: NonNullable<WhatsNew>) {
  if (news.kind === "updated") return markSeen();
  if (news.kind === "available") dismissed.set(news.version);
  const upstream = news.kind === "upstream" ? news.version : news.upstream;
  if (upstream) announced.set(upstream);
}
