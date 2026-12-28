import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductTile, TileRow, Zagolovok } from "@/components/site/product-tile";
import { RefNav } from "@/components/site/ref-nav";
import { JsonLd } from "@/components/site/json-ld";
import { hsCodeLd } from "@/lib/structured-data";
import { HS_CHAPTERS, hsChapterName } from "@/data/hs-chapters";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatNumber } from "@/lib/money";
import { pageMeta, prerendered } from "@/lib/seo";
import { hsCodeData, hsHeadings } from "@/lib/reference";
import { GoodsChips } from "@/components/site/goods-tree";

const norm = (c: string) => c.replace(/\D/g, "").slice(0, 6);

export async function generateMetadata({ params }: PageProps<"/[lang]/hs/[code]">): Promise<Metadata> {
  const { lang, code } = await params;
  if (!hasLocale(lang)) return {};
  const r = (await getDictionary(lang)).bx.ref;
  const c = norm(code);
  const name = hsChapterName(c, lang);
  if (!name) return {};
  return pageMeta({ lang, path: `/hs/${c}`, title: r.hsCodeTitle.replace("{code}", c).replace("{name}", name), description: r.hsCodeIntro.replace("{code}", c).replace("{name}", name) });
}

/** The HS pages of the sitemap (chapters, headings with goods) are prerendered in the main languages; others render on demand and are cached. */
export async function generateStaticParams({ params }: { params: { lang: string } }) {
  if (!prerendered(params.lang)) return [{ code: "01" }];
  return [...Object.keys(HS_CHAPTERS), ...(await hsHeadings())].map((code) => ({ code }));
}

/*
 * Rendered from cached reads outside any <Suspense>: the code's sub-codes, goods, products, origins, export and
 * duties are in <main> of the first HTML response. Only the buyer's own lines inside product tiles stream later.
 */
export default async function HsCodePage({ params }: PageProps<"/[lang]/hs/[code]">) {
  const { lang, code } = await params;
  if (!hasLocale(lang)) notFound();
  const c = norm(code);
  const name = hsChapterName(c, lang);
  if (c.length < 2 || !name) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  return (
    <div className="space-y-8">
      <RefNav lang={lang} dict={dict} trail={[{ href: "/hs", label: r.hsTitle }, ...(c.length > 2 ? [{ href: `/hs/${c.slice(0, 2)}`, label: c.slice(0, 2) }] : []), { label: c }]} />
      <JsonLd data={hsCodeLd(c, lang, name, r.hsTitle)} />
      <div>
        <h1 className="text-2xl font-bold text-navy"><span className="font-mono">{c}</span> · {name}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{r.hsCodeIntro.replace("{code}", c).replace("{name}", name)}</p>
      </div>
      <Body lang={lang} dict={dict} c={c} />
    </div>
  );
}

async function Body({ lang, dict, c }: { lang: Locale; dict: Dictionary; c: string }) {
  const r = dict.bx.ref;
  const { at, products, sub, origins, goods, stats, duties } = await hsCodeData(c);
  return (
    <>
      {sub.length > 0 && (
        <section>
          <h2 className="mb-2 font-semibold">{r.subcodes}</h2>
          <div className="flex flex-wrap gap-2">{sub.map((s) => <Link key={s.code} href={`/${lang}/hs/${s.code}`} className="border border-line px-2 py-1 font-mono text-sm hover:border-brand">{s.code} <span className="text-xs text-muted">({s.n})</span></Link>)}</div>
        </section>
      )}
      {goods.length > 0 && (
        <section data-testid="hs-goods">
          <h2 className="mb-2 font-semibold">{dict.goods.matches}</h2>
          <GoodsChips lang={lang} list={goods} />
        </section>
      )}
      {products.length > 0 ? (
        <section>
          <Zagolovok title={r.onPlatform} href={`/${lang}/catalog?hs=${c}`} linkLabel={dict.site.showAll} />
          <TileRow>{products.map((p) => <ProductTile key={p.id} p={p} lang={lang} dict={dict} now={at} />)}</TileRow>
        </section>
      ) : <p className="text-muted">{r.noProducts} <Link href={`/${lang}/rfq/new`} className="text-brand underline">{r.postRfq}</Link></p>}
      <div className="grid gap-6 lg:grid-cols-2">
        {origins.length > 0 && (
          <section className="border border-line bg-white p-5">
            <h2 className="mb-2 font-semibold">{r.origins}</h2>
            <ul className="text-sm">{origins.map((o) => <li key={o.originCountry} className="flex justify-between border-b border-line py-1"><Link href={`/${lang}/catalog?hs=${c}&origin=${o.originCountry}`} className="hover:text-brand">{countryName(o.originCountry, lang)}</Link><span className="text-muted">{o.n}</span></li>)}</ul>
          </section>
        )}
        {stats && (
          <section className="border border-line bg-white p-5">
            <h2 className="mb-1 font-semibold">{r.worldExport}</h2>
            <p className="mb-2 text-xs text-muted">{stats.group} · {r.worldTotal.replace("{v}", formatNumber(Math.round(stats.worldUsdM), lang))}</p>
            <ol className="list-decimal ps-5 text-sm">{stats.top.map((t) => <li key={t.code}><Link href={`/${lang}/countries/${t.code.toLowerCase()}`} className="hover:text-brand">{countryName(t.code, lang)}</Link> · {formatNumber(Math.round(t.usdM), lang)} M$ ({t.year})</li>)}</ol>
          </section>
        )}
      </div>
      {duties.length > 0 && (
        <section className="border border-line bg-white p-5" data-testid="hs-duties">
          <h2 className="mb-1 font-semibold">{r.duties}</h2>
          <p className="mb-2 text-xs text-muted">{r.dutiesHint}</p>
          <table className="w-full text-sm">
            <thead className="text-xs text-muted"><tr><th className="text-start">{r.importer}</th><th className="text-end">{r.duty}</th><th className="text-end">{r.vat}</th></tr></thead>
            <tbody>{duties.map(({ imp, d }) => (
              <tr key={imp} className="border-t border-line">
                <td className="py-1"><Link href={`/${lang}/countries/${imp.toLowerCase()}`} className="hover:text-brand">{countryName(imp, lang)}</Link>{d.union ? <span className="text-xs text-muted"> · {d.union}</span> : null}</td>
                <td className="text-end">{d.dutyPct != null ? `${formatNumber(d.dutyPct, lang)}%${d.range ? ` (${d.range[0]}–${d.range[1]}%)` : ""}` : d.status === "union" ? "0%" : "—"}</td>
                <td className="text-end">{d.vatPct != null ? `${formatNumber(d.vatPct, lang)}%` : "—"}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
    </>
  );
}
