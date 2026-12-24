import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { ItemAskForm } from "@/components/item-ask-form";
import { flag } from "@/components/site/blocks";
import { InDisplay } from "@/components/site/fx";
import { GoodsPath } from "@/components/site/goods-tree";
import { ApproxPrice, ItemCard, NoPhoto } from "@/components/site/producer-items";
import { TileRow } from "@/components/site/product-tile";
import { unitLabel } from "@/components/site/landed";
import { db } from "@/lib/db";
import { goodsTree } from "@/lib/goods";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { countryName, formatMoney } from "@/lib/money";
import { findItems, itemPage } from "@/lib/producer-items";
import { pageMeta } from "@/lib/seo";
import { getSetting } from "@/lib/settings";
import { urlKey } from "@/lib/slug";
import { attrLabel } from "@/lib/attr-labels";

type Params = PageProps<"/[lang]/goods/[slug]">["params"];

/** Out of search results together with the unclaimed company pages, until the operator turns indexing on ("producersIndex"). */
export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, i, index] = await Promise.all([getDictionary(lang), itemPage(slug), getSetting("producersIndex")]);
  if (!i || i.producer.hidden) return { robots: { index: false } };
  const fill = (s: string) => s.replace("{name}", () => i.name).replace("{producer}", () => i.producer.name).replace("{country}", countryName(i.producer.country, lang));
  return pageMeta({ lang, path: `/goods/${i.slug}`, title: fill(dict.producerItems.seoTitle), description: fill(dict.producerItems.seoDescription), noindex: index !== "index" });
}

export default function ItemPage({ params }: { params: Params }) {
  return <Suspense fallback={<div className="h-96 animate-pulse bg-slate-100" />}><Item params={params} /></Suspense>;
}

