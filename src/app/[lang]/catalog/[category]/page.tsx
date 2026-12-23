import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { goodsTree, inCategory, productCounts } from "@/lib/goods";
import { db } from "@/lib/db";
import { pagedPath, pageMeta, prerendered } from "@/lib/seo";
import { Catalog, CatalogDefault } from "../page";

/** A category of the catalog at its own URL (/ru/catalog/metals): own H1, title and description for search engines. */
export async function generateMetadata({ params, searchParams }: PageProps<"/[lang]/catalog/[category]">): Promise<Metadata> {
  const { lang, category } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, tree] = await Promise.all([getDictionary(lang), goodsTree()]);
  const cat = tree.bySlug.get(category);
  if (!cat) return { robots: { index: false } };
  const rows = await db.product.groupBy({ by: ["originCountry"], where: { published: true, company: { blocked: false }, category: inCategory(category) }, _count: true });
  const count = rows.reduce((s, r) => s + r._count, 0);
  const fill = (x: string) => x.replaceAll("{name}", t(cat.name, lang)).replaceAll("{count}", String(count)).replaceAll("{countries}", String(rows.length));
  // Nobody sells it yet: the page is about the goods themselves. A single kind of goods without offers stays out of search.
  const seo = count ? dict.seo.category : { title: dict.goods.seoTitle, description: dict.goods.seoDescription };
  return pageMeta({ lang, path: pagedPath(`/catalog/${category}`, (await searchParams).page), title: fill(seo.title), description: fill(seo.description), noindex: count === 0 && cat.hsCodes.length > 0 });
}

/**
 * Categories of the sitemap (sections, groups, goods with offers) are prerendered in the main languages; the
 * others render on their first visit and are cached.
 */
export async function generateStaticParams({ params }: { params: { lang: string } }) {
  const [tree, counts] = await Promise.all([goodsTree(), productCounts()]);
  const slugs = tree.all.filter((c) => !c.hsCodes.length || counts.get(c.slug)).map((c) => c.slug);
  return prerendered(params.lang) ? slugs.map((category) => ({ category })) : slugs.slice(0, 1).map((category) => ({ category }));
}

/*
 * The category's default view (heading, its groups or goods card, first page of products) is prerendered as the
 * fallback of the visitor's own view, so it is in <main> of the first HTML response.
 */
export default async function CategoryPage({ params, searchParams }: PageProps<"/[lang]/catalog/[category]">) {
  const { lang, category } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, tree] = await Promise.all([getDictionary(lang), goodsTree()]);
  if (!tree.bySlug.has(category)) notFound();
  return (
    <div>
      <Suspense fallback={<CatalogDefault lang={lang} dict={dict} category={category} />}>
        <Catalog lang={lang} dict={dict} searchParams={searchParams} category={category} />
      </Suspense>
    </div>
  );
}
