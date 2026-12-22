import Link from "next/link";
import { type GoodsCategory, type GoodsTree, categoryChildren } from "@/lib/goods";
import { t, type Dictionary, type Locale } from "@/lib/i18n";

type Props = { lang: Locale; dict: Dictionary; tree: GoodsTree; counts: Map<string, number> };

const chip = "border border-line bg-[#F3F4F6] px-3 py-2 text-xs text-black hover:border-brand hover:bg-brand hover:text-white";

function Count({ n }: { n?: number }) {
  return n ? <span className="text-xs text-muted">{n}</span> : null;
}

/** Links to categories in a row of tags. */
export function GoodsChips({ lang, list, counts }: { lang: Locale; list: GoodsCategory[]; counts?: Map<string, number> }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {list.map((c) => (
        <li key={c.id} className="flex">
          <Link href={`/${lang}/catalog/${c.slug}`} className={chip}>{t(c.name, lang)} {counts?.get(c.slug) ? <span className="opacity-60">{counts.get(c.slug)}</span> : null}</Link>
        </li>
      ))}
    </ul>
  );
}

/** Front page of the catalog: every section with its groups. */
export function GoodsSections({ lang, dict, tree, counts }: Props) {
  const kinds = tree.all.filter((c) => c.hsCodes.length).length;
  return (
    <section className="mb-10" data-testid="goods-sections">
      <h2 className="text-[22px] text-black">{dict.goods.sections}</h2>
      {kinds > 0 && <p className="mb-4 mt-1 text-sm text-muted">{dict.goods.sectionsHint.replace("{n}", String(kinds))}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tree.sections.map((s) => (
          <div key={s.id} className="border border-line bg-white p-4">
            <h3 className="font-medium">
              <Link href={`/${lang}/catalog/${s.slug}`} className="flex items-baseline gap-2 hover:text-brand"><span aria-hidden>{s.icon}</span><span>{t(s.name, lang)}</span><Count n={counts.get(s.slug)} /></Link>
            </h3>
            <ul className="mt-2 space-y-1 text-[13px] leading-5 text-muted">
              {categoryChildren(tree, s.slug).map((g) => <li key={g.id}><Link href={`/${lang}/catalog/${g.slug}`} className="hover:text-brand">{t(g.name, lang)}</Link></li>)}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Inside a section: its groups with their goods. Inside a group: the goods with HS codes. */
export function GoodsInside({ lang, dict, tree, counts, slug }: Props & { slug: string }) {
  const list = categoryChildren(tree, slug);
  if (!list.length) return null;
  const groups = list.some((g) => categoryChildren(tree, g.slug).length);
  if (!groups) {
    return (
      <ul className="mb-8 grid gap-x-8 border-t border-line sm:grid-cols-2 lg:grid-cols-3" data-testid="goods-list">
        {list.map((c) => (
          <li key={c.id} className="flex items-baseline justify-between gap-3 border-b border-line py-2 text-sm">
            <Link href={`/${lang}/catalog/${c.slug}`} className="hover:text-brand">{t(c.name, lang)} <Count n={counts.get(c.slug)} /></Link>
            {c.hsCodes[0] && <Link href={`/${lang}/hs/${c.hsCodes[0]}`} title={dict.goods.hs} className="shrink-0 font-mono text-xs text-muted hover:text-brand">{c.hsCodes[0]}</Link>}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="mb-8 gap-3 sm:columns-2 lg:columns-3" data-testid="goods-groups">
      {list.map((g) => (
        <div key={g.id} className="mb-3 break-inside-avoid border border-line bg-white p-4">
          <h2 className="font-medium"><Link href={`/${lang}/catalog/${g.slug}`} className="hover:text-brand">{t(g.name, lang)} <Count n={counts.get(g.slug)} /></Link></h2>
          <ul className="mt-2 space-y-1 text-[13px] leading-5 text-muted">
            {categoryChildren(tree, g.slug).map((c) => <li key={c.id}><Link href={`/${lang}/catalog/${c.slug}`} className="hover:text-brand">{t(c.name, lang)} <Count n={counts.get(c.slug)} /></Link></li>)}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** One kind of goods: HS codes, usual unit, what it is made from and what is made of it, tender and sale buttons. */
export function GoodsCard({ lang, dict, tree, counts, slug }: Props & { slug: string }) {
  const c = tree.bySlug.get(slug);
  if (!c?.hsCodes.length) return null;
  const g = dict.goods;
  const from = tree.madeFrom(c);
  const used = tree.usedFor(c);
  const also = (tree.children.get(c.parentId ?? "") ?? []).filter((x) => x.id !== c.id);
  const units = dict.lot.units as Record<string, string>;
  const offers = counts.get(slug) ?? 0;
  return (
    <section className="mb-8 space-y-6 border border-line bg-white p-5" data-testid="goods-card">
      <dl className="flex flex-wrap gap-x-10 gap-y-3 text-sm">
        <div><dt className="text-muted">{g.hs}</dt><dd className="mt-1 flex flex-wrap gap-2 font-mono">{c.hsCodes.map((h) => <Link key={h} href={`/${lang}/hs/${h}`} className="text-brand hover:underline">{h}</Link>)}</dd></div>
        {c.unit && <div><dt className="text-muted">{g.unit}</dt><dd className="mt-1">{units[c.unit] ?? c.unit}</dd></div>}
      </dl>
      {!offers && <p className="max-w-3xl text-sm" data-testid="goods-no-offers">{g.noOffers}</p>}
      <div className="flex flex-wrap gap-3 text-sm font-semibold">
        <Link href={`/${lang}/rfq/new?category=${slug}`} className="bg-brand px-5 py-2 text-white hover:bg-[#003eff]">{g.post}</Link>
        <Link href={`/${lang}/account/products/new?category=${slug}`} className="border border-brand px-5 py-2 text-brand hover:bg-brand hover:text-white">{g.sell}</Link>
      </div>
      {from.length > 0 && <div data-testid="goods-made-from"><h2 className="mb-2 font-medium">{g.madeFrom}</h2><GoodsChips lang={lang} list={from} counts={counts} /></div>}
      {used.length > 0 && <div data-testid="goods-used-for"><h2 className="mb-2 font-medium">{g.usedFor}</h2><GoodsChips lang={lang} list={used} counts={counts} /></div>}
      {also.length > 0 && <div><h2 className="mb-2 font-medium">{g.also}</h2><GoodsChips lang={lang} list={also} counts={counts} /></div>}
    </section>
  );
}

/** "Section / Group / Goods" links for breadcrumbs. */
export function GoodsPath({ lang, path, last = true }: { lang: Locale; path: GoodsCategory[]; last?: boolean }) {
  return path.map((c, i) => (
    <span key={c.id}>{i > 0 && " / "}{last && i === path.length - 1 ? t(c.name, lang) : <Link href={`/${lang}/catalog/${c.slug}`} className="hover:underline">{t(c.name, lang)}</Link>}</span>
  ));
}
