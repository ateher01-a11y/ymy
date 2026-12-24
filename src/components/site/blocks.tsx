import Link from "next/link";
import type { Dictionary, Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";

export function flag(code: string) {
  return code.length === 2 ? String.fromCodePoint(...[...code.toUpperCase()].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65)) : "🌐";
}

/** Light-blue banner strip of the old site ("skidkaBanner"). */
export function Banner({ title, text, cta, href }: { title: string; text: string; cta: string; href: string }) {
  return (
    <div className="my-12 flex flex-wrap items-center justify-between gap-6 border border-navy bg-[linear-gradient(110deg,#c4e2ff_0%,#edf6ff_55%,#c4e2ff_100%)] px-8 py-10 sm:px-12">
      <p className="max-w-2xl text-lg text-navy">
        <strong className="block text-[28px] font-bold leading-tight">{title}</strong>
        {text}
      </p>
      <Link href={href} className="bg-brand px-10 py-3 text-lg text-white transition hover:bg-[#003eff]">{cta}</Link>
    </div>
  );
}

/** Small white logo-like tile used for suppliers and brands strips. */
export function NameTile({ href, name, sub, logoUrl, country, lang }: { href: string; name: string; sub?: string; logoUrl?: string | null; country?: string; lang: Locale }) {
  return (
    <Link href={href} className="flex h-[110px] w-[175px] shrink-0 flex-col items-center justify-center gap-1 border border-line bg-white p-3 text-center transition hover:border-brand hover:shadow-md">
      {logoUrl ? (
        <img src={logoUrl} alt={name} className="max-h-12 max-w-full object-contain" />
      ) : (
        <span className="line-clamp-2 text-[15px] font-bold leading-5 text-navy">{name}</span>
      )}
      <span className="text-[11px] text-muted">
        {country && <>{flag(country)} {countryName(country, lang)}</>}
        {sub && <span className="block">{sub}</span>}
      </span>
    </Link>
  );
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="mb-8 text-[30px] leading-tight text-black sm:text-[36px]">{children}</h1>;
}

export function EmptyNote({ dict, next = false, invite, rfq }: { dict: Dictionary; next?: boolean; invite?: string; rfq?: string }) {
  return (
    <div className="border border-dashed border-line bg-tile-light p-8 text-center text-muted" data-testid="empty-note">
      {rfq ? dict.launch.emptyCatalog : invite ? dict.footer.earlyNote : next ? dict.site.comingNext : dict.site.empty}
      {rfq && <div className="mt-4"><Link href={rfq} rel="nofollow" className="inline-block bg-brand px-5 py-2 text-sm font-semibold text-white" data-testid="empty-rfq">{dict.launch.emptyCta}</Link></div>}
      {invite && !rfq && (
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link href={`/${invite}/register`} className="bg-brand px-5 py-2 text-sm font-semibold text-white">{dict.auth.submitRegister}</Link>
          <Link href={`/${invite}/rfq/new`} className="border border-brand px-5 py-2 text-sm font-semibold text-brand">{dict.site.banner2.cta}</Link>
        </div>
      )}
    </div>
  );
}

export function Faq({ items }: { items: { q: string; a: string }[] }) {
  return (
    <div className="divide-y divide-line border-y border-line">
      {items.map((f) => (
        <details key={f.q} className="group py-4">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[18px] font-medium text-navy">
            {f.q}
            <span className="text-2xl text-brand transition group-open:rotate-45">+</span>
          </summary>
          <p className="mt-3 max-w-4xl text-slate-700">{f.a}</p>
        </details>
      ))}
    </div>
  );
}

export function Stars({ value, size = "text-base" }: { value: number; size?: string }) {
  const n = Math.round(value);
  return <span className={`${size} text-amber-400`} aria-label={value.toFixed(1)}>{"★".repeat(n)}<span className="text-slate-300">{"★".repeat(5 - n)}</span></span>;
}
