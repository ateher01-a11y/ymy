import { ExampleBadge } from "@/components/site/example";
import { connection } from "next/server";
import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { departuresDefault, findDepartures, getRouteCountries } from "@/lib/queries";
import { pageMeta } from "@/lib/seo";
import { PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/schedules">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = (await getDictionary(lang)).bx.sched;
  const copy = await pageCopy(lang, "schedules");
  return pageMeta({ lang, path: "/schedules", title: copy.title ?? t.title, description: copy.description ?? t.intro });
}

export default async function SchedulesPage({ params, searchParams }: PageProps<"/[lang]/schedules">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "schedules");
  return (
    <div className="space-y-6">
      <PageLd lang={lang} dict={dict} path="/schedules" name={dict.bx.sched.title} description={dict.bx.sched.intro} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{copy.h1 ?? dict.bx.sched.title}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{copy.intro ?? dict.bx.sched.intro}</p>
      </div>
      {/* The schedule without filters is prerendered from a cached read; the visitor's filters stream in over it. */}
      <Suspense fallback={<Schedules lang={lang} dict={dict} q={{}} />}>
        <Visitor lang={lang} dict={dict} sp={searchParams} />
      </Suspense>
    </div>
  );
}

const MODES = ["SEA", "RAIL", "ROAD", "AIR", "MULTIMODAL"] as const;

async function Visitor({ lang, dict, sp }: { lang: Locale; dict: Dictionary; sp: PageProps<"/[lang]/schedules">["searchParams"] }) {
  return <Schedules lang={lang} dict={dict} q={await sp} live />;
}

/** `live`: the visitor's view with its filters (fresh reads); without it, the cached default view. */
async function Schedules({ lang, dict, q, live = false }: { lang: Locale; dict: Dictionary; q: Awaited<PageProps<"/[lang]/schedules">["searchParams"]>; live?: boolean }) {
  const t = dict.bx.sched;
  const s = (k: string) => (typeof q[k] === "string" && q[k] ? String(q[k]) : undefined);
  const from = s("from"), to = s("to"), mode = MODES.find((m) => m === s("mode"));
  const weeks = Math.min(12, Math.max(1, Number(s("weeks") ?? 8) || 8));
  const { countries, trips } = live ? await visitorView() : await departuresDefault(weeks);
  async function visitorView() {
    await connection();
    const [countries, trips] = await Promise.all([getRouteCountries(), findDepartures({ from, to, mode, weeks })]);
    return { countries, trips };
  }
  const modes: Record<string, string> = { ...dict.bx.track.modes, MULTIMODAL: dict.bx.ft.multimodal };
  const date = (d: Date) => new Intl.DateTimeFormat(lang, { weekday: "short", day: "numeric", month: "short" }).format(d);
  const sel = "border border-line bg-white px-3 py-2 text-sm";
  const all = [...new Set([...countries.from, ...countries.to])].sort();
  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted">{t.from}<select name="from" defaultValue={from ?? ""} className={`${sel} block`}><option value="">{t.any}</option>{all.map((c) => <option key={c} value={c}>{countryName(c, lang)}</option>)}</select></label>
        <label className="text-xs text-muted">{t.to}<select name="to" defaultValue={to ?? ""} className={`${sel} block`}><option value="">{t.any}</option>{all.map((c) => <option key={c} value={c}>{countryName(c, lang)}</option>)}</select></label>
        <label className="text-xs text-muted">{t.mode}<select name="mode" defaultValue={mode ?? ""} className={`${sel} block`}><option value="">{t.any}</option>{MODES.map((m) => <option key={m} value={m}>{modes[m]}</option>)}</select></label>
        <label className="text-xs text-muted">{t.weeks}<select name="weeks" defaultValue={String(weeks)} className={`${sel} block`}>{[2, 4, 8, 12].map((w) => <option key={w} value={w}>{w}</option>)}</select></label>
        <button className="bg-brand px-5 py-2 text-white">{t.show}</button>
      </form>
      {trips.length === 0 ? (
        <p className="border border-dashed border-line bg-tile-light p-6 text-center text-muted">{t.empty} <Link href={`/${lang}/freight/tenders/new`} className="text-brand underline">{t.tender}</Link></p>
      ) : (
        <div className="overflow-x-auto border border-line bg-white" data-testid="schedule">
          <table className="w-full text-sm">
            <thead className="bg-tile-light text-xs text-muted"><tr><th className="p-2 text-start">{t.departs}</th><th className="p-2 text-start">{t.route}</th><th className="p-2 text-start">{t.mode}</th><th className="p-2 text-start">{t.carrier}</th><th className="p-2 text-end">{t.transit}</th><th className="p-2 text-start">{t.arrives}</th><th className="p-2 text-end">{t.space}</th><th className="p-2 text-end">{t.price}</th></tr></thead>
            <tbody>
              {trips.map((o) => {
                const arr = new Date(o.departsAt!.getTime() + o.transitDays * 86400_000);
                return (
                  <tr key={o.id} className="border-t border-line hover:bg-tile-light/50">
                    <td className="p-2 font-medium">{date(o.departsAt!)}{o.hot && <span className="ms-1 bg-ymyred px-1 text-[10px] text-white">HOT</span>}</td>
                    <td className="p-2"><Link href={`/${lang}/logistics/${o.id}`} className="text-brand hover:underline">{o.origin} → {o.destination}</Link>{o.via.length > 0 && <span className="block text-xs text-muted">{t.via} {o.via.join(", ")}</span>}</td>
                    <td className="p-2">{modes[o.mode] ?? o.mode}</td>
                    <td className="p-2">{o.carrier.name}{o.carrier.verified && <span className="ms-1 text-emerald-700" title="verified">✓</span>} <ExampleBadge of={o.carrier} dict={dict} /></td>
                    <td className="p-2 text-end">{o.transitDays} {t.days}</td>
                    <td className="p-2">{date(arr)}</td>
                    <td className="p-2 text-end">{formatNumber(o.capacity, lang)} {o.capacityUnit}</td>
                    <td className="p-2 text-end">{formatMoney(o.price, o.currency, lang)} / {o.capacityUnit}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">{t.note} <Link href={`/${lang}/track`} className="text-brand hover:underline">{dict.bx.track.menu}</Link> · <Link href={`/${lang}/freight/index`} className="text-brand hover:underline">{dict.bx.index.menu}</Link></p>
    </div>
  );
}
