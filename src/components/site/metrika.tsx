"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { METRIKA_ID, PRIVATE_PATH } from "@/lib/metrika";

type Ym = (id: number, method: "hit", url: string, options: { referer?: string; title?: string }) => void;

/** Last address reported to Metrika. Module level, so it survives a layout remount on language change. */
let lastUrl: string | null = null;

function Pageviews() {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => {
    if (PRIVATE_PATH.test(pathname)) return;
    const url = location.origin + pathname + (query ? `?${query}` : "");
    const previous = lastUrl;
    if (url === previous) return;
    lastUrl = url;
    // The first page is counted by the counter's own init.
    if (previous === null) return;
    const ym = (window as unknown as { ym?: Ym }).ym;
    ym?.(METRIKA_ID, "hit", url, { referer: previous, title: document.title });
  }, [pathname, query]);
  return null;
}

/** Reports in-site transitions: Next.js changes pages without a reload, which the counter does not see by itself. */
export function MetrikaPageviews() {
  return (
    <Suspense fallback={null}>
      <Pageviews />
    </Suspense>
  );
}
