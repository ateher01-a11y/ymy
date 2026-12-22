import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { demoHidden } from "@/lib/db";
import { getContacts } from "@/lib/support";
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
    [dict.bx.ref.services, [[`/${lang}/check`, dict.bx.check.menu], [`/${lang}/tools`, dict.bx.tools.title], [`/${lang}/export`, dict.bx.export.menu], [`/${lang}/schedules`, dict.bx.sched.menu], [`/${lang}/freight/index`, dict.bx.index.menu], [`/${lang}/insurance`, dict.bx.insurance.title], [`/${lang}/finance`, dict.bx.finance.title], [`/${lang}/hs`, dict.bx.ref.hsTitle], [`/${lang}/ports`, dict.bx.ref.portsTitle], [`/${lang}/countries`, dict.bx.ref.countriesTitle], [`/${lang}/incoterms`, dict.bx.ref.incotermsTitle]]],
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
            <Suspense fallback={null}><FooterContacts /></Suspense>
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
          <Suspense fallback={null}><DemoNote dict={dict} /></Suspense>
        </div>
      </div>
      <div className="bg-brand-dark py-4 text-sm text-white">
        <div className="mx-auto max-w-[1150px] px-4"><Suspense fallback={f.copyright.replace("{year}", "2022")}><Copyright text={f.copyright} /></Suspense></div>
      </div>
    </footer>
  );
}

/** "All companies are fictional": only while the operator shows the demo data. */
async function DemoNote({ dict }: { dict: Dictionary }) {
  await connection();
  const hidden = await demoHidden();
  return <p className="w-full text-xs text-white/70" data-testid="footer-demo">{hidden ? dict.footer.earlyNote : dict.footer.demo}</p>;
}

/** E-mail, messengers and short legal details from Admin → Chats, for visitors outside Russia. */
async function FooterContacts() {
  await connection();
  const c = await getContacts();
  const req = (c.requisites ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 2);
  if (!c.email && !c.whatsapp && !c.telegram && !req.length) return null;
  return (
    <div className="space-y-1 text-sm text-white/90" data-testid="footer-contacts">
      {c.email && <div><a href={`mailto:${c.email}`} className="hover:underline">{c.email}</a></div>}
      {c.whatsapp && <div>WhatsApp: <a href={`https://wa.me/${c.whatsapp.replace(/\D/g, "")}`} className="hover:underline">{c.whatsapp}</a></div>}
      {c.telegram && <div>Telegram: <a href={/^https?:/.test(c.telegram) ? c.telegram : `https://t.me/${c.telegram.replace(/^@/, "")}`} className="hover:underline">{c.telegram}</a></div>}
      {req.map((x) => <div key={x} className="text-xs text-white/70">{x}</div>)}
    </div>
  );
}

async function Copyright({ text }: { text: string }) {
  await connection();
  const y = new Date().getFullYear();
  return <>{text.replace("{year}", y > 2022 ? `2022–${y}` : "2022")}</>;
}
