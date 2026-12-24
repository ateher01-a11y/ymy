import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/product-form";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { formOptions, requireCompany } from "@/lib/seller";
import { site } from "@/config/site";

export default function EditProductPage({ params }: PageProps<"/[lang]/account/products/[id]/edit">) {
  return (
    <div className="mx-auto max-w-3xl">
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
        <EditProduct params={params} />
      </Suspense>
    </div>
  );
}

async function EditProduct({ params }: { params: PageProps<"/[lang]/account/products/[id]/edit">["params"] }) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, { company }] = await Promise.all([getDictionary(lang), requireCompany(lang)]);
  const p = await db.product.findUnique({ where: { id }, include: { priceTiers: { orderBy: { minQty: "asc" } } } });
  if (!p || p.companyId !== company.id) notFound();
  const { categories, countries } = await formOptions(lang);
  const attrs = Array.isArray(p.attributes) ? (p.attributes as { key: string; value: string }[]) : [];
  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">{dict.productForm.titleEdit}</h1>
      <ProductForm
        lang={lang}
        t={dict.productForm}
        categories={categories}
        picker={{ ph: dict.goods.pickPh, none: dict.goods.pickNone }}
        countries={countries}
        currencies={site.currencies}
        unitLabels={dict.lot.units}
        values={{
          id: p.id,
          name: t(p.name, lang),
          description: t(p.description, lang),
          brand: p.brand ?? "",
          promoPercent: p.promoPercent?.toString() ?? "",
          promoUntil: p.promoUntil ? p.promoUntil.toISOString().slice(0, 10) : "",
          unitWeightKg: p.unitWeightKg?.toString() ?? "",
          unitVolumeM3: p.unitVolumeM3?.toString() ?? "",
          hsCode: p.hsCode ?? "",
          cargoClass: p.cargoClass ?? "",
          capacityMonth: p.capacityMonth?.toString() ?? "",
          capacityMaxMonth: p.capacityMaxMonth?.toString() ?? "",
          capacityRampDays: p.capacityRampDays == null ? "" : String(p.capacityRampDays),
          categoryId: p.categoryId,
          originCountry: p.originCountry,
          unit: p.unit,
          currency: p.currency,
          moq: String(p.moq),
          leadTimeDays: p.leadTimeDays == null ? "" : String(p.leadTimeDays),
          sku: p.sku ?? "",
          stock: p.stock == null ? "" : String(p.stock),
          incoterms: p.incoterms,
          tiers: p.priceTiers.map((x) => ({ minQty: String(x.minQty), price: String(x.price) })),
          attributes: attrs.map((a) => ({ key: String(a.key), value: String(a.value) })),
          certificates: p.certificates.join(", "),
          images: p.images.join("\n"),
          published: p.published,
        }}
      />
    </>
  );
}
