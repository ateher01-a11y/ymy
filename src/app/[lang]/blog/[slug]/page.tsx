import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { getLivePost, getLivePosts, getLiveSlugs, getPost, paragraphs, postInLang, postSeo, type PostRow } from "@/lib/content";
import { getCurrentUser } from "@/lib/auth";
import { PostCard } from "@/components/site/post-card";
import { Zagolovok } from "@/components/site/product-tile";
import { Markdown, headings, isMarkdown } from "@/components/site/markdown";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { Breadcrumbs } from "@/components/site/breadcrumbs";
import { JsonLd } from "@/components/site/json-ld";
import { articleLd, faqLd } from "@/lib/structured-data";
import { coverFor } from "@/lib/post-cover";
import { SAFE_DEAL_LIVE } from "@/config/payments";
import { site } from "@/config/site";

/** Articles that describe paying through a safe deal get a note about what works on the platform today. */
const ESCROW = /escrow|эскроу|безопасн\S* сделк|safe deal|treuhand|depósito en garantía|séquestre|deposito a garanzia|emanet|托管|担保交易|ضمان|conta de garantia/i;

type Faq = { q: string; a: string }[];

export async function generateMetadata({ params }: PageProps<"/[lang]/blog/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const p = await getLivePost(decodeURIComponent(slug));
  if (!p || !postInLang(p, lang)) return { robots: { index: false } };
  // Share picture: PNG drawn by ./opengraph-image (social networks don't show SVG); the SVG cover is for the page.
  const og = p.topic ? `/${lang}/blog/${p.slug}/opengraph-image` : coverFor(p.cover, lang);
  const m = pageMeta({ lang, path: `/blog/${p.slug}`, title: postSeo(p, lang).metaTitle || t(p.title, lang), description: t(p.excerpt, lang) || t(p.body, lang), images: og ? [og] : [], type: "article", langs: p.langs });
  const topic = p.topic ? (await getDictionary(lang)).content.topics[p.topic as "oil"] : undefined;
  return {
    ...m,
    authors: [{ name: site.brand, url: `/${lang}` }],
    category: topic,
    openGraph: { ...m.openGraph, type: "article", publishedTime: p.publishedAt?.toISOString(), modifiedTime: p.updatedAt.toISOString(), section: topic, authors: [site.brand] },
  };
}

/** Live articles are prerendered at build; one that goes out later is rendered on its first visit and cached. */
export async function generateStaticParams({ params }: { params: { lang: string } }) {
  const slugs = hasLocale(params.lang) ? await getLiveSlugs(params.lang) : [];
  // Cache Components needs at least one entry; an unknown slug just renders the 404 page.
  return slugs.length ? slugs.map((slug) => ({ slug })) : [{ slug: "-" }];
}

/*
 * The public article is rendered from cached data and outside any <Suspense>, so its text is in <main> of the
 * first HTML response. Crawlers that don't run scripts (and the Yandex bot's first pass) see the article itself
 * instead of an empty placeholder with the body in a hidden block after the footer.
 */
export default async function PostPage({ params }: PageProps<"/[lang]/blog/[slug]">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const p = await getLivePost(decodeURIComponent(slug));
  if (p && postInLang(p, lang)) return <Post p={p} lang={lang} scheduled={false} />;
  // Not out yet: platform admins may preview a scheduled article; everyone else gets the 404 page.
  return (
    <Suspense fallback={<div className="h-96" />}>
      <AdminPreview lang={lang} slug={decodeURIComponent(slug)} />
    </Suspense>
  );
}

async function AdminPreview({ lang, slug }: { lang: string; slug: string }) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) notFound();
  const p = await getPost(slug, { preview: true });
  if (!p || !postInLang(p, lang)) notFound();
  return <Post p={p} lang={lang} scheduled={!!p.publishedAt && p.publishedAt > new Date()} />;
}

