import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { getLogisticsOffers, getRouteCountries, logisticsDefault } from "@/lib/queries";
import { OfferCard } from "@/components/cards";
import { sectionMeta } from "@/lib/seo";
import { ListLd, PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/logistics", (d) => d.seo.logistics);

export default async function LogisticsPage({ params, searchParams }: PageProps<"/[lang]/logistics">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "logistics");

  return (
    <div>
      <PageLd lang={lang} dict={dict} path="/logistics" name={dict.logistics.title} description={dict.logistics.subtitle} type="CollectionPage" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{copy.h1 ?? dict.logistics.title}</h1>
          <p className="mb-6 mt-1 max-w-3xl text-slate-600">{copy.intro ?? dict.logistics.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2">
        <Link href={`/${lang}/freight`} className="rounded-md border border-blue-700 px-4 py-2 font-semibold text-blue-700 hover:bg-blue-50" data-testid="find-delivery">🔎 {dict.logistics.findDelivery}</Link>
        <Link href={`/${lang}/logistics/new`} className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">+ {dict.logistics.publish}</Link>
        </div>
      </div>
      {/* Open offers without filters are prerendered from a cached read; the visitor's filters stream in over them. */}
      <Suspense fallback={<List lang={lang} dict={dict} sp={{}} />}>
        <Visitor lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type SP = Awaited<PageProps<"/[lang]/logistics">["searchParams"]>;

async function Visitor({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/logistics">["searchParams"] }) {
  return <List lang={lang} dict={dict} sp={await searchParams} live />;
}

/** `live`: the visitor's view with its filters (fresh reads); without it, the cached default view, which alone carries the list markup. */
async function List({ lang, dict, sp, live = false }: { lang: Locale; dict: Dictionary; sp: SP; live?: boolean }) {
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const f = { mode: str(sp.mode), from: str(sp.from), to: str(sp.to), hotOnly: sp.hot === "1", q: str(sp.q) };
  const { offers, countries } = live
    ? await Promise.all([getLogisticsOffers(f), getRouteCountries()]).then(([offers, countries]) => ({ offers, countries }))
    : await logisticsDefault();
  const l = dict.logistics;
  const field = "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  const byName = (codes: string[]) => codes.map((c) => ({ c, n: countryName(c, lang) })).sort((a, b) => a.n.localeCompare(b.n, lang));
  return (
    <>
      <form action={`/${lang}/logistics`} className="mb-4 flex flex-wrap items-center gap-2">
        <input name="q" type="search" defaultValue={f.q} placeholder={dict.launch.city} aria-label={dict.launch.city} className={field} />
        <select name="mode" defaultValue={f.mode ?? ""} className={field}>
          <option value="">{l.filters.mode}</option>
          {Object.entries(l.mode).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select name="from" defaultValue={f.from ?? ""} className={field}>
          <option value="">{l.filters.from}</option>
          {byName(countries.from).map(({ c, n }) => <option key={c} value={c}>{n}</option>)}
        </select>
        <select name="to" defaultValue={f.to ?? ""} className={field}>
          <option value="">{l.filters.to}</option>
          {byName(countries.to).map(({ c, n }) => <option key={c} value={c}>{n}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="hot" value="1" defaultChecked={f.hotOnly} /> 🔥 {l.filters.hot}</label>
        <button className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white">{l.filters.apply}</button>
        {(f.mode || f.from || f.to || f.hotOnly) && <Link href={`/${lang}/logistics`} className="px-2 text-sm text-slate-600 hover:underline">{l.filters.reset}</Link>}
      </form>
      {!live && <ListLd lang={lang} name={l.title} items={offers.map((o) => ({ path: `/logistics/${o.id}`, name: `${o.origin} → ${o.destination}` }))} />}
      <p className="mb-3 text-sm text-slate-500">{l.found}: {offers.length}</p>
      {offers.length === 0 ? <p className="text-slate-500">{l.empty}</p> : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {offers.map((o) => <OfferCard key={o.id} o={o} lang={lang} dict={dict} />)}
        </div>
      )}
    </>
  );
}
