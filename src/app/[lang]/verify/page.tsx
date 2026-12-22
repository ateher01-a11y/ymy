import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { verifyEmail } from "@/app/actions/security";
import { getDictionary, hasLocale, type Dictionary } from "@/lib/i18n";
import { privateMeta } from "@/lib/seo";

export const generateMetadata = privateMeta((d) => d.security.verifyTitle);

export default async function VerifyPage({ params, searchParams }: PageProps<"/[lang]/verify">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-2xl font-bold">{dict.security.verifyTitle}</h1>
      <Suspense fallback={<div className="h-40" />}><Body lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Body({ lang, dict, searchParams }: { lang: string; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const s = dict.security;
  const account = <Link href={`/${lang}/account/security`} className="text-blue-700 underline">{s.title}</Link>;
  if (sp.done) return <p className="text-sm text-green-800" data-testid="verified">{s.verifyDone} {account}</p>;
  if (sp.failed || typeof sp.token !== "string" || !sp.token) return <p className="text-sm text-slate-600" data-testid="verify-failed">{s.verifyFailed} {account}</p>;
  return (
    <form action={verifyEmail} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="token" value={sp.token} />
      <p className="text-sm text-slate-600">{s.verifyText}</p>
      <button className="w-full rounded bg-blue-700 py-2 font-medium text-white hover:bg-blue-800">{s.verifyButton}</button>
    </form>
  );
}
