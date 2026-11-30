import type { ReactNode } from "react";
import { locale, t } from "../../../i18n";
import { formatBytes } from "../../../lib/format";
import { measureTabular } from "../../../notch/row/measure";
import { ArrowsDownUp, DownloadSimple, Eye, Lightning, User, Warning } from "../../../ui/iconset";
import type { CloudflareNow } from "../../cloudflare/cloudflare";
import { compactCount } from "../../github/overview";
import { revenueText, type Revenue } from "../../revenue/revenue";
import { variantOf } from "../model";
import { SAMPLE_CLOUDFLARE, SAMPLE_REVENUE } from "../sampleFeed";
import type { Body, WidgetContext } from "./Widget";

/*
 * The faces of the bar's Revenue and Cloudflare widgets: an amount with its sales or change, and two figures each after its glyph.
 * As wide as their figures with every digit an 8, so a new reading moves nothing.
 */

const GLYPH = 12, INNER = 3, BETWEEN = 8;
const widest = (text: string) => measureTabular(text.replace(/\d/g, "8"));

/** What the hover label adds to the widget's name for each version. */
const REVENUE_TIP: Record<Revenue["version"], string> = {
  today: "Heute, mit der Zahl der Verkäufe",
  month: "Diesen Monat, gegenüber den gleichen Tagen im Vormonat",
  mrr: "Monatlich wiederkehrender Umsatz",
};

function revenueBody(r: Revenue): Body {
  const text = revenueText(r, locale());
  return { node: <span className="tabular whitespace-nowrap text-footnote font-medium text-label">{text}</span>, width: widest(text), tip: t(REVENUE_TIP[r.version]) };
}

/** Two figures, each after its glyph, as the GitHub widget's Overview draws its three. */
function pairs(items: { icon: ReactNode; text: string; tone?: string }[], title: string): Body {
  return {
    node: (
      <span className="flex items-center whitespace-nowrap text-footnote font-medium text-label" style={{ gap: BETWEEN }} title={title}>
        {items.map((p, i) => (
          <span key={i} className={`flex items-center ${p.tone ?? ""}`} style={{ gap: INNER }}>
            <span className="flex shrink-0">{p.icon}</span>
            <span className="tabular">{p.text}</span>
          </span>
        ))}
      </span>
    ),
    width: items.reduce((w, p, i) => w + (i ? BETWEEN : 0) + GLYPH + INNER + widest(p.text), 0),
  };
}

function cloudflareBody(c: CloudflareNow): Body {
  if (c.version === "traffic")
    return pairs(
      [
        { icon: <ArrowsDownUp size={GLYPH} />, text: compactCount(c.requests) },
        { icon: <DownloadSimple size={GLYPH} />, text: formatBytes(c.bytes) },
      ],
      t("Heute {requests} Anfragen, {bytes} ausgeliefert", { requests: c.requests, bytes: formatBytes(c.bytes) }),
    );
  if (c.version === "workers")
    return pairs(
      [
        { icon: <Lightning size={GLYPH} />, text: compactCount(c.requests) },
        { icon: <Warning size={GLYPH} />, text: compactCount(c.errors), tone: c.errors > 0 ? "text-red" : undefined },
      ],
      t("Heute {requests} Workers-Anfragen, {errors} Fehler", { requests: c.requests, errors: c.errors }),
    );
  return pairs(
    [
      { icon: <User size={GLYPH} />, text: compactCount(c.uniques) },
      { icon: <Eye size={GLYPH} />, text: compactCount(c.pageViews) },
    ],
    t("Heute {visits} Besuche, {views} Seitenaufrufe", { visits: c.uniques, views: c.pageViews }),
  );
}

/**
 * Revenue or Cloudflare in the version picked, as the bar draws it; null before the first read or while the slice is still another
 * version's, and the bar draws its icon. The Widgets page's previews draw each version's sample.
 */
export function servicePart(id: "revenue" | "cloudflare", ctx: WidgetContext): Body | null {
  if (id === "revenue") {
    const v = variantOf(ctx.variants, "revenue");
    const r = ctx.sample ? SAMPLE_REVENUE[v] : ctx.feed.revenue;
    return r && r.version === v ? revenueBody(r) : null;
  }
  const v = variantOf(ctx.variants, "cloudflare");
  const c = ctx.sample ? SAMPLE_CLOUDFLARE[v] : ctx.feed.cloudflare;
  return c && c.version === v ? cloudflareBody(c) : null;
}
