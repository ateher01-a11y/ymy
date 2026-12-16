import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { requireCompany } from "@/lib/seller";

export default function DealPage({ params }: PageProps<"/[lang]/deals/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
      <Deal params={params} />
    </Suspense>
  );
}

async function Deal({ params }: { params: PageProps<"/[lang]/deals/[id]">["params"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, { company }] = await Promise.all([getDictionary(lang), requireCompany(lang)]);
  const d = await db.deal.findUnique({ where: { id }, include: { buyer: true, seller: true, rfq: true } });
  if (!d || (d.buyerId !== company.id && d.sellerId !== company.id)) notFound();
  const t = dict.deal;
  const total = Number(d.goodsTotal) + Number(d.freight ?? 0) + Number(d.duties ?? 0);
  return (
    <div className="space-y-6">
      <header className="rounded-lg border border-slate-200 bg-white p-6">
        <span className="rounded bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">{t.status[d.status]}</span>
        <h1 className="mt-2 text-2xl font-bold">{t.title}: {d.rfq?.title}</h1>
        <div className="mt-1 text-sm text-slate-600">{t.seller}: {d.seller.name} · {t.buyer}: {d.buyer.name} · {d.incoterm}</div>
        {d.rfq && <Link href={`/${lang}/rfq/${d.rfq.id}`} className="mt-2 inline-block text-sm text-blue-700">{t.fromTender} →</Link>}
      </header>
      <section className="max-w-md rounded-lg border border-slate-200 bg-white p-6 text-sm">
        <dl className="space-y-2">
          <div className="flex justify-between"><dt>{t.goods}</dt><dd>{formatMoney(d.goodsTotal, d.currency, lang)}</dd></div>
          <div className="flex justify-between"><dt>{t.freight}</dt><dd>{d.freight ? formatMoney(d.freight, d.currency, lang) : "—"}</dd></div>
          <div className="flex justify-between"><dt>{t.duties}</dt><dd>{d.duties ? formatMoney(d.duties, d.currency, lang) : "—"}</dd></div>
          <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold"><dt>{t.total}</dt><dd>{formatMoney(total, d.currency, lang)}</dd></div>
        </dl>
      </section>
    </div>
  );
}
