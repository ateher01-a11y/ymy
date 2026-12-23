import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { CITIES, cityById, cityName, distanceKm, type City } from "@/lib/geo";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { PORTS, tripsThrough } from "@/lib/reference";
import { pageMeta, prerendered } from "@/lib/seo";
import { osmEmbed } from "@/lib/tracking";
import { JsonLd } from "@/components/site/json-ld";
import { portLd } from "@/lib/structured-data";

const portOf = (id: string) => { const c = cityById(id); return c?.port ? c : null; };

export async function generateMetadata({ params }: PageProps<"/[lang]/ports/[id]">): Promise<Metadata> {
  const { lang, id } = await params;
  const p = portOf(id);
  if (!hasLocale(lang) || !p) return {};
  const r = (await getDictionary(lang)).bx.ref;
  const name = cityName(p, lang);
  return pageMeta({ lang, path: `/ports/${id}`, title: r.portTitle.replace("{name}", name), description: r.portIntro.replace("{name}", name).replace("{country}", countryName(p.country, lang)) });
}

/** Every port is prerendered in the main languages; the other languages render on the first visit and are cached. */
export async function generateStaticParams({ params }: { params: { lang: string } }) {
  return prerendered(params.lang) ? PORTS.map((p) => ({ id: p.id })) : [{ id: PORTS[0].id }];
}

/*
 * The page is rendered from static data and cached reads, outside any <Suspense>, so its text is in <main> of the
 * first HTML response (crawlers that don't run scripts index it instead of an empty placeholder).
 */
export default async function PortPage({ params }: PageProps<"/[lang]/ports/[id]">) {
  const { lang, id } = await params;
  const p = portOf(id);
  if (!hasLocale(lang) || !p) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  const name = cityName(p, lang);
  const map = osmEmbed([p]);
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ href: "/ports", label: r.portsTitle }, { label: name }]} />
      <JsonLd data={portLd(p, lang, r.portTitle.replace("{name}", name))} />
      <div>
        <h1 className="text-2xl font-bold text-navy">⚓ {r.portTitle.replace("{name}", name)}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{r.portIntro.replace("{name}", name).replace("{country}", countryName(p.country, lang))}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="border border-line bg-white p-5 text-sm lg:col-span-1">
          <dl className="space-y-1">
            <div className="flex justify-between"><dt className="text-muted">{r.country}</dt><dd><Link href={`/${lang}/countries/${p.country.toLowerCase()}`} className="hover:text-brand">{countryName(p.country, lang)}</Link></dd></div>
            <div className="flex justify-between"><dt className="text-muted">{r.coords}</dt><dd className="font-mono text-xs">{p.lat.toFixed(2)}, {p.lon.toFixed(2)}</dd></div>
          </dl>
          <div className="mt-3 flex flex-col gap-1">
            <Link href={`/${lang}/freight?from=${p.id}`} className="text-brand hover:underline">{r.freightFrom.replace("{name}", name)} →</Link>
            <Link href={`/${lang}/freight?to=${p.id}`} className="text-brand hover:underline">{r.freightTo.replace("{name}", name)} →</Link>
            <Link href={`/${lang}/schedules?from=${p.country}`} className="text-brand hover:underline">{dict.bx.sched.title} →</Link>
            <Link href={`/${lang}/freight/tenders/new`} className="text-brand hover:underline">{dict.bx.ft.create} →</Link>
          </div>
        </section>
        {map && <iframe title={name} src={map} className="h-64 w-full border border-line lg:col-span-2" loading="lazy" />}
      </div>
      <Trips lang={lang} dict={dict} p={p} />
      <section>
        <h2 className="mb-2 font-semibold">{r.nearPorts}</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          {PORTS.filter((x) => x.id !== p.id).sort((a, b) => distanceKm(a, p) - distanceKm(b, p)).slice(0, 8).map((x) => (
            <Link key={x.id} href={`/${lang}/ports/${x.id}`} className="border border-line px-2 py-1 hover:border-brand">{cityName(x, lang)} <span className="text-xs text-muted">{formatNumber(Math.round(distanceKm(x, p)), lang)} km</span></Link>
          ))}
        </div>
        <h2 className="mb-2 mt-4 font-semibold">{r.hinterland}</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          {CITIES.filter((x) => !x.port && x.country === p.country).slice(0, 12).map((x) => <Link key={x.id} href={`/${lang}/freight?from=${p.id}&to=${x.id}`} className="border border-line px-2 py-1 hover:border-brand">{name} → {cityName(x, lang)}</Link>)}
        </div>
      </section>
    </div>
  );
}

async function Trips({ lang, dict, p }: { lang: Locale; dict: Dictionary; p: City }) {
  const r = dict.bx.ref;
  const trips = await tripsThrough([p.en, p.ru]);
  return (
    <section className="border border-line bg-white p-5">
      <h2 className="mb-2 font-semibold">{r.trips}</h2>
      {trips.length === 0 ? <p className="text-sm text-muted">{r.noTrips}</p> : (
        <ul className="text-sm">{trips.map((o) => (
          <li key={o.id} className="flex flex-wrap justify-between gap-2 border-b border-line py-1.5">
            <Link href={`/${lang}/logistics/${o.id}`} className="hover:text-brand">{o.origin} → {o.destination}</Link>
            <span className="text-muted">{o.carrier.name} · {o.transitDays} {dict.bx.sched.days} · {formatMoney(o.price, o.currency, lang)} / {o.capacityUnit}</span>
          </li>
        ))}</ul>
      )}
    </section>
  );
}
