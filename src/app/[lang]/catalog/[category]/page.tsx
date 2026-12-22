import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { goodsTree, inCategory } from "@/lib/goods";
import { db } from "@/lib/db";
import { pagedPath, pageMeta } from "@/lib/seo";
import { Catalog } from "../page";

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

export default function CategoryPage({ params, searchParams }: PageProps<"/[lang]/catalog/[category]">) {
  return (
    <div>
      <Suspense fallback={<div className="h-96" />}>
        <Category params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Category({ params, searchParams }: PageProps<"/[lang]/catalog/[category]">) {
  const { lang, category } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, tree] = await Promise.all([getDictionary(lang), goodsTree()]);
  if (!tree.bySlug.has(category)) notFound();
  return <Catalog lang={lang} dict={dict} searchParams={searchParams} category={category} />;
}
