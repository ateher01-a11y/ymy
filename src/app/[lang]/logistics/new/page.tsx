import { privateMeta } from "@/lib/seo";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { CARRIER_TYPES } from "@/lib/roles";
import { OfferForm } from "@/components/logistics-forms";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formOptions, requireCompany } from "@/lib/seller";
import { site } from "@/config/site";

export const generateMetadata = privateMeta((d) => d.logisticsForm.title);

export default async function NewOfferPage({ params }: PageProps<"/[lang]/logistics/new">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-2xl font-bold">{dict.logisticsForm.title}</h1>
      <p className="mb-6 mt-1 text-slate-600">{dict.logisticsForm.subtitle}</p>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
        <NewOffer lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function NewOffer({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company, user } = await requireCompany(lang);
  if (!CARRIER_TYPES.includes(company.type)) return <p className="text-slate-600">{dict.logisticsForm.errors.notCarrier}</p>;
  const { countries } = await formOptions(lang);
  return (
    <OfferForm
      lang={lang}
      t={dict.logisticsForm}
      modes={dict.logistics.mode}
      countries={countries}
      currencies={site.currencies}
      defaults={{ originCountry: company.country, currency: user.currency ?? site.defaultCurrency }}
    />
  );
}
