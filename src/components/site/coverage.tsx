import { ExampleBadge } from "@/components/site/example";
import type { Dictionary, Locale } from "@/lib/i18n";
import { cachedCoverage, getCoverage } from "@/lib/queries";
import { countryName } from "@/lib/money";
import { flag } from "@/components/site/blocks";

/** "Зона охвата": countries, routes and companies on the platform; `cached`: from the hourly data cache (prerendered pages). */
export async function Coverage({ lang, dict, cached = false }: { lang: Locale; dict: Dictionary; cached?: boolean }) {
  const cov = cached ? await cachedCoverage() : await getCoverage();
  const st = dict.site.coverageStats;
  if (!cov.companies) return null; // nothing to show yet (demo data hidden, no real suppliers)
  return (
    <div className="mt-6 border border-line bg-tile-light p-6">
      {/* The figures count the example companies too while they are shown. */}
      <ExampleBadge of={cov} dict={dict} className="mb-3" />
      <dl className="mb-5 flex flex-wrap gap-10">
        {([[cov.countries.length, st.countries], [cov.routes, st.routes], [cov.companies, st.companies]] as const).map(([n, label]) => (
          <div key={label}>
            <dt className="text-[32px] font-bold text-brand">{n}</dt>
            <dd className="text-sm text-muted">{label}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap gap-2">
        {cov.countries.map((c) => (
          <span key={c} className="border border-line bg-white px-2.5 py-1 text-sm">{flag(c)} {countryName(c, lang)}</span>
        ))}
      </div>
    </div>
  );
}
