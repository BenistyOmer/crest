import { ArrowSquareOut } from "../../ui/iconset";
import type { UpstreamNews } from "../../lib/updateCheck";
import { openUpstreamRelease } from "../../platform/services";
import { t } from "../../i18n";
import { Button } from "../../ui/controls";

/** What Settings and the notice's page say about upstream's newest version. */
export function upstreamText(news: NonNullable<UpstreamNews>): string {
  if (news.kind === "failed") return t("Das originale Crest ließ sich nicht prüfen, später erneut versuchen");
  if (news.kind === "unsure") return t("Crest {v} ist erschienen, aber dein Fork ließ sich nicht prüfen", { v: news.version });
  return t("Crest {v} ist erschienen, aber dein Fork hat es noch nicht veröffentlicht", { v: news.version });
}

/** Upstream's release page: all there is to do about it here, since only the fork's releases install. */
export function UpstreamButton({ version }: { version: string }) {
  return (
    <Button icon={ArrowSquareOut} onClick={() => openUpstreamRelease(version)}>
      {t("Release ansehen")}
    </Button>
  );
}
