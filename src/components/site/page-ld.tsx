import { JsonLd } from "@/components/site/json-ld";
import type { Dictionary, Locale } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import { db } from "@/lib/db";
import { categoryPath } from "@/lib/category-path";
import { breadcrumbLd, itemListLd, webPageLd, type PageType } from "@/lib/structured-data";

type Crumb = { path: string; name: string };

/** schema.org data of a section page: the page itself and its breadcrumbs (home → parents → this page). */
export function PageLd({ lang, dict, path, name, description, type, parents = [] }: { lang: Locale; dict: Dictionary; path: string; name: string; description?: string; type?: PageType; parents?: Crumb[] }) {
  return (
    <JsonLd data={[
      webPageLd({ lang, path, name, description, type }),
      breadcrumbLd([{ name: dict.supplier.home, url: `/${lang}` }, ...parents.map((c) => ({ name: c.name, url: `/${lang}${c.path}` })), { name, url: `/${lang}${path}` }]),
    ]} />
  );
}

/** The list a page shows, in its order. Nothing for an empty list. */
export function ListLd({ lang, name, items }: { lang: Locale; name: string; items: Crumb[] }) {
  return items.length ? <JsonLd data={itemListLd(name, items.map((x) => ({ name: x.name, url: `/${lang}${x.path}` })))} /> : null;
}

/**
 * Catalog front page, section, group or kind of goods: breadcrumbs by the category tree, the categories inside and the products shown.
 * `products` is null for a filtered, sorted or next page: its canonical URL is the plain page, so it lists nothing of its own.
 * A kind of goods is not a schema.org Product (that needs an offer): its name and HS codes go to the page's "about".
 */
export async function CatalogLd({ lang, dict, category, products }: { lang: Locale; dict: Dictionary; category?: string; products: { slug: string; name: unknown }[] | null }) {
  const title = dict.catalog.title;
  const [path, inside] = await Promise.all([
    category ? categoryPath(category) : [],
    db.category.findMany({ where: category ? { parent: { slug: category } } : { parentId: null }, orderBy: [{ sort: "asc" }, { slug: "asc" }], select: { slug: true, name: true } }),
  ]);
  const cat = path.at(-1);
  const name = cat ? t(cat.name, lang) : title;
  const url = cat ? `/catalog/${cat.slug}` : "/catalog";
  const hsCodes = cat && "hsCodes" in cat && Array.isArray(cat.hsCodes) ? (cat.hsCodes as string[]) : [];
  const trail = cat ? [{ name: title, url: `/${lang}/catalog` }, ...path.map((c) => ({ name: t(c.name, lang), url: `/${lang}/catalog/${c.slug}` }))] : [{ name: title, url: `/${lang}/catalog` }];
  return (
    <>
      <JsonLd data={[webPageLd({ lang, path: url, name, type: "CollectionPage", about: cat ? { name, hsCodes } : undefined }), breadcrumbLd([{ name: dict.supplier.home, url: `/${lang}` }, ...trail])]} />
      {products && <ListLd lang={lang} name={name} items={inside.map((c) => ({ path: `/catalog/${c.slug}`, name: t(c.name, lang) }))} />}
      {products && <ListLd lang={lang} name={name} items={products.map((p) => ({ path: `/products/${p.slug}`, name: t(p.name, lang) }))} />}
    </>
  );
}
