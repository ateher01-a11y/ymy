import { privateMeta } from "@/lib/seo";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { deletePurchaseList, loadPurchaseList, quickOrder, savePurchaseList } from "@/app/actions/quick";
import { getCurrentUser } from "@/lib/auth";
import { getCart } from "@/lib/cart";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";

export const generateMetadata = privateMeta((d) => d.bx.quick.title);

export default async function QuickOrderPage({ params, searchParams }: PageProps<"/[lang]/cart/quick">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{dict.bx.quick.title}</h1>
        <p className="mt-1 text-slate-600">{dict.bx.quick.intro}</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Quick lang={lang} dict={dict} sp={searchParams} />
      </Suspense>
    </div>
  );
}

const card = "rounded-lg border border-slate-200 bg-white p-5";

async function Quick({ lang, dict, sp }: { lang: Locale; dict: Dictionary; sp: PageProps<"/[lang]/cart/quick">["searchParams"] }) {
  const q = await sp;
  const t = dict.bx.quick;
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  const [lists, cart] = await Promise.all([
    company ? db.purchaseList.findMany({ where: { companyId: company.id }, orderBy: { updatedAt: "desc" } }) : [],
    getCart(),
  ]);
  const added = q.added != null ? Number(q.added) : null;
  const missing = String(q.missing ?? "").split(" ").filter(Boolean);
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <section className={`${card} lg:col-span-2`}>
        {added != null && (
          <div className="mb-3 rounded bg-emerald-50 p-3 text-sm text-emerald-800" data-testid="quick-result">
            {t.added.replace("{n}", String(added))} {added > 0 && <Link href={`/${lang}/cart`} className="font-semibold underline">{t.toCart} →</Link>}
            {missing.length > 0 && <div className="mt-1 text-amber-800">{t.missing} <span className="font-mono">{missing.join(", ")}</span></div>}
          </div>
        )}
        <form action={quickOrder} className="space-y-3 text-sm" data-testid="quick-form">
          <input type="hidden" name="lang" value={lang} />
          <label className="block font-medium">{t.paste}
            <textarea name="lines" rows={10} placeholder={t.placeholder} className="mt-1 w-full rounded-md border border-slate-300 p-3 font-mono text-sm" />
          </label>
          <label className="block">{t.file}
            <input name="file" type="file" accept=".csv,.txt,.tsv,.xlsx" className="mt-1 block text-sm" />
          </label>
          <p className="text-xs text-slate-500">{t.format}</p>
          <button className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white" data-testid="quick-submit">{t.submit}</button>
        </form>
      </section>
      <aside className="space-y-6">
        <section className={card} id="lists" data-testid="purchase-lists">
          <h2 className="mb-2 font-semibold">{t.lists}</h2>
          <p className="mb-3 text-xs text-slate-500">{t.listsHint}</p>
          {lists.length === 0 && <p className="text-sm text-slate-500">{t.noLists}</p>}
          {lists.map((l) => (
            <div key={l.id} className="flex items-center justify-between gap-2 border-b border-slate-100 py-2 text-sm">
              <span>{l.name} <span className="text-xs text-slate-500">· {t.positions.replace("{n}", String((l.items as unknown[]).length))}</span></span>
              <span className="flex gap-1">
                <form action={loadPurchaseList}><input type="hidden" name="lang" value={lang} /><input type="hidden" name="listId" value={l.id} /><button className="rounded bg-blue-700 px-2 py-1 text-xs font-semibold text-white">{t.load}</button></form>
                <form action={deletePurchaseList}><input type="hidden" name="lang" value={lang} /><input type="hidden" name="listId" value={l.id} /><button className="rounded px-2 py-1 text-xs text-red-700 hover:bg-red-50" aria-label={t.del}>✕</button></form>
              </span>
            </div>
          ))}
          {company ? (
            cart.length > 0 && (
              <form action={savePurchaseList} className="mt-3 flex gap-2">
                <input type="hidden" name="lang" value={lang} />
                <input name="name" placeholder={t.listName} aria-label={t.listName} className="w-full rounded-md border border-slate-300 px-2 py-1 text-sm" />
                <button className="whitespace-nowrap rounded-md border border-slate-300 px-2 py-1 text-sm" data-testid="save-list">{t.saveCart}</button>
              </form>
            )
          ) : <p className="mt-3 text-xs text-slate-500"><Link href={`/${lang}/login?next=/${lang}/cart/quick`} className="text-blue-700 underline">{dict.nav.signIn}</Link> {t.loginHint}</p>}
        </section>
      </aside>
    </div>
  );
}
