import Link from "next/link";
import { site } from "@/config/site";

/** The YMY.ru mark: a 3×3 grid of red crosses, the "YMY" wordmark and the red ".ru" badge. */
/** `compact`: hide the tagline on narrow phones so the header icons fit on the logo row. */
export function Logo({ href, tagline, dark = false, compact = false }: { href: string; tagline: string; dark?: boolean; compact?: boolean }) {
  const tld = process.env.NEXT_PUBLIC_BRAND_TLD ?? ".ru";
  return (
    <Link href={href} className="flex shrink-0 items-center gap-3" aria-label={site.brand}>
      <span className="grid grid-cols-3 gap-[5px]" aria-hidden>
        {Array.from({ length: 9 }).map((_, i) => (
          <span key={i} className="relative block h-[11px] w-[11px]">
            <span className="absolute left-1/2 top-0 h-full w-[3px] -translate-x-1/2 bg-ymyred" />
            <span className="absolute left-0 top-1/2 h-[3px] w-full -translate-y-1/2 bg-ymyred" />
          </span>
        ))}
      </span>
      <span className="leading-none">
        <span className="flex items-start">
          <span className={`text-[34px] font-bold tracking-tight ${dark ? "text-white" : "text-black"}`}>{site.brand}</span>
          {tld && <span className="ms-0.5 mt-0.5 bg-ymyred px-1.5 py-0.5 text-[18px] font-medium text-white">{tld}</span>}
        </span>
        <span className={`mt-1 max-w-[190px] ${compact ? "hidden min-[440px]:block" : "block"} text-[12px] leading-tight ${dark ? "text-white/90" : "text-slate-800"}`}>{tagline}</span>
      </span>
    </Link>
  );
}
