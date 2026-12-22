import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany } from "@/lib/seller";
import { db } from "@/lib/db";
import { PartnerRateForms, PartnerRateTable, partnerCurrencies } from "@/components/partner-rates";

type SP = PageProps<"/[lang]/account/service-rates">["searchParams"];

/** Prices of the company's services (broker, port, certification…) that go into buyers' cost sheets. */
export default async function ServiceRatesPage({ params, searchParams }: PageProps<"/[lang]/account/service-rates">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="mb-2 text-[30px] leading-tight text-black">{dict.partnerRates.title}</h1>
      <p className="mb-6 max-w-3xl text-sm text-muted">{dict.partnerRates.hint}</p>
      <Suspense fallback={<div className="h-96" />}><Rates lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Rates({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: SP }) {
  const [{ company, role }, sp, currencies] = await Promise.all([requireCompany(lang), searchParams, partnerCurrencies()]);
  const rows = await db.partnerRate.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" }, take: 500 });
  const x = dict.partnerRates;
  const error = typeof sp.error === "string" ? sp.error.slice(0, 300) : null;
  return (
    <div className="space-y-4">
      {typeof sp.ok === "string" && <p className="border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">✓ {x.saved.replace("{n}", String(Number(sp.ok) || 0))}</p>}
      {sp.removed && <p className="border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">✓ {x.removed}</p>}
      {error && <p className="border border-ymyred bg-red-50 px-4 py-3 text-sm text-ymyred" role="alert">{error === "rights" ? x.rights : x.error.replace("{list}", error)}</p>}
      <PartnerRateTable rows={rows} lang={lang} dict={dict} />
      {["owner", "admin"].includes(role) ? <PartnerRateForms lang={lang} dict={dict} currencies={currencies} country={company.country} /> : <p className="text-sm text-muted">{x.rights}</p>}
    </div>
  );
}
