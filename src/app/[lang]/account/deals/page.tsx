import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { requireCompany } from "@/lib/seller";

type SP = PageProps<"/[lang]/account/deals">["searchParams"];

/** "My orders": cart orders and tender deals, filtered by side. */
export default async function DealsPage({ params, searchParams }: PageProps<"/[lang]/account/deals">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="mb-6 text-[30px] leading-tight text-black">{dict.cart.myOrders}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
        <Deals lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Deals({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: SP }) {
  const { company } = await requireCompany(lang);
  const sp = await searchParams;
  const side = sp.side === "buy" || sp.side === "sell" ? sp.side : "all";
  const ordered = Number(sp.ordered ?? 0);
  const deals = await db.deal.findMany({
    where: side === "buy" ? { buyerId: company.id } : side === "sell" ? { sellerId: company.id, approval: null } : { OR: [{ buyerId: company.id }, { sellerId: company.id, approval: null }] },
    include: { buyer: true, seller: true, rfq: true, _count: { select: { items: true } } },
    orderBy: { updatedAt: "desc" },
  });
  const c = dict.cart;
  const tabs = [["all", c.tabs.all], ["buy", c.tabs.buy], ["sell", c.tabs.sell]] as const;
  return (
    <div className="space-y-4">
      {ordered > 0 && <p className="border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800" role="status">{c.ordered.replace("{n}", String(ordered))}</p>}
      <nav className="flex flex-wrap gap-2 text-sm">
        {tabs.map(([k, label]) => (
          <Link key={k} href={`/${lang}/account/deals${k === "all" ? "" : `?side=${k}`}`} className={`border px-4 py-2 ${side === k ? "border-brand bg-brand text-white" : "border-line hover:border-brand"}`}>{label}</Link>
        ))}
      </nav>
      {deals.length === 0 ? (
        <p className="border border-dashed border-line bg-tile-light p-8 text-center text-muted">{dict.deal.empty}</p>
      ) : (
        <div className="border border-line bg-white">
          {deals.map((d) => {
            const total = Number(d.goodsTotal) + Number(d.freight ?? 0) + Number(d.duties ?? 0);
            const title = d.rfq?.title ?? (d._count.items ? `${c.orderNo} ${d.id.slice(-6).toUpperCase()} · ${d._count.items} ${c.positions}` : d.id);
            return (
              <Link key={d.id} href={`/${lang}/deals/${d.id}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 last:border-0 hover:bg-tile-light" data-testid="deal-row">
                <div>
                  <div className="font-medium">{title}</div>
                  <div className="text-xs text-muted">
                    {d.buyerId === company.id ? c.tabs.buy : c.tabs.sell} · {d.seller.name} → {d.buyer.name} · {d.incoterm} · {d.createdAt.toLocaleDateString(lang)}
                  </div>
                </div>
                <div className="text-end">
                  <div className="font-semibold">{formatMoney(total, d.currency, lang)}</div>
                  <span className="bg-tile-light px-2 py-0.5 text-xs text-brand">{dict.deal.status[d.status]}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
