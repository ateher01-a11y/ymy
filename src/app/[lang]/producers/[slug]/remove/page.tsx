import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { RemoveForm } from "@/components/producer-forms";
import { db } from "@/lib/db";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { privateMeta } from "@/lib/seo";

export const generateMetadata = privateMeta((d) => d.producers.removeTitle);

export default function RemovePage({ params, searchParams }: PageProps<"/[lang]/producers/[slug]/remove">) {
  return (
    <div className="mx-auto max-w-lg">
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}><Remove params={params} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Remove({ params, searchParams }: { params: PageProps<"/[lang]/producers/[slug]/remove">["params"]; searchParams: PageProps<"/[lang]/producers/[slug]/remove">["searchParams"] }) {
  await connection();
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const [dict, p] = await Promise.all([getDictionary(lang), db.producer.findUnique({ where: { slug } })]);
  if (!p) notFound();
  const t = dict.producers;
  if (p.hidden) return <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900" data-testid="remove-done">{t.removeDone}</p>;
  // The key from the invitation letter: the recipient removes the page with one button, no further proof.
  const k = typeof sp.k === "string" && sp.k === p.letterKey ? sp.k : undefined;
  return (
    <>
      <Link href={`/${lang}/producers/${p.slug}`} className="text-sm text-muted hover:text-brand">← {p.name}</Link>
      <h1 className="mb-2 mt-2 text-2xl font-bold">{t.removeHeading.replace("{name}", p.name)}</h1>
      <p className="mb-6 text-sm text-slate-600">{k ? t.removeIntroLetter : t.removeIntro.replace("{domain}", p.domain ?? "—")}</p>
      <RemoveForm lang={lang} slug={p.slug} letterKey={k} t={t} />
    </>
  );
}
