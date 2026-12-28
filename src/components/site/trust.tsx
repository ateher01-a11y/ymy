import Link from "next/link";
import type { Dictionary, Locale } from "@/lib/i18n";
import { embedUrl, trustLevel } from "@/lib/trust";

type C = { id: string; verified: boolean; verifyLevel: number; auditReportUrl: string | null; auditBy: string | null; auditAt: Date | null; videoUrl: string | null; tourUrl: string | null };

/** Small badge "Level 2 · visited" for tiles and headers. */
export function LevelBadge({ c, dict }: { c: Pick<C, "verified" | "verifyLevel" | "auditReportUrl">; dict: Dictionary }) {
  const lvl = trustLevel(c);
  if (lvl === 0) return null;
  const color = lvl === 3 ? "bg-emerald-700" : lvl === 2 ? "bg-emerald-600" : "bg-navy";
  return <span className={`inline-flex items-center gap-1 ${color} px-2 py-0.5 text-[11px] font-bold text-white`} data-testid="trust-level" data-level={lvl}>✓ {dict.bx.trust.levelShort.replace("{n}", String(lvl))} · {dict.bx.trust.levels[String(lvl) as "1"]}</span>;
}

/** Verification ladder, audit report, video and 360° tour on the supplier page. */
export function TrustPanel({ c, lang, dict, stats }: { c: C; lang: Locale; dict: Dictionary; stats: { asked: number; rate: number | null; medianHours: number | null } }) {
  const x = dict.bx.trust;
  const lvl = trustLevel(c);
  const video = embedUrl(c.videoUrl);
  const tour = embedUrl(c.tourUrl);
  return (
    <section className="space-y-4" data-testid="trust-panel">
      <ol className="grid gap-2 sm:grid-cols-3">
        {(["1", "2", "3"] as const).map((k) => {
          const done = lvl >= Number(k);
          return (
            <li key={k} className={`border px-3 py-2 text-sm ${done ? "border-emerald-600 bg-emerald-50" : "border-line text-muted"}`}>
              <div className="font-semibold">{done ? "✓" : "○"} {x.levelShort.replace("{n}", k)} · {x.levels[k]}</div>
              <div className="text-xs">{x.levelHints[k]}</div>
            </li>
          );
        })}
      </ol>
      {c.auditReportUrl && lvl >= 3 && (
        <p className="text-sm" data-testid="audit-report">
          📄 <a href={c.auditReportUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">{x.auditReport}</a>
          {c.auditBy && ` · ${c.auditBy}`}{c.auditAt && ` · ${new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(c.auditAt)}`}
        </p>
      )}
      <p className="text-sm text-muted" data-testid="response-stats">
        {stats.asked > 0 && stats.rate != null
          ? x.response.replace("{rate}", String(Math.round(stats.rate * 100))).replace("{hours}", stats.medianHours != null ? (stats.medianHours < 1 ? "<1" : String(Math.round(stats.medianHours))) : "—")
          : x.noResponseData}
        {" · "}<Link href={`/${lang}/check?id=${c.id}`} className="text-brand hover:underline">{x.dossier} →</Link>
      </p>
      {(c.videoUrl || c.tourUrl) && (
        <div className="grid gap-4 md:grid-cols-2">
          {c.videoUrl && (
            <figure data-testid="company-video">
              {video ? <iframe src={video} title={x.video} className="aspect-video w-full border border-line" allow="fullscreen; picture-in-picture" loading="lazy" /> : <a href={c.videoUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">▶ {x.video}</a>}
              <figcaption className="mt-1 text-xs text-muted">{x.video}</figcaption>
            </figure>
          )}
          {c.tourUrl && (
            <figure data-testid="company-tour">
              {tour ? <iframe src={tour} title={x.tour} className="aspect-video w-full border border-line" allow="fullscreen; xr-spatial-tracking; gyroscope; accelerometer" loading="lazy" /> : <a href={c.tourUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">🌐 {x.tour}</a>}
              <figcaption className="mt-1 text-xs text-muted">{x.tour}</figcaption>
            </figure>
          )}
        </div>
      )}
    </section>
  );
}
