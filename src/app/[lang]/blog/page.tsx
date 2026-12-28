import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, t, type Dictionary, type Locale } from "@/lib/i18n";
import { blogFirstPage, countPosts, getPosts, type PostCardRow } from "@/lib/content";
import { PostCard } from "@/components/site/post-card";
import { EmptyNote, PageTitle } from "@/components/site/blocks";
import { listMeta, pagedPath } from "@/lib/seo";
import { ListLd, PageLd } from "@/components/site/page-ld";

export const generateMetadata = listMeta("/blog", (d) => d.seo.blog);

export default async function BlogPage({ params, searchParams }: PageProps<"/[lang]/blog">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "blog");
  return (
    <div>
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {dict.content.blog}</nav>
      <PageTitle>{copy.h1 ?? dict.content.blog}</PageTitle>
      {copy.intro && <p className="-mt-4 mb-8 max-w-3xl text-[17px] leading-7 text-slate-700">{copy.intro}</p>}
      {/* The first page without filters is prerendered from a cached read; a topic, news or page 2+ streams in over it. */}
      <Suspense fallback={<List lang={lang} dict={dict} sp={{}} />}>
        <Visitor lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

const PAGE = 24;
const TOPICS = ["oil", "industry", "trade"] as const;

type SP = Awaited<PageProps<"/[lang]/blog">["searchParams"]>;

async function Visitor({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/blog">["searchParams"] }) {
  return <List lang={lang} dict={dict} sp={await searchParams} live />;
}

/** `live`: the visitor's own view (filters, pages); without it, the prerendered first page, which alone carries the list markup. */
async function List({ lang, dict, sp, live = false }: { lang: Locale; dict: Dictionary; sp: SP; live?: boolean }) {
  const kind = sp.kind === "BLOG" || sp.kind === "NEWS" ? sp.kind : undefined;
  const topic = TOPICS.find((x) => x === sp.topic);
  const page = Math.max(1, Number(sp.page) || 1);
  const first = !kind && !topic && page === 1;
  const { posts, total }: { posts: PostCardRow[]; total: number } = first
    ? await blogFirstPage(lang, PAGE)
    : await Promise.all([getPosts({ kind, topic, lang, take: PAGE, skip: (page - 1) * PAGE }), countPosts({ kind, topic, lang })]).then(([posts, total]) => ({ posts, total }));
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const c = dict.content;
  const qs = (o: { kind?: string; topic?: string; page?: number }) => {
    const q = new URLSearchParams();
    if (o.kind) q.set("kind", o.kind);
    if (o.topic) q.set("topic", o.topic);
    if (o.page && o.page > 1) q.set("page", String(o.page));
    const s = q.toString();
    return `/${lang}/blog${s ? `?${s}` : ""}`;
  };
  const tab = (href: string, active: boolean, label: string) => (
    <Link key={href} href={href} className={`border px-4 py-2.5 text-sm ${active ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy"}`}>{label}</Link>
  );
  return (
    <>
      {(!live || !first) && <PageLd lang={lang} dict={dict} path={pagedPath("/blog", sp.page)} name={c.blog} type="CollectionPage" />}
      {!live && <ListLd lang={lang} name={c.blog} items={posts.map((p) => ({ path: `/blog/${p.slug}`, name: t(p.title, lang) }))} />}
      <div className="mb-8 flex flex-wrap gap-2">
        {tab(qs({}), !kind && !topic, c.all)}
        {TOPICS.map((x) => tab(qs({ topic: x }), topic === x, (c.topics as Record<string, string>)[x]))}
        {tab(qs({ kind: "NEWS" }), kind === "NEWS", c.kinds.NEWS)}
      </div>
      {posts.length === 0 ? <EmptyNote dict={dict} /> : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p) => <PostCard key={p.id} p={p} lang={lang} dict={dict} />)}
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-10 flex flex-wrap items-center gap-2" aria-label={c.page}>
          {page > 1 && <Link href={qs({ kind, topic, page: page - 1 })} rel="prev" className="border border-line bg-white px-4 py-2 text-sm text-navy hover:border-navy">← {c.prev}</Link>}
          {Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) <= 2).map((n, i, arr) => (
            <span key={n} className="flex items-center gap-2">
              {i > 0 && n - arr[i - 1] > 1 && <span className="text-muted">…</span>}
              <Link href={qs({ kind, topic, page: n })} aria-current={n === page ? "page" : undefined} className={`border px-3.5 py-2 text-sm ${n === page ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy"}`}>{n}</Link>
            </span>
          ))}
          {page < pages && <Link href={qs({ kind, topic, page: page + 1 })} rel="next" className="border border-line bg-white px-4 py-2 text-sm text-navy hover:border-navy">{c.next} →</Link>}
        </nav>
      )}
    </>
  );
}
