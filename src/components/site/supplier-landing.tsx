import { urlKey } from "@/lib/slug";
import Link from "next/link";
import type { Dictionary, Locale } from "@/lib/i18n";
import { Suspense } from "react";
import { blogFirstPage } from "@/lib/content";
import { landingFigures } from "@/lib/queries";
import { countryCodes } from "@/lib/countries";
import { countryName } from "@/lib/money";
import { InquiryForm } from "@/components/inquiry-form";
import { NameTile } from "@/components/site/blocks";
import { Coverage } from "@/components/site/coverage";
import { PostCard } from "@/components/site/post-card";
import { Zagolovok } from "@/components/site/product-tile";

const ICONS = ["🤝", "📣", "💳", "🎧", "📊", "🔄"];

/**
 * "Стать поставщиком" page of the old ymy.ru (how.php), with live figures instead of fixed ones. The figures,
 * suppliers and articles are cached reads (hourly), so the page is prerendered whole; only the form streams later.
 */
export async function SupplierLanding({ lang, dict, h1, intro }: { lang: Locale; dict: Dictionary; h1?: string; intro?: string }) {
  const h = dict.content.how;
  const [{ companies, products, countries, lots, suppliers }, { posts }] = await Promise.all([landingFigures(), blogFirstPage(lang, 3)]);
  const countryOpts = countryCodes.map((code) => ({ code, name: countryName(code, lang) })).sort((a, b) => a.name.localeCompare(b.name, lang));
  return (
    <div className="space-y-16">
      <nav className="text-sm text-muted"><Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link> / {dict.pages.how.title}</nav>
      <section className="-mt-10 border border-navy bg-[linear-gradient(110deg,#c4e2ff_0%,#edf6ff_55%,#c4e2ff_100%)] px-8 py-12 sm:px-12" data-testid="how-hero">
        <h1 className="text-[36px] font-bold leading-tight text-navy sm:text-[44px]">{h1 ?? h.heroTitle}</h1>
        <p className="mt-3 max-w-2xl text-lg text-navy">{intro ?? h.heroText}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="#apply" className="bg-brand px-10 py-3 text-lg text-white hover:bg-[#003eff]">{h.apply}</a>
          <Link href={`/${lang}/register`} className="border border-brand bg-white px-8 py-3 text-lg text-brand hover:bg-brand hover:text-white">{dict.site.register}</Link>
        </div>
        <dl className="mt-10 flex flex-wrap gap-10" data-testid="how-stats">
          {([[companies, h.stats.companies], [products, h.stats.products], [countries, h.stats.countries], [lots, h.stats.lots]] as const).map(([n, label]) => (
            <div key={label}><dt className="text-[34px] font-bold text-brand">{n.toLocaleString(lang)}</dt><dd className="text-sm text-muted">{label}</dd></div>
          ))}
        </dl>
      </section>

      <section>
        <Zagolovok title={h.featuresTitle} />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {h.features.map((f, i) => (
            <div key={f.title} className="border border-line bg-white p-6">
              <div className="mb-3 text-3xl" aria-hidden="true">{ICONS[i] ?? "✓"}</div>
              <div className="text-[18px] font-medium text-navy">{f.title}</div>
              <p className="mt-2 text-sm text-slate-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      <section>
        <Zagolovok title={h.stepsTitle} />
        <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {h.steps.map((s, i) => (
            <li key={s} className="border border-line bg-tile-light p-6">
              <div className="mb-3 flex h-10 w-10 items-center justify-center bg-brand text-lg font-bold text-white">{i + 1}</div>
              <p className="text-slate-700">{s}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="grid gap-8 lg:grid-cols-2">
        <div className="border border-navy bg-navy p-8 text-white">
          <h2 className="text-[28px]">{h.commissionTitle}</h2>
          <div className="mt-4 text-[56px] font-bold leading-none">{h.commissionValue}</div>
          <p className="mt-2 text-white/80">{h.commissionText}</p>
        </div>
        <div className="border border-line bg-white p-8">
          <h2 className="text-[28px] text-black">{h.conditionsTitle}</h2>
          <p className="mt-3 text-slate-700">{h.conditionsText}</p>
          <ul className="mt-4 space-y-2">
            {h.conditions.map((c) => <li key={c} className="flex gap-2 text-slate-700"><span className="text-brand">✓</span>{c}</li>)}
          </ul>
        </div>
      </section>

      <section className="border border-line bg-tile-light p-8">
        <h2 className="text-[28px] text-navy">{h.inviteTitle}</h2>
        <p className="mt-3 max-w-4xl text-[17px] text-slate-700">{h.inviteText}</p>
      </section>

      <section>
        <Zagolovok title={dict.site.coverage} />
        <Coverage lang={lang} dict={dict} cached />
      </section>

      {suppliers.length > 0 && (
        <section>
          <Zagolovok title={h.ourSuppliers} href={`/${lang}/suppliers`} linkLabel={h.showAll} />
          <div className="flex gap-4 overflow-x-auto pb-2">
            {suppliers.map((c) => <NameTile key={c.id} href={`/${lang}/companies/${urlKey(c)}`} name={c.name} logoUrl={c.logoUrl} country={c.country} lang={lang} sub={`${c._count.products} ${dict.site.productsCount}`} />)}
          </div>
        </section>
      )}

      {posts.length > 0 && (
        <section>
          <Zagolovok title={h.articles} href={`/${lang}/blog`} linkLabel={h.showAll} />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{posts.map((p) => <PostCard key={p.id} p={p} lang={lang} dict={dict} />)}</div>
        </section>
      )}

      <section id="apply" className="scroll-mt-4 border border-navy bg-white p-8">
        <h2 className="text-[28px] text-black">{h.apply}</h2>
        <p className="mb-6 mt-2 text-slate-600">{h.applyText}</p>
        <Suspense fallback={<div className="h-80" />}><InquiryForm kind="SUPPLIER" lang={lang} t={dict.content.form} countries={countryOpts} /></Suspense>
      </section>
    </div>
  );
}
