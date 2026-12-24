import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { faqItems } from "@/lib/content";
import { Faq, PageTitle } from "@/components/site/blocks";
import { InquiryForm } from "@/components/inquiry-form";
import { JsonLd } from "@/components/site/json-ld";
import { faqLd } from "@/lib/structured-data";
import { sectionMeta } from "@/lib/seo";
import { PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/faq", (d) => d.seo.faq);

/** Questions and answers (old "voprosi" page): items managed in the admin, then a form to ask a new one. */
export default async function FaqPage({ params }: PageProps<"/[lang]/faq">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "faq");
  return (
    <div>
      <PageLd lang={lang} dict={dict} path="/faq" name={dict.site.faqTitle} />
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {dict.site.faqTitle}</nav>
      <PageTitle>{copy.h1 ?? dict.site.faqTitle}</PageTitle>
      {copy.intro && <p className="-mt-4 mb-8 max-w-3xl text-[17px] leading-7 text-slate-700">{copy.intro}</p>}
      <Items lang={lang} dict={dict} />
      <section className="mt-12 max-w-3xl border border-line bg-tile-light/50 p-6">
        <h2 className="mb-1 text-[24px] text-navy">{dict.content.askTitle}</h2>
        <p className="mb-4 text-sm text-muted">{dict.content.askText}</p>
        <Suspense fallback={<div className="h-80" />}><InquiryForm kind="QUESTION" lang={lang} t={dict.content.form} /></Suspense>
      </section>
    </div>
  );
}

/** From a cached read (dropped when an item is saved), outside <Suspense>: the answers are in the first HTML response. */
async function Items({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const rows = await faqItems(lang);
  const items = rows.length ? rows : dict.site.faqItems;
  return (
    <>
      <JsonLd data={faqLd(items)} />
      <Faq items={items} />
    </>
  );
}
