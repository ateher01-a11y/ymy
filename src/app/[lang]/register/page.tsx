import { privateMeta } from "@/lib/seo";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { RegisterForm } from "@/components/auth-forms";
import { countryCodes, regSchemeByCountry } from "@/lib/countries";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { countryName } from "@/lib/money";

export const generateMetadata = privateMeta((d) => d.auth.registerTitle);

export default async function RegisterPage({ params }: PageProps<"/[lang]/register">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const countries = countryCodes
    .map((code) => ({ code, name: countryName(code, lang) }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));

  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-bold">{dict.auth.registerTitle}</h1>
      <p className="mb-6 mt-1 text-slate-600">{dict.auth.registerSubtitle}</p>
      <Suspense fallback={<div className="h-80" />}><RegisterForm lang={lang} t={dict.auth} countries={countries} regSchemes={regSchemeByCountry} /></Suspense>
    </div>
  );
}
