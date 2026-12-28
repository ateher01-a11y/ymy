import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { cityName } from "@/lib/geo";
import { getDictionary, hasLocale, pageCopy } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { PORTS } from "@/lib/reference";
import { pageMeta } from "@/lib/seo";
import { ListLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/ports">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const r = (await getDictionary(lang)).bx.ref;
  const copy = await pageCopy(lang, "ports");
  return pageMeta({ lang, path: "/ports", title: copy.title ?? r.portsTitle, description: copy.description ?? r.portsIntro });
}

export default async function PortsPage({ params }: PageProps<"/[lang]/ports">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  const copy = await pageCopy(lang, "ports");
  const by = new Map<string, typeof PORTS>();
  for (const p of PORTS) by.set(p.country, [...(by.get(p.country) ?? []), p]);
  const countries = [...by.keys()].sort((a, b) => countryName(a, lang).localeCompare(countryName(b, lang), lang));
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ label: r.portsTitle }]} />
      <ListLd lang={lang} name={r.portsTitle} items={countries.flatMap((c) => by.get(c)!.map((p) => ({ path: `/ports/${p.id}`, name: cityName(p, lang) })))} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{copy.h1 ?? r.portsTitle}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{copy.intro ?? r.portsIntro}</p>
      </div>
      <div className="columns-1 gap-6 text-sm sm:columns-2 lg:columns-3" data-testid="ports">
        {countries.map((c) => (
          <div key={c} className="mb-4 break-inside-avoid">
            <Link href={`/${lang}/countries/${c.toLowerCase()}`} className="font-semibold text-navy hover:underline">{countryName(c, lang)}</Link>
            <ul className="mt-1">{by.get(c)!.map((p) => <li key={p.id}><Link href={`/${lang}/ports/${p.id}`} className="hover:text-brand">⚓ {cityName(p, lang)}</Link></li>)}</ul>
          </div>
        ))}
      </div>
    </div>
  );
}