/** A product read from its maker's own site: facts and an approximate price, a request for photos and a quotation, no purchase. */
async function Item({ params }: { params: Params }) {
  await connection();
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, i, tree] = await Promise.all([getDictionary(lang), itemPage(slug), goodsTree()]);
  if (!i || i.producer.hidden) notFound();
  const p = i.producer;
  // The company joined: its own goods and prices replace this card.
  if (p.companyId) {
    const c = await db.company.findUnique({ where: { id: p.companyId }, select: { id: true, slug: true } });
    if (c) permanentRedirect(`/${lang}/companies/${urlKey(c)}`);
  }
  const [more, similar] = await Promise.all([
    findItems({ lang, producerId: p.id, exceptId: i.id, take: 8 }),
    findItems({ lang, category: i.category.slug, exceptId: i.id, take: 12 }),
  ]);
  const x = dict.producerItems;
  const attrs = (i.attributes as { key: string; value: string }[]).map((a) => ({ key: attrLabel(a.key, lang), value: a.value }));
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "UTC" }).format(i.seenAt);
  // Sentences that end with the date have their own full stop ("2026 г.").
  const date = day.replace(/\.$/, "");
  const price = i.price == null ? null : Number(i.price);
  const domain = new URL(i.sourceUrl).hostname.replace(/^www\./, "");
  const place = [p.city, countryName(p.country, lang)].filter(Boolean).join(", ");
  const priceText = price != null && i.currency ? `${formatMoney(price, i.currency, lang)}${i.unit ? ` / ${unitLabel(i.unit, dict)}` : ""}` : null;
  const put = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);
  // The description is written here from the collected facts; the company's own text is not copied.
  const about = [
    put(x.aboutListed, { name: i.name, producer: p.name, place }),
    put(x.aboutCategory, { category: t(i.category.name, lang) }),
    attrs.length > 0 && put(x.aboutSpecs, { specs: attrs.slice(0, 5).map((a) => `${a.key}: ${a.value}`).join("; ") }),
    priceText ? put(x.aboutPrice, { date: day, price: priceText }) : x.aboutNoPrice,
    x.aboutTerms,
  ].filter(Boolean).join(" ");

  return (
    <div data-testid="item-page">
      <nav className="mb-4 text-sm text-muted">
        <Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / <Link href={`/${lang}/catalog`} className="hover:underline">{dict.catalog.title}</Link> / <GoodsPath lang={lang} path={tree.path(i.category.slug)} last={false} />
      </nav>
      <span className="inline-block border border-amber-300 bg-amber-50 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-amber-800">{x.unconfirmed}</span>
      <h1 className="mt-2 text-[28px] leading-tight text-black sm:text-[34px]" lang={i.lang ?? undefined} dir="auto">{i.name}</h1>
      <p className="mt-2 text-muted">{flag(p.country)} <Link href={`/${lang}/producers/${p.slug}`} className="text-brand hover:underline">{p.name}</Link>, {place}</p>

      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          <NoPhoto icon={i.category.icon} label={x.noPhoto} className="h-[240px] w-full" />
          <section className="mt-8">
            <h2 className="mb-2 text-xl text-black">{x.about}</h2>
            <p className="max-w-3xl leading-7 text-slate-700" data-testid="item-about">{about}</p>
          </section>
          {(attrs.length > 0 || i.brand || i.sku) && (
            <section className="mt-8">
              <h2 className="mb-2 text-xl text-black">{x.specs}</h2>
              <dl className="max-w-3xl divide-y divide-line border-y border-line text-sm" data-testid="item-specs">
                {[...(i.brand ? [{ key: x.brand, value: i.brand }] : []), ...(i.sku ? [{ key: x.sku, value: i.sku }] : []), ...attrs].map((a) => (
                  <div key={a.key} className="grid grid-cols-2 gap-4 py-2"><dt className="break-words text-muted" dir="auto">{a.key}</dt><dd className="break-words text-black" dir="auto">{a.value}</dd></div>
                ))}
              </dl>
            </section>
          )}
          <p className="mt-6 text-xs text-muted">
            <a href={i.sourceUrl} target="_blank" rel="nofollow noopener noreferrer" className="underline">{put(x.source, { domain, date })}</a>. <Link href={`/${lang}/producers/${p.slug}/remove`} className="underline">{dict.producers.removeLink}</Link>
          </p>
        </div>

        <aside className="order-first space-y-5 lg:order-none">
          <div className="border border-line bg-white p-5">
            <ApproxPrice price={price} currency={i.currency} unit={i.unit} lang={lang} dict={dict} big />
            {price != null && i.currency && <InDisplay amount={price} currency={i.currency} lang={lang} dict={dict} />}
            <p className="mt-2 text-sm text-slate-600">{priceText ? put(x.approxHint, { date }) : x.onRequestHint}</p>
            <a href="#ask" className="mt-4 block bg-brand px-4 py-3 text-center font-semibold text-white hover:bg-[#003eff]">{x.ask}</a>
          </div>
          <div className="border-2 border-brand bg-[#edf6ff] p-5 text-sm">
            <h2 className="text-lg font-semibold text-navy">{x.mine}</h2>
            <p className="mt-1 text-slate-700">{dict.producers.claimText}</p>
            <Link href={`/${lang}/producers/${p.slug}/claim`} className="mt-3 inline-block font-semibold text-brand hover:underline">{x.mineCta} →</Link>
          </div>
        </aside>
      </div>

      <section id="ask" className="mt-10 scroll-mt-6 border border-line bg-tile-light/50 p-5 sm:p-7">
        <h2 className="text-2xl text-black">{x.formTitle}</h2>
        <p className="mb-5 mt-1 max-w-3xl text-slate-700">{put(x.formText, { producer: p.name })}</p>
        <ItemAskForm lang={lang} slug={i.slug} x={x} f={dict.content.form} errorText={dict.content.form.error} />
      </section>

      {more.items.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-[26px] text-black">{put(x.ofCompany, { producer: p.name })}</h2>
          <TileRow>{more.items.map((m) => <ItemCard key={m.id} i={m} tree={tree} lang={lang} dict={dict} />)}</TileRow>
        </section>
      )}
      {similar.items.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-[26px] text-black">{x.similar}</h2>
          <TileRow>{similar.items.map((m) => <ItemCard key={m.id} i={m} tree={tree} lang={lang} dict={dict} />)}</TileRow>
        </section>
      )}
    </div>
  );
}
