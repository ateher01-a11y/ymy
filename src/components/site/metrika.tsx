"use client";

import { Suspense, useEffect, useLayoutEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { METRIKA_ID, PRIVATE_PATH } from "@/lib/metrika";

type Ym = (id: number, method: "hit", url: string, options: { referer?: string; title?: string }) => void;
type MetrikaWindow = { ym?: Ym; ymyMetrika?: 1 };

/** Last address seen. Module level, so it survives a layout remount on language change. */
let lastUrl: string | null = null;

/**
 * Webvisor cannot be stopped once it runs, so going between public and private pages is a full page load:
 * the private page then opens without the counter, and no private page stays in memory when it starts again.
 */
function crossesBorder(from: string, to: string) {
  return PRIVATE_PATH.test(from) !== PRIVATE_PATH.test(to);
}

function onClick(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target instanceof Element ? e.target.closest("a") : null;
  if (!a || !a.href || a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
  const to = new URL(a.href);
  if (to.origin !== location.origin || !crossesBorder(location.pathname, to.pathname)) return;
  e.preventDefault(); // next/link leaves a prevented click alone
  location.assign(a.href);
}

function Pageviews() {
  const pathname = usePathname();
  const query = useSearchParams().toString();

  useEffect(() => {
    if (!(window as unknown as MetrikaWindow).ymyMetrika) return;
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Layout effect: runs before Webvisor is told about the page just rendered.
  useLayoutEffect(() => {
    const w = window as unknown as MetrikaWindow;
    const url = location.origin + pathname + (query ? `?${query}` : "");
    const previous = lastUrl;
    if (!w.ymyMetrika || url === previous) return;
    lastUrl = url;
    // The first page is counted by the code in <head>.
    if (previous === null) return;
    if (crossesBorder(new URL(previous).pathname, pathname)) {
      // Not a link: a redirect after a form (sign-in, sign-out) or the Back button.
      document.documentElement.classList.add("ym-hide-content"); // Webvisor masks whatever it still sees
      location.replace(url);
    } else if (!PRIVATE_PATH.test(pathname)) {
      w.ym?.(METRIKA_ID, "hit", url, { referer: previous, title: document.title });
    }
  }, [pathname, query]);
  return null;
}

/** Follows in-site transitions, which happen without a reload, and keeps the counter off private pages. */
export function MetrikaPageviews() {
  return (
    <Suspense fallback={null}>
      <Pageviews />
    </Suspense>
  );
}
