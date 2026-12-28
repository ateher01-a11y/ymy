import { NextResponse, type NextRequest } from "next/server";
import { currentProductSlug, slugForId } from "@/lib/slug-redirects";
import { isCuid, slugBase } from "@/lib/slug";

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
// Product pages under an earlier slug (before URLs became transliterated Russian names): 301 to the current URL.
const PRODUCT_PAGE = /^(\/(?:md\/)?[a-z]{2}\/products\/)([^/]+?)(\/[^/]*)?$/;

// Supplier pages and tenders opened by id: 301 to the readable slug. Brands: /brands/Anatolia%20Steel → /brands/anatolia-steel.
const ENTITY_PAGE = /^(\/(?:md\/)?[a-z]{2}\/(companies|rfq)\/)([^/]+)(\/.*)?$/;
const BRAND_PAGE = /^(\/[a-z]{2}\/brands\/)([^/]+)$/;
// Country pages are lower-case: /countries/TR → /countries/tr.
const COUNTRY_PAGE = /^(\/[a-z]{2}\/countries\/)([A-Z]{2})$/;

const MARKDOWN_PAGE = /^\/[a-z]{2}\/(?:(?:products|companies|rfq|blog)\/[^/]+|catalog(?:\/[^/]+)?)\/?$/;

function permanent(request: NextRequest, pathname: string) {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  return NextResponse.redirect(url, 301);
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const product = PRODUCT_PAGE.exec(pathname);
  if (product) {
    const to = await currentProductSlug(decodeURIComponent(product[2])).catch(() => null);
    if (to) {
      return permanent(request, `${product[1]}${to}${product[3] ?? ""}`);
    }
  }
  const entity = ENTITY_PAGE.exec(pathname);
  if (entity && isCuid(entity[3])) {
    const to = await slugForId(entity[2] as "companies" | "rfq", entity[3]).catch(() => null);
    if (to) return permanent(request, `${entity[1]}${to}${entity[4] ?? ""}`);
  }
  const brand = BRAND_PAGE.exec(pathname);
  if (brand) {
    const to = slugBase(decodeURIComponent(brand[2]));
    if (to && to !== brand[2]) return permanent(request, `${brand[1]}${to}`);
  }
  const country = COUNTRY_PAGE.exec(pathname);
  if (country) return permanent(request, `${country[1]}${country[2].toLowerCase()}`);
  // Old category links /catalog?category=metals → /catalog/metals (other filters stay in the query).
  const cat = request.nextUrl.searchParams.get("category");
  if (cat && /^\/[a-z]{2}\/catalog\/?$/.test(pathname) && /^[a-z0-9-]+$/.test(cat)) {
    const url = request.nextUrl.clone();
    url.pathname = `${pathname.replace(/\/$/, "")}/${cat}`;
    url.searchParams.delete("category");
    return NextResponse.redirect(url, 301);
  }
  // HS code search form (/ru/hs?code=1001) → the code's page, answered here so the prerendered list stays static.
  const hsCode = (request.nextUrl.searchParams.get("code") ?? "").replace(/\D/g, "");
  if (hsCode.length >= 2 && /^\/[a-z]{2}\/hs\/?$/.test(pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = `${pathname.replace(/\/$/, "")}/${hsCode.slice(0, 6)}`;
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (pathname.startsWith("/md/")) return;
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
  matcher: ["/((?!_next|api|md/|favicon.ico|.*\\..*).*)", "/md/:lang/products/:slug*", "/md/:lang/companies/:slug*", "/md/:lang/rfq/:slug*"],
};
