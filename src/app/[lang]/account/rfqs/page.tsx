import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { requireCompany } from "@/lib/seller";

export default async function MyRfqsPage({ params }: PageProps<"/[lang]/account/rfqs">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{dict.myRfqs.title}</h1>
        <Link href={`/${lang}/rfq/new`} className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">+ {dict.rfq.new}</Link>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <MyRfqs lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function MyRfqs({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company } = await requireCompany(lang);
  const [rfqs, bids] = await Promise.all([
    db.rfq.findMany({ where: { buyerId: company.id }, include: { _count: { select: { bids: true } } }, orderBy: { createdAt: "desc" } }),
    db.bid.findMany({ where: { supplierId: company.id }, include: { rfq: true }, orderBy: { updatedAt: "desc" } }),
  ]);
  const m = dict.myRfqs;
  const row = "flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-3 last:border-0";
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="rounded-lg border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 p-3 font-semibold">{m.mine}</h2>
        {rfqs.length === 0 && <p className="p-3 text-sm text-slate-500">{m.empty}</p>}
        {rfqs.map((r) => (
          <Link key={r.id} href={`/${lang}/rfq/${urlKey(r)}`} className={`${row} hover:bg-slate-50`}>
            <div>
              <div className="font-medium">{r.title}</div>
              <div className="text-xs text-slate-500">{formatNumber(r.quantity, lang)} {r.unit} · {r._count.bids} {m.offers}</div>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{dict.rfq.status[r.status]}</span>
          </Link>
        ))}
      </section>
      <section className="rounded-lg border border-slate-200 bg-white">
        <h2 className="border-b border-slate-100 p-3 font-semibold">{m.bids}</h2>
        {bids.length === 0 && <p className="p-3 text-sm text-slate-500">{m.empty}</p>}
        {bids.map((b) => (
          <Link key={b.id} href={`/${lang}/rfq/${b.rfqId}`} className={`${row} hover:bg-slate-50`}>
            <div>
              <div className="font-medium">{b.rfq.title}</div>
              <div className="text-xs text-slate-500">{formatMoney(b.unitPrice, b.currency, lang)} / {b.rfq.unit} · {b.incoterm}</div>
            </div>
            <span className={`rounded px-2 py-0.5 text-xs ${b.status === "WON" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100"}`}>{dict.rfqPage.bidStatus[b.status]}</span>
          </Link>
        ))}
      </section>
    </div>
  );
}
