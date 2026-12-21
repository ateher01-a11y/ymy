import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { getCategories } from "@/lib/queries";
import { db } from "@/lib/db";
import { pageMeta } from "@/lib/seo";
import { Catalog } from "../page";

/** A category of the catalog at its own URL (/ru/catalog/metals): own H1, title and description for search engines. */
export async function generateMetadata({ params }: PageProps<"/[lang]/catalog/[category]">): Promise<Metadata> {
  const { lang, category } = await params;
  if (!hasLocale(lang)) return {};
  const [dict, cats] = await Promise.all([getDictionary(lang), getCategories()]);
  const cat = cats.find((c) => c.slug === category);
  if (!cat) return { robots: { index: false } };
  const rows = await db.product.groupBy({ by: ["originCountry"], where: { published: true, company: { blocked: false }, category: { slug: category } }, _count: true });
  const count = rows.reduce((s, r) => s + r._count, 0);
  const fill = (x: string) => x.replaceAll("{name}", t(cat.name, lang)).replaceAll("{count}", String(count)).replaceAll("{countries}", String(rows.length));
  return pageMeta({ lang, path: `/catalog/${category}`, title: fill(dict.seo.category.title), description: fill(dict.seo.category.description), noindex: count === 0 });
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
  const [dict, cats] = await Promise.all([getDictionary(lang), getCategories()]);
  if (!cats.some((c) => c.slug === category)) notFound();
  return <Catalog lang={lang} dict={dict} searchParams={searchParams} category={category} />;
}
