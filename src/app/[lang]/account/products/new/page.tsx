import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ProductForm } from "@/components/product-form";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formOptions, isSeller, requireCompany } from "@/lib/seller";
import { site } from "@/config/site";

export default async function NewProductPage({ params }: PageProps<"/[lang]/account/products/new">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-6 text-2xl font-bold">{dict.productForm.titleNew}</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
        <NewProduct lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function NewProduct({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company, user } = await requireCompany(lang);
  if (!isSeller(company.type)) return <p className="text-slate-600">{dict.myProducts.notSeller}</p>;
  const { categories, countries } = await formOptions(lang);
  return (
    <ProductForm
      lang={lang}
      t={dict.productForm}
      categories={categories}
      countries={countries}
      currencies={site.currencies}
      unitLabels={dict.lot.units}
      values={{
        name: "", description: "", brand: "", promoPercent: "", promoUntil: "", categoryId: "", originCountry: company.country, unit: "t",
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
