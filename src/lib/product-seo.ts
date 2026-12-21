import "server-only";
/**
 * Title, meta description and pictures of a product page for search engines and shares.
 * - The title names the product and the price a buyer sees first on the page (the smallest-order tier), not the lowest tier.
 * - The description doesn't repeat the title: supplier, order size and price range, lead time, certificates, and why come here,
 *   whole sentences up to 160 characters (never cut with "…").
 * - A product without photos gets a generated card (./products/[slug]/card) so og:image, twitter:image and schema.org image exist.
 */
import type { Dictionary, Locale } from "@/lib/i18n";
import { t } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { applyPromo } from "@/lib/pricing";
import { sentences } from "@/lib/seo";

type P = {
  slug: string; name: unknown; unit: string; currency: string; moq: unknown; leadTimeDays: number | null; certificates: string[]; images: string[];
  originCountry: string; promoPercent: number | null; promoUntil: Date | null; company: { name: string };
  priceTiers: { minQty: unknown; price: unknown; incoterm: string }[];
};

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => v[k] ?? m);

export function productSeo(p: P, lang: Locale, dict: Dictionary) {
  const s = dict.seo.product;
  const unit = (dict.lot.units as Record<string, string>)[p.unit] ?? p.unit;
  const tiers = [...p.priceTiers].sort((a, b) => Number(a.minQty) - Number(b.minQty)).map((x) => applyPromo(Number(x.price), p));
  const money = (v: number) => formatMoney(v, p.currency, lang);
  const first = tiers[0];
  const low = tiers.length ? Math.min(...tiers) : null;
  const high = tiers.length ? Math.max(...tiers) : null;
  const v: Record<string, string> = {
    name: t(p.name, lang),
    unit,
    price: first != null ? money(first) : "",
    low: low != null ? money(low) : "",
    high: high != null ? money(high) : "",
    moq: formatNumber(Number(p.moq), lang),
    supplier: p.company.name,
    country: countryName(p.originCountry, lang),
    incoterms: [...new Set(p.priceTiers.map((x) => x.incoterm))].join("/"),
    days: p.leadTimeDays != null ? String(p.leadTimeDays) : "",
    certs: p.certificates.join(", "),
  };
  const title = first != null ? fill(s.title, v) : v.name;
  const description = sentences([
    fill(s.supplier, v),
    first == null ? null : low !== high ? fill(s.range, v) : fill(s.single, v),
    p.leadTimeDays != null && fill(s.lead, v),
    p.certificates.length > 0 && fill(s.certs, v),
    s.tail,
  ]);
  return { title, description };
}

/** Photos of the product, or its generated card when it has none. */
export function productImages(p: { slug: string; images: string[] }, lang: Locale, square = false) {
  if (p.images.length) return p.images;
  const card = `/${lang}/products/${p.slug}/card`;
  return square ? [card, `${card}?f=sq`] : [card];
}
