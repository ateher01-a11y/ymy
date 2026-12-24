import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/product-form";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formOptions, isSeller, requireCompany } from "@/lib/seller";
import { goodsTree } from "@/lib/goods";
import { site } from "@/config/site";

export default async function NewProductPage({ params, searchParams }: PageProps<"/[lang]/account/products/new">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold">{dict.productForm.titleNew}</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
        <NewProduct lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewProduct({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/account/products/new">["searchParams"] }) {
  const { company, user } = await requireCompany(lang);
  if (!isSeller(company.type)) return <p className="text-slate-600">{dict.myProducts.notSeller}</p>;
  const { categories, countries } = await formOptions(lang);
  // "I sell this product" on a goods page: /account/products/new?category=armatura.
  const slug = (await searchParams).category;
  const goods = typeof slug === "string" ? (await goodsTree()).bySlug.get(slug) : undefined;
  return (
    <ProductForm
      lang={lang}
      t={dict.productForm}
      categories={categories}
      picker={{ ph: dict.goods.pickPh, none: dict.goods.pickNone }}
      countries={countries}
      currencies={site.currencies}
      unitLabels={dict.lot.units}
      values={{
        name: "", description: "", brand: "", promoPercent: "", promoUntil: "", categoryId: goods?.id ?? "", hsCode: goods?.hsCodes[0], originCountry: company.country, unit: goods?.unit ?? "t",
        // A seller usually prices in its own country's currency (a Russian plant in RUB); EXW suits any route, FOB only sea.
        currency: homeCurrency(company.country) ?? user.currency ?? site.defaultCurrency, moq: "", leadTimeDays: "", sku: "", stock: "", incoterms: ["EXW"],
        tiers: [], attributes: [], certificates: "", images: "", published: true,
      }}
    />
  );
}

const EURO = new Set(["AT", "BE", "CY", "DE", "EE", "ES", "FI", "FR", "GR", "HR", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PT", "SI", "SK"]);
const HOME: Record<string, string> = { RU: "RUB", CN: "CNY", TR: "TRY", AE: "AED", IN: "INR" };
function homeCurrency(country: string) {
  const c = EURO.has(country) ? "EUR" : HOME[country];
  return c && (site.currencies as readonly string[]).includes(c) ? c : null;
}
