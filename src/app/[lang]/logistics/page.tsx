import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getLogisticsOffers } from "@/lib/queries";
import { GridSkeleton, OfferCard } from "@/components/cards";

export default async function LogisticsPage({ params }: PageProps<"/[lang]/logistics">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <div>
      <h1 className="text-2xl font-bold">{dict.logistics.title}</h1>
      <p className="mb-6 mt-1 text-slate-600">{dict.logistics.subtitle}</p>
      <Suspense fallback={<GridSkeleton />}>
        <List lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const offers = await getLogisticsOffers();
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {offers.map((o) => <OfferCard key={o.id} o={o} lang={lang} dict={dict} />)}
    </div>
  );
}
