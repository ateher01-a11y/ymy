import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { SupplierLanding } from "@/components/site/supplier-landing";
import { InquiryForm } from "@/components/inquiry-form";
import { Suspense } from "react";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { publicCommissionRate } from "@/lib/settings";
import { PageTitle } from "@/components/site/blocks";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/seo";
import { publicContacts, telegramLink, whatsappLink } from "@/lib/support";
import { PageLd } from "@/components/site/page-ld";
import { JsonLd } from "@/components/site/json-ld";
import { contactsLd } from "@/lib/structured-data";

const slugs = ["about", "contacts", "how", "requisites", "legal", "returns", "blog", "terms", "privacy"] as const;
const LEGAL = ["terms", "privacy"] as const;
type Slug = (typeof slugs)[number];

export async function generateMetadata({ params }: PageProps<"/[lang]/info/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang) || !(slugs as readonly string[]).includes(slug) || slug === "blog") return {};
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, slug);
  if ((LEGAL as readonly string[]).includes(slug)) {
    const doc = dict.legal.docs[slug as (typeof LEGAL)[number]];
    return pageMeta({ lang, path: `/info/${slug}`, title: copy.title ?? doc.title, description: copy.description ?? doc.intro });
  }
  const page = dict.pages[slug as Exclude<Slug, (typeof LEGAL)[number]>];
  const body = Array.isArray(page.body) ? page.body.join(" ") : String(page.body ?? "");
  return pageMeta({ lang, path: `/info/${slug}`, title: copy.title ?? page.title, description: copy.description ?? body });
}

export async function generateStaticParams() {
  return slugs.filter((slug) => slug !== "blog").map((slug) => ({ slug }));
}

/*
 * Rendered outside any <Suspense> from the dictionary and cached settings (fee rate, contacts, requisites), so the
 * text is in <main> of the first HTML response. Only the contact form, which knows the visitor, streams later.
 */
export default async function InfoPage({ params }: PageProps<"/[lang]/info/[slug]">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang) || !(slugs as readonly string[]).includes(slug)) notFound();
  const dict = await getDictionary(lang);
  if (slug === "blog") redirect(`/${lang}/blog`);
  const copy = await pageCopy(lang, slug);
  if (slug === "how") return <><PageLd lang={lang} dict={dict} path="/info/how" name={dict.pages.how.title} description={dict.content.how.heroText} /><SupplierLanding lang={lang} dict={dict} h1={copy.h1} intro={copy.intro} /></>;
  if ((LEGAL as readonly string[]).includes(slug)) return <LegalDoc lang={lang} dict={dict} id={slug as (typeof LEGAL)[number]} h1={copy.h1} />;
  const page = dict.pages[slug as Exclude<Slug, (typeof LEGAL)[number]>];
  return (
    <article className="max-w-3xl">
      <PageLd lang={lang} dict={dict} path={`/info/${slug}`} name={page.title} type={slug === "about" ? "AboutPage" : slug === "contacts" ? "ContactPage" : "WebPage"} />
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {page.title}</nav>
      <PageTitle>{copy.h1 ?? page.title}</PageTitle>
      <div className="space-y-4 text-[17px] leading-7 text-slate-700">
        {copy.intro && <p>{copy.intro}</p>}
        {slug === "requisites" ? <Requisites body={page.body} /> : page.body.map((p) => <p key={p}>{p}</p>)}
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
        <ContactList t={dict.content.admin.chats} />
      )}
      {slug === "contacts" && (
        <section className="mt-10 border border-line bg-tile-light/50 p-6">
          <h2 className="mb-4 text-[24px] text-navy">{dict.content.writeUs}</h2>
          <Suspense fallback={<div className="h-80" />}>
            <InquiryForm kind="CONTACT" lang={lang} t={dict.content.form} plans={Object.fromEntries(Object.entries(dict.bx.pricing.plans).map(([k, v]) => [k, `${dict.bx.pricing.title}: ${dict.bx.pricing.audiences[k.split(".")[0] as "seller"].title}, ${v.name}`]))} />
          </Suspense>
        </section>
      )}
    </article>
  );
}

/** A platform document (draft until reviewed by a lawyer); the fee rate comes from the operator's setting. */
async function LegalDoc({ lang, dict, id, h1 }: { lang: Locale; dict: Dictionary; id: "terms" | "privacy"; h1?: string }) {
  const doc = dict.legal.docs[id];
  const rate = String(await publicCommissionRate()); // the operator's setting, cached until it is saved again
  return (
    <article className="max-w-3xl" data-testid={`legal-${id}`}>
      <PageLd lang={lang} dict={dict} path={`/info/${id}`} name={doc.title} description={doc.intro} parents={[{ path: "/info/legal", name: dict.pages.legal.title }]} />
      <nav className="mb-4 text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / <Link href={`/${lang}/info/legal`} className="hover:underline">{dict.pages.legal.title}</Link> / {doc.title}</nav>
      <PageTitle>{h1 ?? doc.title}</PageTitle>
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

/** Operator's legal details from Admin → Chats; the placeholder text until they are filled in. */
async function Requisites({ body }: { body: string[] }) {
  const lines = ((await publicContacts()).requisites ?? "").split("\n").map((x) => x.trim()).filter(Boolean);
  if (!lines.length) return <>{body.map((p) => <p key={p}>{p}</p>)}</>;
  return <div data-testid="requisites">{lines.map((x, i) => <p key={i} className="mb-1">{x}</p>)}</div>;
}

/** Operator's contacts from Admin → Chats (cached until they are saved again). */
async function ContactList({ t }: { t: Dictionary["content"]["admin"]["chats"] }) {
  const c = await publicContacts();
  const rows: [string, string, string | undefined][] = [
    [t.phone, c.phone ?? "", c.phone ? `tel:${c.phone.replace(/[^\d+]/g, "")}` : undefined],
    [t.email, c.email ?? "", c.email ? `mailto:${c.email}` : undefined],
    ["Telegram", c.telegram ?? "", telegramLink(c.telegram)],
    ["WhatsApp", c.whatsapp ?? "", whatsappLink(c.whatsapp)],
    [t.hours, c.hours ?? "", undefined],
  ];
  const shown = rows.filter((r) => r[1]);
  if (!shown.length) return null;
  return (
    <dl className="mt-8 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-[17px]" data-testid="contact-list">
      <JsonLd data={contactsLd({ phone: c.phone, email: c.email, telegram: telegramLink(c.telegram), whatsapp: whatsappLink(c.whatsapp) })} />
      {shown.map(([k, v, href]) => (
        <div key={k} className="contents"><dt className="text-muted">{k}</dt><dd>{href ? <a href={href} className="text-brand hover:underline">{v}</a> : v}</dd></div>
      ))}
    </dl>
  );
}
