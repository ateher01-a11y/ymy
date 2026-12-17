import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getPosts } from "@/lib/content";
import { PostCard } from "@/components/site/post-card";
import { EmptyNote, PageTitle } from "@/components/site/blocks";
import { sectionMeta } from "@/lib/seo";

export const generateMetadata = sectionMeta("/blog", (d) => d.seo.blog);

export default async function BlogPage({ params, searchParams }: PageProps<"/[lang]/blog">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {dict.content.blog}</nav>
      <PageTitle>{dict.content.blog}</PageTitle>
      <Suspense fallback={<div className="h-96" />}>
        <List lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/blog">["searchParams"] }) {
  const sp = await searchParams;
  const kind = sp.kind === "BLOG" || sp.kind === "NEWS" ? sp.kind : undefined;
  const posts = await getPosts({ kind });
  const tab = (k: "BLOG" | "NEWS" | undefined, label: string) => (
    <Link href={k ? `/${lang}/blog?kind=${k}` : `/${lang}/blog`} className={`border px-4 py-2.5 text-sm ${kind === k ? "border-navy bg-navy text-white" : "border-line bg-white text-navy hover:border-navy"}`}>{label}</Link>
  );
  return (
    <>
      <div className="mb-8 flex flex-wrap gap-2">
        {tab(undefined, dict.content.all)}
        {tab("BLOG", dict.content.kinds.BLOG)}
        {tab("NEWS", dict.content.kinds.NEWS)}
      </div>
      {posts.length === 0 ? <EmptyNote dict={dict} /> : (
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {posts.map((p) => <PostCard key={p.id} p={p} lang={lang} dict={dict} />)}
        </div>
      )}
    </>
  );
}
