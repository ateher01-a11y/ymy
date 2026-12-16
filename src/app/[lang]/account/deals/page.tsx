import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { requireCompany } from "@/lib/seller";

export default async function DealsPage({ params }: PageProps<"/[lang]/account/deals">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">{dict.deal.list}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Deals lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Deals({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company } = await requireCompany(lang);
  const deals = await db.deal.findMany({
    where: { OR: [{ buyerId: company.id }, { sellerId: company.id }] },
    include: { buyer: true, seller: true, rfq: true },
    orderBy: { updatedAt: "desc" },
  });
  if (deals.length === 0) return <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">{dict.deal.empty}</p>;
  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      {deals.map((d) => {
        const total = Number(d.goodsTotal) + Number(d.freight ?? 0) + Number(d.duties ?? 0);
        return (
          <Link key={d.id} href={`/${lang}/deals/${d.id}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4 last:border-0 hover:bg-slate-50">
            <div>
              <div className="font-medium">{d.rfq?.title ?? d.id}</div>
              <div className="text-xs text-slate-500">{d.seller.name} → {d.buyer.name} · {d.incoterm}</div>
            </div>
            <div className="text-end">
              <div className="font-semibold">{formatMoney(total, d.currency, lang)}</div>
              <span className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-700">{dict.deal.status[d.status]}</span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
