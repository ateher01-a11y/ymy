import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, countryName } from "@/lib/money";
import { BENCHMARKS, EXCHANGES, EXCHANGE, type Benchmark, type Exchange } from "@/lib/commodities";
import { getWorldStats } from "@/lib/commodities-server";
import { benchName, monthLabel, pct } from "@/components/site/world-price";
import { PageTitle, flag } from "@/components/site/blocks";
import { sectionMeta } from "@/lib/seo";
import { PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/exchanges", (d) => d.seo.exchanges);

const GROUPS: Benchmark["group"][] = ["energy", "metals", "agri", "fertilizers", "wood"];
const REGIONS: Exchange["region"][] = ["europe", "americas", "asia", "cis", "mena", "africa"];

export default async function ExchangesPage({ params }: PageProps<"/[lang]/exchanges">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "exchanges");
  const d = dict.world.page;
  return (
    <div>
      <PageLd lang={lang} dict={dict} path="/exchanges" name={d.title} description={d.intro} />
      <PageTitle>{copy.h1 ?? d.title}</PageTitle>
      <p className="-mt-4 mb-8 max-w-3xl text-muted">{copy.intro ?? d.intro}</p>
      <Suspense fallback={<div className="h-96" />}>
        <Benchmarks lang={lang} dict={dict} />
      </Suspense>
      <Exchanges lang={lang} dict={dict} />
    </div>
  );
}

async function Benchmarks({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const d = dict.world;
  const { stats, imp } = await getWorldStats();
  const change = (a: number, b: number | null) => {
    if (b == null || !b) return "—";
    const v = (a / b - 1) * 100;
    return <span className={v > 0 ? "text-emerald-700" : v < 0 ? "text-red-700" : ""}>{v > 0 ? "+" : v < 0 ? "−" : ""}{pct(v, lang)}</span>;
  };
  const month = [...stats.values()].reduce((m, s) => (s.month > m ? s.month : m), "");
  return (
    <section className="mb-12" data-testid="benchmarks">
      <h2 className="mb-2 text-2xl text-black">{d.page.benchTitle}</h2>
      <p className="mb-4 text-sm text-muted">
        {month ? d.page.updated.replace("{month}", monthLabel(month, lang)).replace("{source}", imp?.note ?? "World Bank") : d.page.empty}
      </p>
      {GROUPS.map((g) => {
        const list = BENCHMARKS.filter((b) => b.group === g && stats.has(b.code));
        if (!list.length) return null;
        return (
          <div key={g} className="mb-6 overflow-x-auto">
            <h3 className="mb-2 font-bold text-navy">{d.groups[g]}</h3>
            <table className="w-full min-w-[760px] border border-line text-sm">
              <thead className="bg-tile-light text-left text-muted">
                <tr>
                  <th className="p-2">{d.page.colName}</th>
                  <th className="p-2 text-end">{d.page.colPrice}</th>
                  <th className="p-2 text-end">{d.mom}</th>
                  <th className="p-2 text-end">{d.yoy}</th>
                  <th className="p-2 text-end">{d.avg12}</th>
                  <th className="p-2">{d.exchanges}</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {list.map((b) => {
                  const s = stats.get(b.code)!;
                  const unit = d.units[b.unit as keyof typeof d.units] ?? b.unit;
                  return (
                    <tr key={b.code} className="border-t border-line" data-testid="bench-row" data-code={b.code}>
                      <td className="p-2"><b>{benchName(b, lang)}</b><div className="text-xs text-muted">{b.basis}</div></td>
                      <td className="whitespace-nowrap p-2 text-end">{formatMoney(s.last, "USD", lang)} / {unit}</td>
                      <td className="p-2 text-end">{change(s.last, s.prev)}</td>
                      <td className="p-2 text-end">{change(s.last, s.yearAgo)}</td>
                      <td className="whitespace-nowrap p-2 text-end">{formatMoney(s.avg12, "USD", lang)}</td>
                      <td className="p-2 text-xs">{b.exchanges.map((id, i) => <span key={id}>{i > 0 && ", "}<a href={`#${id}`} className="text-brand hover:underline">{EXCHANGE.get(id)?.name.replace(/^CME Group: /, "") ?? id}</a></span>)}</td>
                      <td className="whitespace-nowrap p-2"><Link href={`/${lang}/catalog?bench=${b.code}`} className="text-brand hover:underline">{d.page.goods} →</Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
    </section>
  );
}

function Exchanges({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const d = dict.world.page;
  return (
    <section data-testid="exchanges">
      <h2 className="mb-2 text-2xl text-black">{d.exchTitle}</h2>
      <p className="mb-6 max-w-3xl text-sm text-muted">{d.exchIntro.replace("{n}", String(EXCHANGES.length))}</p>
      {REGIONS.map((r) => (
        <div key={r} className="mb-8">
          <h3 className="mb-3 font-bold text-navy">{d.regions[r]}</h3>
          <div className="grid gap-4 md:grid-cols-2">
            {EXCHANGES.filter((e) => e.region === r).map((e) => (
              <article key={e.id} id={e.id} className="scroll-mt-4 border border-line p-4" data-testid="exchange">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <a href={e.url} target="_blank" rel="noopener noreferrer" className="font-bold text-navy hover:underline">{e.name}</a>
                  <span className="text-sm text-muted">{flag(e.country)} {countryName(e.country, lang)}, {e.city}</span>
                </div>
                <p className="mt-2 text-sm"><span className="text-muted">{d.goods}: </span>{e.goods.join(", ")}</p>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  <span className="border border-line bg-tile-light px-2 py-0.5">{d.data[e.data]}</span>
                  <span className={`border px-2 py-0.5 ${e.status === "benchmark" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"}`}>{d.status[e.status]}</span>
                </div>
              </article>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}
