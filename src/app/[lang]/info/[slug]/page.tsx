import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SupplierLanding } from "@/components/site/supplier-landing";
import { InquiryForm } from "@/components/inquiry-form";
import { Suspense } from "react";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { commissionRate } from "@/lib/settings";
import { connection } from "next/server";
import { PageTitle } from "@/components/site/blocks";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";

const slugs = ["about", "contacts", "how", "requisites", "legal", "returns", "blog", "terms", "privacy"] as const;
const LEGAL = ["terms", "privacy"] as const;
type Slug = (typeof slugs)[number];

export async function generateMetadata({ params }: PageProps<"/[lang]/info/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang) || !(slugs as readonly string[]).includes(slug) || slug === "blog") return {};
  const dict = await getDictionary(lang);
  if ((LEGAL as readonly string[]).includes(slug)) {
    const doc = dict.legal.docs[slug as (typeof LEGAL)[number]];
    return pageMeta({ lang, path: `/info/${slug}`, title: doc.title, description: doc.intro });
  }
  const page = dict.pages[slug as Exclude<Slug, (typeof LEGAL)[number]>];
  const body = Array.isArray(page.body) ? page.body.join(" ") : String(page.body ?? "");
  return pageMeta({ lang, path: `/info/${slug}`, title: page.title, description: body });
}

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
  if ((LEGAL as readonly string[]).includes(slug)) return <LegalDoc lang={lang} dict={dict} id={slug as (typeof LEGAL)[number]} />;
  const page = dict.pages[slug as Exclude<Slug, (typeof LEGAL)[number]>];
  return (
    <article className="max-w-3xl">
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {page.title}</nav>
      <PageTitle>{page.title}</PageTitle>
      <div className="space-y-4 text-[17px] leading-7 text-slate-700">
        {page.body.map((p) => <p key={p}>{p}</p>)}
      </div>
      {slug === "legal" && (
        <section className="mt-6" data-testid="legal-list">
          <h2 className="mb-2 text-[20px] text-navy">{dict.legal.list}</h2>
          <ul className="list-disc space-y-1 ps-6">
            {LEGAL.map((id) => <li key={id}><Link href={`/${lang}/info/${id}`} className="text-brand hover:underline">{dict.legal.docs[id].title}</Link></li>)}
          </ul>
          <p className="mt-4 border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900">{dict.legal.draft}</p>
        </section>
      )}
      {slug === "contacts" && (
        <section className="mt-10 border border-line bg-tile-light/50 p-6">
          <h2 className="mb-4 text-[24px] text-navy">{dict.content.writeUs}</h2>
          <InquiryForm kind="CONTACT" lang={lang} t={dict.content.form} />
        </section>
      )}
    </article>
  );
}

/** A platform document (draft until reviewed by a lawyer); the fee rate comes from the operator's setting. */
async function LegalDoc({ lang, dict, id }: { lang: Locale; dict: Dictionary; id: "terms" | "privacy" }) {
  const doc = dict.legal.docs[id];
  await connection(); // the fee rate is the operator's live setting
  const rate = String(await commissionRate());
  return (
    <article className="max-w-3xl" data-testid={`legal-${id}`}>
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / <Link href={`/${lang}/info/legal`} className="hover:underline">{dict.pages.legal.title}</Link> / {doc.title}</nav>
      <PageTitle>{doc.title}</PageTitle>
      <p className="mb-4 border border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900" data-testid="legal-draft">{dict.legal.draft}</p>
      <p className="mb-6 text-[17px] leading-7 text-slate-700">{doc.intro}</p>
      {doc.sections.map((sec) => (
        <section key={sec.h} className="mb-5">
          <h2 className="mb-2 text-[20px] text-navy">{sec.h}</h2>
          <div className="space-y-2 text-[16px] leading-7 text-slate-700">{sec.p.map((x) => <p key={x}>{x.replace("{rate}", rate)}</p>)}</div>
        </section>
      ))}
    </article>
  );
}
