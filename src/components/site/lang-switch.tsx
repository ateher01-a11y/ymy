"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";

type Props = { lang: string; names: Record<string, string> };

/** Language list: the same page with the same quantity, filters and plan in the other language. */
export function LangSwitch(p: Props) {
  return (
    <Suspense fallback={<Items {...p} rest="" />}>
      <Here {...p} />
    </Suspense>
  );
}

function Here(p: Props) {
  const path = usePathname();
  const query = useSearchParams().toString();
  return <Items {...p} rest={path.replace(/^\/[a-z]{2}(?=\/|$)/, "") + (query ? `?${query}` : "")} />;
}

function Items({ lang, names, rest }: Props & { rest: string }) {
  return (
    <ul className="absolute end-0 z-40 mt-1 w-40 border border-line bg-white py-1 text-slate-800 shadow-lg">
      {Object.entries(names).map(([l, name]) => (
        <li key={l}>
          <Link href={`/${l}${rest}`} lang={l} prefetch={false} className={`block px-3 py-1.5 text-sm hover:bg-tile-light ${l === lang ? "font-semibold text-brand" : ""}`}>{name}</Link>
        </li>
      ))}
    </ul>
  );
}
