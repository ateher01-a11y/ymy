import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SupplierLanding } from "@/components/site/supplier-landing";
import { InquiryForm } from "@/components/inquiry-form";
import { Suspense } from "react";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { PageTitle } from "@/components/site/blocks";

const slugs = ["about", "contacts", "how", "requisites", "legal", "returns", "blog"] as const;
type Slug = (typeof slugs)[number];

export default function InfoPage({ params }: PageProps<"/[lang]/info/[slug]">) {
  return (
    <Suspense fallback={<div className="h-80" />}>
      <Info params={params} />
    </Suspense>
  );
}

async function Info({ params }: { params: PageProps<"/[lang]/info/[slug]">["params"] }) {
  const { lang, slug } = await params;
  if (!hasLocale(lang) || !(slugs as readonly string[]).includes(slug)) notFound();
  const dict = await getDictionary(lang);
  if (slug === "blog") redirect(`/${lang}/blog`);
  if (slug === "how") return <SupplierLanding lang={lang} dict={dict} />;
  const page = dict.pages[slug as Slug];
  return (
    <article className="max-w-3xl">
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {page.title}</nav>
      <PageTitle>{page.title}</PageTitle>
      <div className="space-y-4 text-[17px] leading-7 text-slate-700">
        {page.body.map((p) => <p key={p}>{p}</p>)}
      </div>
      {slug === "contacts" && (
        <section className="mt-10 border border-line bg-tile-light/50 p-6">
          <h2 className="mb-4 text-[24px] text-navy">{dict.content.writeUs}</h2>
          <InquiryForm kind="CONTACT" lang={lang} t={dict.content.form} />
        </section>
      )}
    </article>
  );
}
