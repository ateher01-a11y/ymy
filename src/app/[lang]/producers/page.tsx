import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { cacheLife, cacheTag } from "next/cache";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatNumber } from "@/lib/money";
import { INDUSTRIES, INDUSTRY, industryName } from "@/lib/producers";
import { PageTitle, flag } from "@/components/site/blocks";
import { pageMeta } from "@/lib/seo";
import { ListLd, PageLd } from "@/components/site/page-ld";

const PER_PAGE = 60;
type ProducerFilter = { q: string; country: string; industry: string; page: number };

async function findProducers({ q, country, industry, page }: ProducerFilter) {
  const visible: Prisma.ProducerWhereInput = { hidden: false, companyId: null };
  const where: Prisma.ProducerWhereInput = {
    ...visible,
    ...(country ? { country } : {}),
    ...(industry ? { industries: { has: industry } } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { nativeName: { contains: q, mode: "insensitive" } }, { domain: { contains: q.toLowerCase() } }] } : {}),
  };
  const [total, list, countries, inds] = await Promise.all([
    db.producer.count({ where }),
    db.producer.findMany({ where, orderBy: [{ heavy: "desc" }, { name: "asc" }], skip: (page - 1) * PER_PAGE, take: PER_PAGE, select: { slug: true, name: true, country: true, city: true, industries: true } }),
    db.producer.groupBy({ by: ["country"], where: { ...visible, ...(industry ? { industries: { has: industry } } : {}) }, _count: true }),
    country
      ? db.$queryRaw<{ k: string; n: bigint }[]>`SELECT unnest(industries) AS k, count(*) AS n FROM "Producer" WHERE NOT hidden AND "companyId" IS NULL AND country = ${country} GROUP BY 1`
      : db.$queryRaw<{ k: string; n: bigint }[]>`SELECT unnest(industries) AS k, count(*) AS n FROM "Producer" WHERE NOT hidden AND "companyId" IS NULL GROUP BY 1`,
  ]);
  return { total, list, countries: countries.map((c) => ({ country: c.country, n: c._count })), inds: inds.map((r): [string, number] => [r.k, Number(r.n)]) };
}

/** The directory's first page without filters, cached hourly (the producers are refreshed by an import, not by visitors). */
async function producersDefault() {
  "use cache";
  cacheLife("hours");
  cacheTag("producers");
  return findProducers({ q: "", country: "", industry: "", page: 1 });
}
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/**
 * The list itself is worth indexing (manufacturers of a country); a search, an industry filter or page 2+
 * is a copy of it, kept out of the index with "follow" so the links still count.
 */
export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/producers">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const sp = await searchParams;
  const t = (await getDictionary(lang)).producers;
  const copy = await pageCopy(lang, "producers");
  const country = one(sp.country)?.toUpperCase();
  const cn = country && /^[A-Z]{2}$/.test(country) ? countryName(country, lang) : "";
  const filtered = Boolean(one(sp.q) || one(sp.industry) || (Number(one(sp.page)) || 1) > 1);
  return pageMeta({
    lang,
    path: cn ? `/producers?country=${country!.toLowerCase()}` : "/producers",
    title: cn ? t.seoCountryTitle.replace("{country}", cn) : copy.title ?? t.seoTitle,
    description: cn ? t.seoCountryDescription.replace("{country}", cn) : copy.description ?? t.seoDescription,
    noindex: filtered,
  });
}

