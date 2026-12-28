import { privateMeta } from "@/lib/seo";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ResetForm } from "@/components/auth-forms";
import { getDictionary, hasLocale, type Dictionary } from "@/lib/i18n";

export const generateMetadata = privateMeta((d) => d.auth.reset.newTitle);

export default async function ResetPage({ params, searchParams }: PageProps<"/[lang]/reset">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-2xl font-bold">{dict.auth.reset.newTitle}</h1>
      <Suspense fallback={<div className="h-60" />}><Form lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Form({ lang, dict, searchParams }: { lang: string; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const token = (await searchParams).token;
  if (typeof token !== "string" || !token) {
    return <p className="text-sm text-slate-600">{dict.auth.reset.expired} <Link href={`/${lang}/forgot`} className="text-blue-700 underline">{dict.auth.reset.again}</Link></p>;
  }
  return <ResetForm lang={lang} t={dict.auth} token={token} />;
}
