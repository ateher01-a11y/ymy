import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getFreightIndex, PUBLIC_INDICES, type IndexLane } from "@/lib/freight-index";
import { cityById, cityName } from "@/lib/geo";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatMoney } from "@/lib/money";
import { pageMeta } from "@/lib/seo";
import { PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/freight/index">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = (await getDictionary(lang)).bx.index;
  const copy = await pageCopy(lang, "freightIndex");
  return pageMeta({ lang, path: "/freight/index", title: copy.title ?? t.title, description: copy.description ?? t.intro });
}

export default async function FreightIndexPage({ params }: PageProps<"/[lang]/freight/index">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "freightIndex");
  const t = dict.bx.index;
  return (
    <div className="space-y-6">
      <PageLd lang={lang} dict={dict} path="/freight/index" name={t.title} description={t.intro} parents={[{ path: "/freight", name: dict.bx.index.freight }]} />
      <nav className="text-sm text-muted"><Link href={`/${lang}/freight`} className="hover:underline">{dict.bx.index.freight}</Link> / {t.title}</nav>
      <div>
        <h1 className="text-2xl font-bold text-navy">{copy.h1 ?? t.title}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{copy.intro ?? t.intro}</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-200" />}>
        <Index lang={lang} dict={dict} />
      </Suspense>
      <section className="border border-line bg-white p-5">
        <h2 className="mb-2 font-semibold">{t.public}</h2>
        <p className="mb-2 text-xs text-muted">{t.publicHint}</p>
        <ul className="grid gap-1 text-sm sm:grid-cols-2">{PUBLIC_INDICES.map((x) => <li key={x.name}><a href={x.url} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">{x.name} ↗</a></li>)}</ul>
      </section>
    </div>
  );
}

function Spark({ pts }: { pts: number[] }) {
  if (pts.length < 2) return <span className="text-xs text-muted">—</span>;
  const min = Math.min(...pts), max = Math.max(...pts), w = 120, h = 28;
  const xy = pts.map((v, i) => `${((i / (pts.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / (max - min || 1)) * (h - 4)).toFixed(1)}`).join(" ");
  return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><polyline points={xy} fill="none" stroke="#364F9D" strokeWidth="1.5" /></svg>;
}

async function Index({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.bx.index;
  const lanes = await getFreightIndex();
  const place = (id: string, kind: string) => (kind === "REF" ? (cityById(id) ? cityName(cityById(id)!, lang) : id) : countryName(id, lang));
  const modes = dict.bx.track.modes as Record<string, string>;
  const table = (list: IndexLane[], title: string, hint: string, id: string) => (
    <section className="border border-line bg-white p-5" data-testid={id}>
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-3 text-xs text-muted">{hint}</p>
      {list.length === 0 ? <p className="text-sm text-muted">{t.empty}</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-muted"><tr><th className="text-start">{t.lane}</th><th className="text-start">{t.mode}</th><th className="text-end">{t.now}</th><th className="text-end">{t.change}</th><th className="text-end">{t.trend}</th><th className="text-end">{t.sample}</th></tr></thead>
            <tbody>
              {list.map((l) => {
                const last = l.points[l.points.length - 1];
                const prev = l.points[l.points.length - 2];
                const ch = prev ? ((last.usd - prev.usd) / prev.usd) * 100 : null;
                return (
                  <tr key={l.lane + l.unit} className="border-t border-line">
                    <td className="py-1.5">{place(l.from, l.kind)} → {place(l.to, l.kind)}</td>
                    <td>{modes[l.mode] ?? l.mode}</td>
                    <td className="text-end font-medium">{formatMoney(last.usd, "USD", lang)} <span className="text-xs text-muted">/ {l.unit}</span></td>
                    <td className={`text-end ${ch == null ? "text-muted" : ch > 0 ? "text-red-700" : ch < 0 ? "text-emerald-700" : ""}`}>{ch == null ? "—" : `${ch > 0 ? "+" : ""}${ch.toFixed(1)}%`}</td>
                    <td className="text-end"><Spark pts={l.points.map((p) => p.usd)} /></td>
                    <td className="text-end text-xs text-muted">{last.sample}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
  const week = lanes.flatMap((l) => l.points).reduce<Date | null>((m, p) => (!m || p.week > m ? p.week : m), null);
  return (
    <>
      {week && <p className="text-sm text-muted">{t.week.replace("{date}", new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "UTC" }).format(week))}</p>}
      {table(lanes.filter((l) => l.kind === "REF"), t.ref, t.refHint, "index-ref")}
      {table(lanes.filter((l) => l.kind === "MKT"), t.market, t.marketHint, "index-market")}
    </>
  );
}
