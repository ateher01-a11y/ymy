import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { getOpenRfqs } from "@/lib/queries";
import { GridSkeleton, RfqCard } from "@/components/cards";

export default async function RfqPage({ params }: PageProps<"/[lang]/rfq">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{dict.rfq.title}</h1>
          <p className="mb-6 mt-1 text-slate-600">{dict.rfq.subtitle}</p>
        </div>
        <Link href={`/${lang}/rfq/new`} className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">+ {dict.rfq.new}</Link>
      </div>
      <Suspense fallback={<GridSkeleton />}>
        <List lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const rfqs = await getOpenRfqs();
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {rfqs.map((r) => <RfqCard key={r.id} r={r} lang={lang} dict={dict} />)}
    </div>
  );
}
