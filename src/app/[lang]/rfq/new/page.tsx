import { privateMeta } from "@/lib/seo";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { RfqForm } from "@/components/rfq-forms";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getProductBySlug } from "@/lib/queries";
import { formOptions, requireCompany } from "@/lib/seller";
import { site } from "@/config/site";
import { goodsTree } from "@/lib/goods";

export const generateMetadata = privateMeta((d) => d.rfqForm.titleNew);

export default async function NewRfqPage({ params, searchParams }: PageProps<"/[lang]/rfq/new">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-[30px] leading-tight text-black">{dict.rfqForm.titleNew}</h1>
      <p className="mb-6 mt-1 text-slate-600">{dict.rfqForm.subtitle}</p>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
        <NewRfq lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function NewRfq({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/rfq/new">["searchParams"] }) {
  const sp = await searchParams;
  // A guest signs in or registers first and comes back to the same filled form; nothing is published by itself.
  const asked = new URLSearchParams(Object.entries(sp).filter((x): x is [string, string] => typeof x[1] === "string"));
  const { company, user } = await requireCompany(lang, `/${lang}/rfq/new${asked.size ? `?${asked}` : ""}`);
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const product = typeof sp.product === "string" ? await getProductBySlug(sp.product) : null;
  const { categories, countries } = await formOptions(lang);
  // "Post a request" on a goods page: /rfq/new?category=armatura fills the name, category and unit.
  const goods = str(sp.category) ? (await goodsTree()).bySlug.get(str(sp.category)) : undefined;
  return (
    <RfqForm
      lang={lang}
      t={dict.rfqForm}
      formats={dict.rfq.format}
      payments={dict.cart.paymentMethods}
      deliveryBy={dict.lots.deliveryBy}
      categories={categories}
      picker={{ ph: dict.goods.pickPh, none: dict.goods.pickNone }}
      countries={countries}
      currencies={site.currencies}
      initial={{
        title: product ? t(product.name, lang) : str(sp.title).slice(0, 200) || (goods?.hsCodes.length ? t(goods.name, lang) : ""),
        categoryId: product?.categoryId ?? goods?.id ?? "",
        productId: product?.id,
        // Prefill from the AI assistant: /rfq/new?title=&quantity=&unit=&destination=&destCountry=&deliverBy=
        quantity: product ? String(product.moq) : str(sp.quantity),
        unit: product?.unit ?? (str(sp.unit) || goods?.unit || "t"),
        destCountry: /^[A-Z]{2}$/.test(str(sp.destCountry)) ? str(sp.destCountry) : company.country,
        destination: str(sp.destination).slice(0, 120),
        description: str(sp.deliverBy) ? `${dict.assistant.deadline}: ${str(sp.deliverBy)}` : "",
        currency: user.currency ?? site.defaultCurrency,
      }}
    />
  );
}
