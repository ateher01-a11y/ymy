import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { getPost, getPosts, paragraphs } from "@/lib/content";
import { PostCard } from "@/components/site/post-card";
import { Zagolovok } from "@/components/site/product-tile";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { JsonLd } from "@/components/site/json-ld";
import { articleLd, breadcrumbLd } from "@/lib/structured-data";

export async function generateMetadata({ params }: PageProps<"/[lang]/blog/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const p = await getPost(decodeURIComponent(slug));
  if (!p) return { robots: { index: false } };
  return pageMeta({ lang, path: `/blog/${p.slug}`, title: t(p.title, lang), description: t(p.excerpt, lang) || t(p.body, lang), images: p.cover ? [p.cover] : [], type: "article" });
}

export default function PostPage({ params }: PageProps<"/[lang]/blog/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96" />}>
      <Post params={params} />
    </Suspense>
  );
}

async function Post({ params }: { params: PageProps<"/[lang]/blog/[slug]">["params"] }) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, p] = await Promise.all([getDictionary(lang), getPost(decodeURIComponent(slug))]);
  if (!p) notFound();
  const more = await getPosts({ excludeId: p.id, take: 3 });
  const c = dict.content;
  return (
    <div className="space-y-12">
      <JsonLd data={[articleLd({ lang, slug: p.slug, title: t(p.title, lang), excerpt: t(p.excerpt, lang), image: p.cover, published: p.publishedAt, modified: p.updatedAt }), breadcrumbLd([{ name: dict.supplier.home, url: `/${lang}` }, { name: c.blog, url: `/${lang}/blog` }, { name: t(p.title, lang), url: `/${lang}/blog/${p.slug}` }])]} />
      <article className="max-w-3xl" data-testid="post">
        <nav className="mb-4 text-sm text-muted">
          <Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / <Link href={`/${lang}/blog`} className="hover:underline">{c.blog}</Link> / <Link href={`/${lang}/blog?kind=${p.kind}`} className="hover:underline">{c.kinds[p.kind]}</Link>
        </nav>
        <h1 className="text-[30px] leading-tight text-black sm:text-[36px]">{t(p.title, lang)}</h1>
        {p.publishedAt && <div className="mt-3 text-sm text-muted">{new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(p.publishedAt)}</div>}
        {p.cover && <img src={p.cover} alt="" className="mt-6 max-h-96 w-full object-cover" />}
        {p.excerpt && <p className="mt-6 text-[19px] leading-8 text-navy">{t(p.excerpt, lang)}</p>}
        <div className="mt-6 space-y-4 text-[17px] leading-7 text-slate-700">
          {paragraphs(t(p.body, lang)).map((x, i) => <p key={i} className="whitespace-pre-line">{x}</p>)}
        </div>
      </article>
      {more.length > 0 && (
        <section>
          <Zagolovok title={c.more} href={`/${lang}/blog`} linkLabel={c.all} />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{more.map((x) => <PostCard key={x.id} p={x} lang={lang} dict={dict} />)}</div>
        </section>
      )}
    </div>
  );
}
