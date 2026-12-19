import Link from "next/link";
import { Logo } from "@/components/site/logo";
import type { Dictionary, Locale } from "@/lib/i18n";

/** Footer of the old YMY.ru: blue block with logo, phone and three link columns, dark copyright strip. */
export function SiteFooter({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const s = dict.site;
  const f = s.footer;
  const cols: [string, [string, string][]][] = [
    [s.about, [[`/${lang}/blog`, s.blog], [`/${lang}/info/contacts`, s.contacts], [`/${lang}/info/requisites`, s.requisites]]],
    [f.clients, [[`/${lang}/account/deals`, s.menu.orders], [`/${lang}/faq`, s.faq], [`/${lang}/info/returns`, f.returns], [`/${lang}/rfq`, s.menu.auction]]],
    [f.partners, [[`/${lang}/info/how`, f.becomeSupplier], [`/${lang}/pricing`, dict.bx.pricing.menu], [`/${lang}/developers`, f.api], [`/${lang}/faq`, f.help], [`/${lang}/info/legal`, f.legal]]],
    [dict.bx.ref.services, [[`/${lang}/check`, dict.bx.check.menu], [`/${lang}/tools`, dict.bx.tools.title], [`/${lang}/schedules`, dict.bx.sched.menu], [`/${lang}/freight/index`, dict.bx.index.menu], [`/${lang}/insurance`, dict.bx.insurance.title], [`/${lang}/finance`, dict.bx.finance.title], [`/${lang}/hs`, dict.bx.ref.hsTitle], [`/${lang}/ports`, dict.bx.ref.portsTitle], [`/${lang}/countries`, dict.bx.ref.countriesTitle], [`/${lang}/incoterms`, dict.bx.ref.incotermsTitle]]],
  ];
  return (
    <footer className="mt-16 print:hidden">
      <div className="bg-brand py-14 text-white">
        <div className="mx-auto flex max-w-[1150px] flex-wrap gap-12 px-4">
          <div className="w-full max-w-[300px] space-y-4">
            <Logo href={`/${lang}`} tagline={s.brandTagline} dark />
            <div>
              <a href={`tel:${f.phone.replace(/\D/g, "")}`} className="text-2xl font-bold">{f.phone}</a>
              <div className="text-sm text-white/80">{f.phoneNote}</div>
            </div>
          </div>
          <div className="grid min-w-0 flex-1 basis-[260px] grid-cols-1 gap-8 [overflow-wrap:anywhere] sm:grid-cols-2 lg:grid-cols-4">
            {cols.map(([title, links]) => (
              <ul key={title} className="space-y-3 text-[15px]">
                <li className="font-bold">{title}</li>
                {links.map(([href, label]) => (
                  <li key={label}><Link href={href} className="hover:underline">{label}</Link></li>
                ))}
              </ul>
            ))}
          </div>
          <p className="w-full text-xs text-white/70">{dict.footer.demo}</p>
        </div>
      </div>
      <div className="bg-brand-dark py-4 text-sm text-white">
        <div className="mx-auto max-w-[1150px] px-4">{f.copyright.replace("{year}", "2022")}</div>
      </div>
    </footer>
  );
}
