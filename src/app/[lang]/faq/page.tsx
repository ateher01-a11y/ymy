import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, t, type Dictionary, type Locale } from "@/lib/i18n";
import { getFaqItems } from "@/lib/content";
import { Faq, PageTitle } from "@/components/site/blocks";
import { InquiryForm } from "@/components/inquiry-form";

/** Questions and answers (old "voprosi" page): items managed in the admin, then a form to ask a new one. */
export default async function FaqPage({ params }: PageProps<"/[lang]/faq">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {dict.site.faqTitle}</nav>
      <PageTitle>{dict.site.faqTitle}</PageTitle>
      <Suspense fallback={<div className="h-80" />}>
        <Items lang={lang} dict={dict} />
      </Suspense>
      <section className="mt-12 max-w-3xl border border-line bg-tile-light/50 p-6">
        <h2 className="mb-1 text-[24px] text-navy">{dict.content.askTitle}</h2>
        <p className="mb-4 text-sm text-muted">{dict.content.askText}</p>
        <InquiryForm kind="QUESTION" lang={lang} t={dict.content.form} />
      </section>
    </div>
  );
}

async function Items({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const items = await getFaqItems();
  return <Faq items={items.length ? items.map((i) => ({ q: t(i.question, lang), a: t(i.answer, lang) })) : dict.site.faqItems} />;
}
