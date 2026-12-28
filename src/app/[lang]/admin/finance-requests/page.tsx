import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { decideFinance } from "@/app/actions/finance";
import { requireAdmin } from "@/lib/admin";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";

export default async function AdminFinanceRequests({ params }: PageProps<"/[lang]/admin/finance-requests">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <Link href={`/${lang}/admin`} className="text-sm text-brand">← {dict.admin.title}</Link>
      <h1 className="mb-4 mt-2 text-2xl font-bold">{dict.bx.finance.adminTitle}</h1>
      <Suspense fallback={<div className="h-64" />}><List lang={lang} dict={dict} /></Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  await requireAdmin(lang);
  const f = dict.bx.finance;
  const rows = await db.financeRequest.findMany({ include: { company: true }, orderBy: { createdAt: "desc" }, take: 200 });
  if (!rows.length) return <p className="text-sm text-muted">{f.none}</p>;
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <form key={r.id} action={decideFinance} className="flex flex-wrap items-center gap-3 border border-line px-4 py-2 text-sm">
          <input type="hidden" name="lang" value={lang} /><input type="hidden" name="id" value={r.id} />
          <span className="min-w-48 flex-1"><b>{r.company.name}</b> · {f.kinds[r.kind as keyof typeof f.kinds]?.title ?? r.kind} · {formatMoney(r.amount, r.currency, lang)}{r.termDays ? ` · ${r.termDays} d` : ""}{r.note ? ` · ${r.note}` : ""}</span>
          <select name="status" defaultValue={r.status} className="border border-line px-2 py-1">{Object.entries(f.statuses).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input name="decision" defaultValue={r.decision ?? ""} placeholder={f.decision} className="border border-line px-2 py-1" />
          <button className="border border-line px-3 py-1">OK</button>
        </form>
      ))}
    </div>
  );
}
