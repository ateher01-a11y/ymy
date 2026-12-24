import { privateMeta } from "@/lib/seo";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { LoginForm } from "@/components/auth-forms";
import { getDictionary, hasLocale } from "@/lib/i18n";

export const generateMetadata = privateMeta((d) => d.auth.loginTitle);

export default async function LoginPage({ params }: PageProps<"/[lang]/login">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-2xl font-bold">{dict.auth.loginTitle}</h1>
      <Suspense fallback={<div className="h-80" />}><LoginForm lang={lang} t={dict.auth} /></Suspense>
    </div>
  );
}
