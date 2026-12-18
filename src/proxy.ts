import { NextResponse, type NextRequest } from "next/server";

const locales = ["en", "ru", "zh", "de", "es", "it", "fr", "tr", "ar", "pt"];
const defaultLocale = "en";

function pickLocale(request: NextRequest): string {
  const header = request.headers.get("accept-language") ?? "";
  const preferred = header
    .split(",")
    .map((part) => part.split(";")[0].trim().slice(0, 2).toLowerCase());
  return preferred.find((l) => locales.includes(l)) ?? defaultLocale;
}

// AI agents that ask for Markdown get the plain copy of product, supplier, tender and catalog pages.
const MARKDOWN_PAGE = /^\/[a-z]{2}\/(?:(?:products|companies|rfq|blog)\/[^/]+|catalog)\/?$/;

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (MARKDOWN_PAGE.test(pathname) && /text\/markdown/.test(request.headers.get("accept") ?? "") && !/text\/html/.test(request.headers.get("accept") ?? "")) {
    const url = request.nextUrl.clone();
    url.pathname = `/md${pathname}`;
    return NextResponse.rewrite(url);
  }
  const hasLocale = locales.some((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  if (hasLocale) return;

  request.nextUrl.pathname = `/${pickLocale(request)}${pathname}`;
  return NextResponse.redirect(request.nextUrl);
}

export const config = {
  matcher: ["/((?!_next|api|md/|favicon.ico|.*\\..*).*)"],
};
