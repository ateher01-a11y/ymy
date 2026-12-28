import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { HS_CHAPTERS } from "@/data/hs-chapters";
import { getDictionary, hasLocale, pageCopy } from "@/lib/i18n";
import { productsByChapter } from "@/lib/reference";
import { pageMeta } from "@/lib/seo";
import { JsonLd } from "@/components/site/json-ld";
import { termSetLd } from "@/lib/structured-data";

export async function generateMetadata({ params }: PageProps<"/[lang]/hs">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const r = (await getDictionary(lang)).bx.ref;
  const copy = await pageCopy(lang, "hs");
  return pageMeta({ lang, path: "/hs", title: copy.title ?? r.hsTitle, description: copy.description ?? r.hsIntro });
}

/* The list of chapters is rendered outside any <Suspense>, so it is in <main> of the first HTML response. */
export default async function HsPage({ params, searchParams }: PageProps<"/[lang]/hs">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  const copy = await pageCopy(lang, "hs");
  const counts = await productsByChapter();
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ label: r.hsTitle }]} />
      <JsonLd data={termSetLd("/hs", lang, r.hsTitle, Object.entries(HS_CHAPTERS).map(([ch, n]) => ({ code: ch, name: lang === "ru" ? n[1] : n[0], url: `/${lang}/hs/${ch}` })))} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{copy.h1 ?? r.hsTitle}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{copy.intro ?? r.hsIntro}</p>
      </div>
      <Suspense fallback={null}>
        <CodeSearch lang={lang} searchParams={searchParams} />
      </Suspense>
      <form className="flex max-w-md gap-2" role="search">
        <input name="code" inputMode="numeric" placeholder={r.hsSearch} aria-label={r.hsSearch} className="w-full border border-line px-3 py-2" />
        <button className="bg-brand px-5 py-2 text-white">{r.find}</button>
      </form>
      <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2 lg:grid-cols-3" data-testid="hs-chapters">
        {Object.entries(HS_CHAPTERS).map(([ch, n]) => (
          <li key={ch} className="flex gap-2 border-b border-line py-1.5">
            <span className="w-7 font-mono text-muted">{ch}</span>
            <Link href={`/${lang}/hs/${ch}`} className="flex-1 hover:text-brand">{lang === "ru" ? n[1] : n[0]}</Link>
            {counts.get(ch) ? <span className="text-xs text-muted">{counts.get(ch)}</span> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The code search form sends ?code=…: that request goes on to the code's page. */
async function CodeSearch({ lang, searchParams }: { lang: string; searchParams: PageProps<"/[lang]/hs">["searchParams"] }) {
  const code = String((await searchParams).code ?? "").replace(/\D/g, "");
  if (code.length >= 2) redirect(`/${lang}/hs/${code.slice(0, 6)}`);
  return null;
}