export default async function ProducersPage({ params, searchParams }: PageProps<"/[lang]/producers">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "producers");
  return (
    <div>
      <PageTitle>{copy.h1 ?? dict.producers.title}</PageTitle>
      <p className="-mt-4 mb-6 max-w-3xl text-muted">{copy.intro ?? dict.producers.intro}</p>
      {/* The whole directory's first page is prerendered from a cached read; a country, an industry, a search or page 2+ streams in over it. */}
      <Suspense fallback={<><DirectoryLd lang={lang} dict={dict} country="" /><Directory lang={lang} dict={dict} sp={{}} /></>}>
        <Visitor lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

type SP = Awaited<PageProps<"/[lang]/producers">["searchParams"]>;

async function Visitor({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/producers">["searchParams"] }) {
  const sp = await searchParams;
  const country = one(sp.country)?.toUpperCase() ?? "";
  // The directory's own markup goes with the prerendered view; a country's list has its own.
  return <>{/^[A-Z]{2}$/.test(country) && <DirectoryLd lang={lang} dict={dict} country={country} />}<Directory lang={lang} dict={dict} sp={sp} live /></>;
}

/** The page and its breadcrumbs: the directory, or one country's list (it has its own canonical URL). */
function DirectoryLd({ lang, dict, country }: { lang: Locale; dict: Dictionary; country: string }) {
  const t = dict.producers;
  if (!/^[A-Z]{2}$/.test(country)) return <PageLd lang={lang} dict={dict} path="/producers" name={t.title} description={t.intro} type="CollectionPage" />;
  const cn = countryName(country, lang);
  return <PageLd lang={lang} dict={dict} path={`/producers?country=${country.toLowerCase()}`} name={cn} description={t.seoCountryDescription.replace("{country}", cn)} type="CollectionPage" parents={[{ path: "/producers", name: t.title }]} />;
}

/** `live`: the visitor's view (fresh reads with their filters); without it, the cached first page of the whole directory. */
async function Directory({ lang, dict, sp, live = false }: { lang: Locale; dict: Dictionary; sp: SP; live?: boolean }) {
  const t = dict.producers;
  const q = one(sp.q)?.trim().slice(0, 100) ?? "";
  const country = (one(sp.country) ?? "").toUpperCase().slice(0, 2);
  const industry = INDUSTRY.has(one(sp.industry) ?? "") ? one(sp.industry)! : "";
  const page = Math.max(1, Math.min(500, Number(one(sp.page)) || 1));

  const f = { q, country, industry, page };
  const { total, list, countries, inds } = live ? await (connection().then(() => findProducers(f))) : await producersDefault();
  const indCount = new Map(inds);
  const countryList = countries.map((c) => ({ code: c.country, n: c.n, name: countryName(c.country, lang) })).sort((a, b) => a.name.localeCompare(b.name, lang));
  const href = (o: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const v = { q, country: country.toLowerCase(), industry, ...o };
    for (const [k, x] of Object.entries(v)) if (x && !(k === "page" && Number(x) === 1)) p.set(k, String(x));
    const s = p.toString();
    return `/${lang}/producers${s ? `?${s}` : ""}`;
  };
  const pages = Math.ceil(total / PER_PAGE);

  return (
    <div className="grid gap-8 lg:grid-cols-[260px_1fr]">
      <aside className="space-y-6 text-sm">
        <form action={`/${lang}/producers`} className="space-y-2">
          {country && <input type="hidden" name="country" value={country.toLowerCase()} />}
          {industry && <input type="hidden" name="industry" value={industry} />}
          <input name="q" defaultValue={q} placeholder={t.searchPlaceholder} aria-label={t.searchPlaceholder} className="w-full border border-line px-3 py-2" />
          <button className="w-full bg-brand px-3 py-2 text-white">{t.search}</button>
        </form>
        <div>
          <div className="mb-2 font-semibold text-black">{t.industries}</div>
          <ul className="space-y-1">
            <li><Link href={href({ industry: undefined, page: 1 })} className={!industry ? "font-semibold text-brand" : "hover:text-brand"}>{t.allIndustries}</Link></li>
            {INDUSTRIES.filter((i) => indCount.get(i.key)).map((i) => (
              <li key={i.key}>
                <Link href={href({ industry: i.key, page: 1 })} className={industry === i.key ? "font-semibold text-brand" : "hover:text-brand"}>
                  {i.names[lang]} <span className="text-muted">{formatNumber(indCount.get(i.key) ?? 0, lang)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <section>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <form action={`/${lang}/producers`} className="flex items-center gap-2 text-sm">
            {industry && <input type="hidden" name="industry" value={industry} />}
            {q && <input type="hidden" name="q" value={q} />}
            <label htmlFor="pc" className="text-muted">{t.country}</label>
            <select id="pc" name="country" defaultValue={country.toLowerCase()} className="border border-line px-2 py-1.5">
              <option value="">{t.allCountries}</option>
              {countryList.map((c) => <option key={c.code} value={c.code.toLowerCase()}>{c.name} ({c.n})</option>)}
            </select>
            <button className="border border-brand px-3 py-1.5 text-brand">{t.show}</button>
          </form>
          <span className="text-sm text-muted" data-testid="producers-total">{t.found.replace("{n}", formatNumber(total, lang))}</span>
        </div>

        <div className="mb-6 border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {t.unclaimedNote} <Link href={`/${lang}/register`} className="font-semibold underline">{t.notListed}</Link>
        </div>

        {!q && !industry && page === 1 && <ListLd lang={lang} name={country ? `${t.title}: ${countryName(country, lang)}` : t.title} items={list.map((p) => ({ path: `/producers/${p.slug}`, name: p.name }))} />}
        {list.length === 0 ? (
          <p className="border border-dashed border-line p-8 text-center text-muted">{t.nothing}</p>
        ) : (
          <ul className="divide-y divide-line border-y border-line" data-testid="producers-list">
            {list.map((p) => (
              <li key={p.slug}>
                <Link href={`/${lang}/producers/${p.slug}`} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 px-2 py-3 hover:bg-tile-light">
                  <span className="min-w-0 flex-1 font-medium text-black">{p.name}</span>
                  <span className="text-sm text-muted">{p.industries.slice(0, 2).map((k) => industryName(k, lang)).join(" · ")}</span>
                  <span className="w-full text-xs text-muted sm:w-56 sm:text-end">{flag(p.country)} {countryName(p.country, lang)}{p.city ? `, ${p.city}` : ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {pages > 1 && (
          <nav className="mt-6 flex flex-wrap items-center gap-2 text-sm" aria-label={t.pages}>
            {page > 1 && <Link href={href({ page: page - 1 })} className="border border-line px-3 py-1.5 hover:border-brand">←</Link>}
            <span className="px-2 text-muted">{page} / {pages}</span>
            {page < pages && <Link href={href({ page: page + 1 })} className="border border-line px-3 py-1.5 hover:border-brand">→</Link>}
          </nav>
        )}

        {!country && !q && (
          <div className="mt-10">
            <h2 className="mb-3 text-xl text-black">{t.byCountry}</h2>
            <ul className="columns-2 gap-6 text-sm sm:columns-3 lg:columns-4">
              {countryList.map((c) => (
                <li key={c.code} className="mb-1 break-inside-avoid">
                  <Link href={href({ country: c.code.toLowerCase(), page: 1 })} className="hover:text-brand">{flag(c.code)} {c.name} <span className="text-muted">{c.n}</span></Link>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
