import { ArrowCircleUp, Gift, X } from "../../ui/iconset";
import { openOn } from "../../notch/nav";
import { NOTICE_BUTTON as BUTTON, NoticeButton } from "../../notch/row/NoticeButton";
import { noticeCard } from "../../notch/row/NoticeCard";
import { t } from "../../i18n";
import type { WhatsNew } from "./model";
import { dismissWhatsNew, opened } from "./store";

const textOf = (news: NonNullable<WhatsNew>): string => {
  if (news.kind === "updated") return t("Neuerungen");
  if (news.kind === "upstream") return news.unsure ? t("Dein Fork ließ sich nicht prüfen") : t("Dein Fork hat es noch nicht veröffentlicht");
  return news.upstream ? t("Update verfügbar, {v} fehlt deinem Fork noch", { v: news.upstream }) : t("Update verfügbar");
};

/** "Crest 0.3.2" with "What's new" or "Update available" as a card, and dismiss; or "Crest 0.3.3 is out", which the fork lacks. A click on the text opens the page. */
export function whatsNewNotice(news: NonNullable<WhatsNew>, max: number) {
  const Icon = news.kind === "updated" ? Gift : ArrowCircleUp;
  const open = () => {
    opened.set(news);
    openOn("whatsnew");
  };
  return noticeCard(
    {
      key: `whatsnew:${news.kind}:${news.version}`,
      icon: <Icon size={16} weight="fill" />,
      hue: "violet",
      title: news.kind === "upstream" ? t("Crest {v} ist erschienen", { v: news.version }) : `Crest ${news.version}`,
      text: textOf(news),
      onOpen: open,
      hoverOpen: open,
      actionsWidth: BUTTON,
      actions: (
        <NoticeButton label={t("Ausblenden")} onClick={() => dismissWhatsNew(news)}>
          <X size={12} weight="bold" />
        </NoticeButton>
      ),
    },
    max,
  );
}