async function Post({ p, lang, scheduled }: { p: PostRow; lang: string; scheduled: boolean }) {
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const c = dict.content;
  const sources = postSeo(p, lang).sources ?? [];
  const body = t(p.body, lang);
  const md = isMarkdown(body);
  const toc = md ? headings(body).filter((h) => h.level === 2) : [];
  const faq = ((p.faq as Record<string, Faq> | null)?.[lang] ?? []) as Faq;
  const [more, slugs] = await Promise.all([getLivePosts({ excludeId: p.id, take: 3, lang, ...(p.topic ? { topic: p.topic } : {}) }), getLiveSlugs(lang)]);
  const cover = coverFor(p.cover, lang);
  const topicLabel = p.topic ? (c.topics as Record<string, string>)[p.topic] : null;
  return (
    <div className="space-y-12">
      <JsonLd data={[
        articleLd({ lang, slug: p.slug, title: t(p.title, lang), excerpt: t(p.excerpt, lang), image: p.topic ? `/${lang}/blog/${p.slug}/opengraph-image` : cover, images: [...(cover && p.topic ? [cover] : []), ...[...body.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)/g)].map((x) => x[1])], published: p.publishedAt, modified: p.updatedAt, keywords: ((p.keywords as Record<string, string[]> | null)?.[lang] ?? []) as string[], section: topicLabel, wordCount: body.split(/\s+/).length }),
        ...(faq.length ? [faqLd(faq)] : []),
      ]} />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_280px]">
        <article className="min-w-0 max-w-3xl" data-testid="post">
          {scheduled && <div className="mb-4 border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">{c.scheduled.replace("{date}", new Intl.DateTimeFormat(lang, { dateStyle: "long", timeStyle: "short" }).format(p.publishedAt!))}</div>}
          <Breadcrumbs className="mb-4" items={[
            { name: dict.supplier.home, url: `/${lang}` },
            { name: c.blog, url: `/${lang}/blog` },
            topicLabel ? { name: topicLabel, url: `/${lang}/blog?topic=${p.topic}` } : { name: c.kinds[p.kind], url: `/${lang}/blog?kind=${p.kind}` },
            { name: t(p.title, lang), url: `/${lang}/blog/${p.slug}` },
          ]} />
          <h1 className="text-[30px] leading-tight text-black sm:text-[36px]">{t(p.title, lang)}</h1>
          {p.publishedAt && <div className="mt-3 text-sm text-muted">{new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(p.publishedAt)}</div>}
          {cover && <img src={cover} alt={t(p.title, lang)} width={1200} height={630} fetchPriority="high" className="mt-6 h-auto w-full border border-line object-cover" />}
          {!SAFE_DEAL_LIVE && ESCROW.test(`${body} ${JSON.stringify(faq)}`) && <p className="mt-6 border-s-4 border-amber-400 bg-amber-50 px-4 py-3 text-[15px] text-amber-900" data-testid="escrow-note">{dict.launch.escrow}</p>}
          {p.excerpt && <p className="mt-6 text-[19px] leading-8 text-navy">{t(p.excerpt, lang)}</p>}
          {toc.length > 2 && (
            <nav className="mt-6 border border-line bg-tile-light p-5 lg:hidden" aria-label={c.toc}>
              <div className="mb-2 font-semibold text-navy">{c.toc}</div>
              <ol className="list-decimal space-y-1 ps-5 text-[15px]">{toc.map((h) => <li key={h.id}><a href={`#${h.id}`} className="text-brand hover:underline">{h.text}</a></li>)}</ol>
            </nav>
          )}
          <div className="mt-6 space-y-5 text-[17px] leading-7 text-slate-700">
            {md ? <Markdown md={body} lang={lang} liveSlugs={slugs} /> : paragraphs(body).map((x, i) => <p key={i} className="whitespace-pre-line">{x}</p>)}
          </div>
          {sources.length > 0 && (
            <section className="mt-10 border-t border-line pt-6 text-[15px] text-muted" data-testid="post-sources">
              <h2 className="font-semibold text-navy">{c.sources}</h2>
              <ul className="mt-2 list-disc space-y-1 ps-5">{sources.map((s) => <li key={s.url}><a href={s.url} rel="nofollow noopener" target="_blank" className="text-brand hover:underline">{s.title}</a></li>)}</ul>
              <p className="mt-3">{c.editorial.replace("{date}", new Intl.DateTimeFormat(lang, { dateStyle: "long" }).format(p.updatedAt))}</p>
            </section>
          )}
          {faq.length > 0 && (
            <section className="mt-10" aria-labelledby="faq">
              <h2 id="faq" className="text-[24px] font-semibold text-navy">{c.faq}</h2>
              <div className="mt-4 divide-y divide-line border border-line bg-white">
                {faq.map((f, i) => (
                  <details key={i} className="group p-5" open={i === 0}>
                    <summary className="cursor-pointer list-none font-medium text-navy marker:hidden">{f.q}</summary>
                    <p className="mt-3 text-[16px] leading-7 text-slate-700">{f.a}</p>
                  </details>
                ))}
              </div>
            </section>
          )}
          {p.topic && (
            <div className="mt-10 flex flex-col gap-4 bg-navy p-6 text-white sm:flex-row sm:items-center sm:justify-between">
              <div className="text-[18px] font-medium">{c.cta}</div>
              <div className="flex shrink-0 gap-2">
                <Link href={`/${lang}/catalog`} className="bg-white px-4 py-2.5 text-sm font-medium text-navy hover:bg-tile">{c.ctaButton}</Link>
                <Link href={`/${lang}/rfq/new`} className="border border-white px-4 py-2.5 text-sm text-white hover:bg-white/10">{c.rfqButton}</Link>
              </div>
            </div>
          )}
        </article>
        {toc.length > 2 && (
          <aside className="hidden lg:block">
            <nav className="sticky top-24 border border-line bg-white p-5" aria-label={c.toc}>
              <div className="mb-3 font-semibold text-navy">{c.toc}</div>
              <ol className="space-y-2 text-sm">{toc.map((h) => <li key={h.id}><a href={`#${h.id}`} className="text-muted hover:text-brand">{h.text}</a></li>)}</ol>
            </nav>
          </aside>
        )}
      </div>
      {more.length > 0 && (
        <section>
          <Zagolovok title={p.topic ? c.related : c.more} href={`/${lang}/blog${p.topic ? `?topic=${p.topic}` : ""}`} linkLabel={c.all} />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{more.map((x) => <PostCard key={x.id} p={x} lang={lang} dict={dict} />)}</div>
        </section>
      )}
    </div>
  );
}
