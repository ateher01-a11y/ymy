import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { deleteProduct } from "@/app/actions/products";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { isSeller, requireCompany } from "@/lib/seller";
import { unitLabel } from "@/components/site/landed";

export default async function MyProductsPage({ params }: PageProps<"/[lang]/account/products">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
      <MyProducts lang={lang} dict={dict} />
    </Suspense>
  );
}

async function MyProducts({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company } = await requireCompany(lang);
  const m = dict.myProducts;
  if (!isSeller(company.type)) return <p className="rounded-lg bg-white p-6 text-slate-600">{m.notSeller}</p>;
  const products = await db.product.findMany({
    where: { companyId: company.id },
    include: { category: true, priceTiers: { orderBy: { minQty: "asc" }, take: 1 } },
    orderBy: { updatedAt: "desc" },
  });

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{m.title}</h1>
        <div className="flex flex-wrap gap-2">
          <Link href={`/${lang}/account/integrations#feed`} className="rounded-md border border-blue-700 px-4 py-2 font-semibold text-blue-700 hover:bg-blue-50" data-testid="bulk-upload">{m.bulk}</Link>
          <Link href={`/${lang}/account/products/new`} className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800">+ {m.add}</Link>
        </div>
      </div>
      {products.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-slate-600">{m.empty}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <tbody>
              {products.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 last:border-0">
                  <td className="p-3">
                    <div className="font-medium">{t(p.name, lang)}</div>
                    <div className="text-xs text-slate-500">{t(p.category.name, lang)}{p.sku && ` · ${m.sku}: ${p.sku}`}</div>
                  </td>
                  <td className="p-3 text-slate-600">
                    {p.priceTiers[0] && `${formatMoney(p.priceTiers[0].price, p.currency, lang)} / ${unitLabel(p.unit, dict)}`}
                    <div className="text-xs">{dict.catalog.moq}: {formatNumber(p.moq, lang)} {unitLabel(p.unit, dict)}</div>
                    <div className="text-xs" data-testid="my-stock">{m.stock}: {p.stock == null ? "—" : `${formatNumber(p.stock, lang)} ${unitLabel(p.unit, dict)}`}</div>
                  </td>
                  <td className="p-3">
                    <span className={`rounded px-2 py-0.5 text-xs ${p.published ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                      {p.published ? m.live : m.draft}
                    </span>
                  </td>
                  <td className="p-3 text-end whitespace-nowrap">
                    <Link href={`/${lang}/products/${p.slug}`} className="me-3 text-blue-700">{m.view}</Link>
                    <Link href={`/${lang}/account/products/${p.id}/edit`} className="me-3 text-blue-700">{m.edit}</Link>
                    <form action={deleteProduct} className="inline">
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="productId" value={p.id} />
                      <button className="text-red-700 hover:underline">{m.delete}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
