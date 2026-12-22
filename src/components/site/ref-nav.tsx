import Link from "next/link";
import type { Dictionary, Locale } from "@/lib/i18n";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbLd } from "@/lib/structured-data";

/** Breadcrumbs and the strip of reference sections (HS codes, ports, countries, routes, Incoterms, calculators). */
export function RefNav({ lang, dict, trail }: { lang: Locale; dict: Dictionary; trail: { href?: string; label: string }[] }) {
  const r = dict.bx.ref;
  const tabs = [["/hs", r.hsTitle], ["/ports", r.portsTitle], ["/countries", r.countriesTitle], ["/incoterms", r.incotermsTitle], ["/tools", dict.bx.tools.title], ["/freight/index", dict.bx.index.menu], ["/schedules", dict.bx.sched.menu]] as const;
  return (
    <div className="space-y-3">
      <JsonLd data={breadcrumbLd([{ name: dict.supplier.home, url: `/${lang}` }, ...trail.map((t) => ({ name: t.label, url: t.href && `/${lang}${t.href}` }))])} />
      <nav className="text-sm text-muted" aria-label="breadcrumbs">
        <Link href={`/${lang}`} className="hover:underline">{dict.supplier.home}</Link>
        {trail.map((t, i) => <span key={i}> / {t.href ? <Link href={`/${lang}${t.href}`} className="hover:underline">{t.label}</Link> : t.label}</span>)}
      </nav>
      <div className="flex flex-wrap gap-2 text-xs">
        {tabs.map(([h, l]) => <Link key={h} href={`/${lang}${h}`} className="border border-line bg-[#F3F4F6] px-3 py-1.5 hover:border-brand hover:bg-brand hover:text-white">{l}</Link>)}
      </div>
    </div>
  );
}
