import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { decideApproval } from "@/app/actions/corporate";
import { budgetCurrencyOf } from "@/lib/approvals";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t as tr, type Dictionary, type Locale } from "@/lib/i18n";
import { convert, formatMoney } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { requireCompany } from "@/lib/seller";

export default async function SpendPage({ params }: PageProps<"/[lang]/account/spend">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="text-2xl font-bold">{dict.bx.corp.spendTitle}</h1>
      <p className="mb-6 mt-1 text-slate-600">{dict.bx.corp.spendIntro}</p>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Spend lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const card = "rounded-lg border border-slate-200 bg-white p-5";

async function Spend({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company, role, user } = await requireCompany(lang);
  const t = dict.bx.corp;
  const manager = ["owner", "admin"].includes(role);
  const cur = budgetCurrencyOf(company);
  const since = new Date();
  since.setMonth(since.getMonth() - 11, 1);
  since.setHours(0, 0, 0, 0);
  const [rates, deals] = await Promise.all([
    getRates(),
    db.deal.findMany({
      where: { buyerId: company.id, createdAt: { gte: since } },
      include: { seller: { select: { id: true, name: true } }, events: { where: { note: { startsWith: "order|" } }, include: { user: { select: { id: true, name: true } } }, take: 1 }, items: { select: { name: true }, take: 1 } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const amount = (d: (typeof deals)[number]) => convert(Number(d.goodsTotal) + Number(d.freight ?? 0) + Number(d.duties ?? 0) + Number(d.insurance ?? 0) + Number(d.bankFees ?? 0) + Number(d.otherCosts ?? 0), d.currency, cur, rates);
  const counted = deals.filter((d) => d.status !== "CANCELLED" && !d.approval);
  const pending = deals.filter((d) => d.approval === "PENDING" && (manager || d.events[0]?.user?.id === user.id));
  const month = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}`;
  const months: string[] = [];
  for (let i = 0; i < 12; i++) { const m = new Date(since); m.setMonth(since.getMonth() + i); months.push(month(m)); }
  const byMonth = new Map(months.map((m) => [m, 0]));
  const byPerson = new Map<string, number>();
  const bySeller = new Map<string, { name: string; sum: number; n: number }>();
  for (const d of counted) {
    const a = amount(d);
    byMonth.set(month(d.createdAt), (byMonth.get(month(d.createdAt)) ?? 0) + a);
    const who = d.events[0]?.user?.name ?? "—";
    byPerson.set(who, (byPerson.get(who) ?? 0) + a);
    const s = bySeller.get(d.seller.id) ?? { name: d.seller.name, sum: 0, n: 0 };
    s.sum += a; s.n++;
    bySeller.set(d.seller.id, s);
  }
  const thisMonth = byMonth.get(month(new Date())) ?? 0;
  const budget = company.budgetMonthly != null ? Number(company.budgetMonthly) : null;
  const max = Math.max(1, ...byMonth.values());
  const money = (v: number) => formatMoney(v, cur, lang);
  const mlabel = (m: string) => new Intl.DateTimeFormat(lang, { month: "short", year: "2-digit" }).format(new Date(`${m}-01T00:00:00`));
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className={card}><div className="text-xs text-slate-500">{t.thisMonth}</div><div className="text-2xl font-bold" data-testid="spend-month">{money(thisMonth)}</div></div>
        <div className={card}>
          <div className="text-xs text-slate-500">{t.budget}</div>
          {budget != null ? (
            <>
              <div className="text-2xl font-bold">{money(budget)}</div>
              <div className="mt-2 h-2 rounded bg-slate-100"><div className={`h-2 rounded ${thisMonth > budget ? "bg-red-600" : "bg-emerald-600"}`} style={{ width: `${Math.min(100, (thisMonth / budget) * 100)}%` }} /></div>
              <div className={`mt-1 text-xs ${thisMonth > budget ? "text-red-700" : "text-slate-500"}`} data-testid="budget-left">{thisMonth > budget ? t.over.replace("{v}", money(thisMonth - budget)) : t.left.replace("{v}", money(budget - thisMonth))}</div>
            </>
          ) : <div className="text-sm text-slate-500">{t.noBudget} {manager && <Link href={`/${lang}/account/team#rules`} className="text-blue-700 underline">{t.setRules}</Link>}</div>}
        </div>
        <div className={card}><div className="text-xs text-slate-500">{t.year}</div><div className="text-2xl font-bold">{money([...byMonth.values()].reduce((a, b) => a + b, 0))}</div><div className="text-xs text-slate-500">{t.deals.replace("{n}", String(counted.length))}</div></div>
      </div>

      <section className={card} id="approvals" data-testid="approvals">
        <h2 className="mb-3 font-semibold">{t.approvals} ({pending.length})</h2>
        {pending.length === 0 && <p className="text-sm text-slate-500">{t.noApprovals}</p>}
        {pending.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm" data-testid="approval-row">
            <div>
              <Link href={`/${lang}/deals/${d.id}`} className="font-medium text-blue-700 hover:underline">{d.items[0] ? tr(d.items[0].name, lang) : d.id.slice(-6)}</Link>
              <div className="text-xs text-slate-500">{d.seller.name} · {d.events[0]?.user?.name ?? "—"} · {formatMoney(d.goodsTotal, d.currency, lang)} ≈ {money(amount(d))}</div>
            </div>
            {manager ? (
              <form action={decideApproval} className="flex gap-2">
                <input type="hidden" name="lang" value={lang} /><input type="hidden" name="dealId" value={d.id} />
                <button name="decision" value="approve" className="rounded bg-emerald-700 px-3 py-1 text-xs font-semibold text-white" data-testid="approve">{t.approve}</button>
                <button name="decision" value="reject" className="rounded px-3 py-1 text-xs text-red-700 hover:bg-red-50" data-testid="reject">{t.reject}</button>
              </form>
            ) : <span className="text-xs text-amber-700">{t.waitingShort}</span>}
          </div>
        ))}
      </section>

      <section className={card}>
        <h2 className="mb-3 font-semibold">{t.byMonth}</h2>
        <div className="flex h-40 items-end gap-1" role="img" aria-label={t.byMonth}>
          {months.map((m) => {
            const v = byMonth.get(m) ?? 0;
            return (
              <div key={m} className="flex flex-1 flex-col items-center gap-1" title={`${mlabel(m)}: ${money(v)}`}>
                <div className="w-full rounded-t bg-[#364F9D]" style={{ height: `${Math.max(v > 0 ? 2 : 0, (v / max) * 120)}px` }} />
                <span className="text-[10px] text-slate-500">{mlabel(m)}</span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h2 className="mb-3 font-semibold">{t.byPerson}</h2>
          <table className="w-full text-sm"><tbody>
            {[...byPerson].sort((a, b) => b[1] - a[1]).map(([k, v]) => <tr key={k} className="border-t border-slate-100"><td className="py-1">{k}</td><td className="py-1 text-end">{money(v)}</td></tr>)}
          </tbody></table>
          {byPerson.size === 0 && <p className="text-sm text-slate-500">{t.noData}</p>}
        </section>
        <section className={card}>
          <h2 className="mb-3 font-semibold">{t.bySeller}</h2>
          <table className="w-full text-sm"><tbody>
            {[...bySeller.entries()].sort((a, b) => b[1].sum - a[1].sum).slice(0, 15).map(([id, s]) => <tr key={id} className="border-t border-slate-100"><td className="py-1"><Link href={`/${lang}/companies/${id}`} className="hover:underline">{s.name}</Link></td><td className="py-1 text-end text-xs text-slate-500">{s.n}</td><td className="py-1 text-end">{money(s.sum)}</td></tr>)}
          </tbody></table>
          {bySeller.size === 0 && <p className="text-sm text-slate-500">{t.noData}</p>}
        </section>
      </div>
      <p className="text-xs text-slate-500">{t.note.replace("{cur}", cur)}</p>
    </div>
  );
}
