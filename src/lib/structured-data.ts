import "server-only";
import { urlKey } from "@/lib/slug";
/**
 * schema.org JSON-LD for Google rich results, Yandex, Bing and AI answers (ChatGPT, Perplexity, Alice AI, Gemini):
 * products with wholesale tiered prices, suppliers as organizations, tenders as Demand, FAQ, articles, breadcrumbs.
 */
import { site } from "@/config/site";
import { t, type Dictionary, type Locale } from "@/lib/i18n";
import { plainText } from "@/lib/rich-text";
import { productSpecs } from "@/lib/specs";
import { applyPromo, promoActive } from "@/lib/pricing";
import { siteBase } from "@/lib/agent/offers";

const abs = (u: string) => (u.startsWith("http") ? u : `${siteBase()}${u.startsWith("/") ? "" : "/"}${u}`);

/** UN/CEFACT unit codes, as schema.org wants in unitCode. */
const UNIT_CODE: Record<string, string> = { t: "TNE", kg: "KGM", pcs: "H87", m3: "MTQ", m2: "MTK", m: "MTR", set: "SET", l: "LTR", container: "CH" };
const unitCode = (u: string) => UNIT_CODE[u] ?? "H87";

/** What the marketplace deals with, for Organization.knowsAbout, in the page language. */
const TOPICS: Record<Locale, string[]> = {
  en: ["B2B wholesale", "cross-border trade", "industrial goods", "freight and logistics", "trade finance", "tenders and reverse auctions"],
  ru: ["оптовая торговля B2B", "внешняя торговля", "промышленные товары", "грузоперевозки и логистика", "торговое финансирование", "тендеры и обратные аукционы"],
  zh: ["B2B批发", "跨境贸易", "工业品", "货运与物流", "贸易融资", "招标与反向拍卖"],
  de: ["B2B-Großhandel", "grenzüberschreitender Handel", "Industriegüter", "Fracht und Logistik", "Handelsfinanzierung", "Ausschreibungen und Rückwärtsauktionen"],
  es: ["venta mayorista B2B", "comercio internacional", "productos industriales", "transporte y logística", "financiación comercial", "licitaciones y subastas inversas"],
  it: ["ingrosso B2B", "commercio internazionale", "beni industriali", "trasporti e logistica", "finanza commerciale", "gare e aste al ribasso"],
  fr: ["vente en gros B2B", "commerce international", "produits industriels", "fret et logistique", "financement du commerce", "appels d'offres et enchères inversées"],
  tr: ["B2B toptan ticaret", "sınır ötesi ticaret", "sanayi ürünleri", "taşımacılık ve lojistik", "ticaret finansmanı", "ihaleler ve açık eksiltmeler"],
  ar: ["تجارة الجملة بين الشركات", "التجارة عبر الحدود", "السلع الصناعية", "الشحن والخدمات اللوجستية", "تمويل التجارة", "المناقصات والمزادات العكسية"],
  pt: ["atacado B2B", "comércio internacional", "produtos industriais", "frete e logística", "financiamento comercial", "licitações e leilões reversos"],
};

export function organizationLd(lang: Locale) {
  const base = siteBase();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${base}/#organization`,
    name: site.brand,
    url: base,
    logo: `${base}/logo.svg`,
    description: site.tagline[lang] ?? site.tagline.en,
    knowsAbout: TOPICS[lang],
    // Return terms are each supplier's own, so the site states only the page that describes them. Google takes a bare link
    // at the Organization level only; at the Offer level it wants a country and a return window we don't know.
    hasMerchantReturnPolicy: { "@type": "MerchantReturnPolicy", merchantReturnLink: `${base}/${lang}/info/returns` },
  };
}

export function websiteLd(lang: Locale) {
  const base = siteBase();
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${base}/#website`,
    name: site.brand,
    url: `${base}/${lang}`,
    inLanguage: lang,
    description: site.tagline[lang] ?? site.tagline.en,
    publisher: { "@id": `${base}/#organization` },
    potentialAction: { "@type": "SearchAction", target: { "@type": "EntryPoint", urlTemplate: `${base}/${lang}/catalog?q={search_term_string}` }, "query-input": "required name=search_term_string" },
  };
}

/** The last item (the page itself) may go without a URL. */
export function breadcrumbLd(items: { name: string; url?: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, item: x.url && abs(x.url) })),
  };
}

type P = {
  slug: string; name: unknown; description: unknown; sku: string | null; brand: string | null; images: string[]; originCountry: string; unit: string; currency: string;
  moq: unknown; stock: unknown; leadTimeDays: number | null; hsCode: string | null; attributes: unknown; certificates: string[]; capacityMonth?: unknown; updatedAt: Date;
  promoPercent: number | null; promoUntil: Date | null;
  category: { name: unknown };
  company: { id: string; slug: string | null; name: string; country: string; city: string | null; verified: boolean; rating: unknown };
  priceTiers: { minQty: unknown; price: unknown; incoterm: string }[];
};

export function productLd(p: P, lang: Locale, dict: Dictionary, reviews: { score: number; text: string | null; createdAt: Date; company: { name: string } }[] = []) {
  const url = abs(`/${lang}/products/${p.slug}`);
  const prices = p.priceTiers.map((x) => ({ min: Number(x.minQty), price: applyPromo(Number(x.price), p), incoterm: x.incoterm }));
  const first = [...prices].sort((a, b) => a.min - b.min)[0];
  // The price of the smallest order: the first price on the page and in the title (Google checks they match).
  const low = first ? first.price : null;
  const stock = p.stock == null ? null : Number(p.stock);
  const availability = stock != null && stock > 0 ? "https://schema.org/InStock" : p.capacityMonth != null && Number(p.capacityMonth) > 0 ? "https://schema.org/PreOrder" : "https://schema.org/BackOrder";
  const validUntil = promoActive(p) && p.promoUntil ? p.promoUntil : new Date(Date.now() + 30 * 86_400_000);
  const { specs, certificates } = productSpecs(p, lang, dict.productForm.hsCode);
  const unitText = (dict.lot.units as Record<string, string>)[p.unit] ?? p.unit;
  const seller = { "@type": "Organization", "@id": abs(`/${lang}/companies/${urlKey(p.company)}#org`), name: p.company.name, url: abs(`/${lang}/companies/${urlKey(p.company)}`) };
  const avg = reviews.length ? reviews.reduce((s, r) => s + r.score, 0) / reviews.length : 0;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: t(p.name, lang),
    description: plainText(t(p.description, lang)).slice(0, 5000) || undefined,
    url,
    sku: p.sku ?? undefined,
    image: p.images.length ? p.images.map(abs) : undefined,
    brand: p.brand ? { "@type": "Brand", name: p.brand } : undefined,
    category: t(p.category.name, lang),
    countryOfOrigin: { "@type": "Country", name: p.originCountry },
    manufacturer: seller,
    additionalProperty: [
      ...specs.slice(0, 30).map((a) => ({ "@type": "PropertyValue", name: a.key, ...(p.hsCode && a.key === dict.productForm.hsCode ? { propertyID: "HS" } : {}), value: a.value })),
      ...(certificates.length ? [{ "@type": "PropertyValue", name: dict.product.certificates, value: certificates.join(", ") }] : []),
      ...(p.leadTimeDays != null ? [{ "@type": "PropertyValue", name: `${dict.catalog.lead}, ${dict.catalog.days}`, value: p.leadTimeDays }] : []),
    ],
    ...(low != null && first
      ? {
          offers: {
            "@type": "Offer",
            url,
            price: Math.round(low * 100) / 100,
            priceCurrency: p.currency,
            priceValidUntil: validUntil.toISOString().slice(0, 10),
            availability,
            itemCondition: "https://schema.org/NewCondition",
            businessFunction: "https://purl.org/goodrelations/v1#Sell",
            eligibleCustomerType: "https://purl.org/goodrelations/v1#Business",
            eligibleQuantity: { "@type": "QuantitativeValue", minValue: Number(p.moq), unitCode: unitCode(p.unit), unitText },
            ...(p.leadTimeDays != null ? { deliveryLeadTime: { "@type": "QuantitativeValue", value: p.leadTimeDays, unitCode: "DAY" } } : {}),
            ...(stock != null ? { inventoryLevel: { "@type": "QuantitativeValue", value: stock, unitCode: unitCode(p.unit) } } : {}),
            // Wholesale tiers: the price per unit from each quantity, with the Incoterms rule it is quoted on.
            priceSpecification: prices.map((x) => ({
              "@type": "UnitPriceSpecification",
              price: Math.round(x.price * 100) / 100,
              priceCurrency: p.currency,
              unitCode: unitCode(p.unit),
              eligibleQuantity: { "@type": "QuantitativeValue", minValue: x.min, unitCode: unitCode(p.unit) },
              description: `${dict.productPage.priceFrom.replace("{unit}", unitText).replace("{n}", `${x.min} ${unitText}`)}, ${x.incoterm}`,
            })),
            seller,
            availableAtOrFrom: { "@type": "Place", address: { "@type": "PostalAddress", addressCountry: p.company.country, addressLocality: p.company.city ?? undefined } },
          },
        }
      : {}),
    ...(reviews.length
      ? {
          aggregateRating: { "@type": "AggregateRating", ratingValue: Math.round(avg * 10) / 10, reviewCount: reviews.length, bestRating: 5, worstRating: 1 },
          review: reviews.slice(0, 5).map((r) => ({ "@type": "Review", reviewRating: { "@type": "Rating", ratingValue: r.score, bestRating: 5 }, author: { "@type": "Organization", name: r.company.name }, datePublished: r.createdAt.toISOString().slice(0, 10), reviewBody: r.text ?? undefined })),
        }
      : {}),
  };
}

type C = { id: string; slug: string | null; name: string; country: string; city: string | null; website: string | null; description: unknown; logoUrl: string | null; rating: unknown; awards: string[]; deliveryRegions: string[] };

export function companyLd(c: C, lang: Locale, o: { products: number; reviewCount: number; categories: string[] }) {
  const url = abs(`/${lang}/companies/${urlKey(c)}`);
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${url}#org`,
    name: c.name,
    url,
    sameAs: c.website ? [c.website] : undefined,
    logo: c.logoUrl ? abs(c.logoUrl) : undefined,
    description: t(c.description, lang) || undefined,
    address: { "@type": "PostalAddress", addressCountry: c.country, addressLocality: c.city ?? undefined },
    areaServed: c.deliveryRegions.length ? c.deliveryRegions : undefined,
    award: c.awards.length ? c.awards : undefined,
    knowsAbout: o.categories.length ? o.categories : undefined,
    hasOfferCatalog: o.products ? { "@type": "OfferCatalog", name: c.name, numberOfItems: o.products } : undefined,
    ...(c.rating != null && o.reviewCount > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: Number(c.rating), reviewCount: o.reviewCount, bestRating: 5, worstRating: 1 } } : {}),
  };
}

export function faqLd(items: { q: string; a: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((i) => ({ "@type": "Question", name: i.q, acceptedAnswer: { "@type": "Answer", text: i.a } })),
  };
}

export function articleLd(o: { lang: Locale; slug: string; title: string; excerpt?: string; image?: string | null; images?: string[]; published?: Date | null; modified: Date; keywords?: string[]; section?: string | null; wordCount?: number }) {
  const url = abs(`/${o.lang}/blog/${o.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    "@id": `${url}#article`,
    headline: o.title.slice(0, 110),
    description: o.excerpt || undefined,
    image: o.image || o.images?.length ? [...(o.image ? [abs(o.image)] : []), ...(o.images ?? []).map(abs)] : undefined,
    keywords: o.keywords?.length ? o.keywords.join(", ") : undefined,
    articleSection: o.section || undefined,
    wordCount: o.wordCount || undefined,
    isAccessibleForFree: true,
    datePublished: (o.published ?? o.modified).toISOString(),
    dateModified: o.modified.toISOString(),
    inLanguage: o.lang,
    mainEntityOfPage: url,
    author: { "@id": `${siteBase()}/#organization` },
    publisher: { "@id": `${siteBase()}/#organization` },
  };
}

/** A purchase tender: schema.org Demand (what a buyer wants to buy, how much, where, until when). */
export function demandLd(r: { id: string; slug: string | null; title: string; description: string | null; quantity: unknown; unit: string; destination: string; destCountry: string; targetPrice: unknown; currency: string; closesAt: Date; createdAt: Date }, lang: Locale, buyer?: string) {
  const url = abs(`/${lang}/rfq/${urlKey(r)}`);
  return {
    "@context": "https://schema.org",
    "@type": "Demand",
    "@id": `${url}#demand`,
    name: r.title,
    description: r.description ?? undefined,
    url,
    availabilityStarts: r.createdAt.toISOString(),
    availabilityEnds: r.closesAt.toISOString(),
    validThrough: r.closesAt.toISOString(),
    businessFunction: "https://purl.org/goodrelations/v1#Buy",
    eligibleQuantity: { "@type": "QuantitativeValue", value: Number(r.quantity), unitCode: unitCode(r.unit), unitText: r.unit },
    areaServed: { "@type": "Place", name: r.destination, address: { "@type": "PostalAddress", addressCountry: r.destCountry, addressLocality: r.destination } },
    ...(r.targetPrice != null ? { priceSpecification: { "@type": "UnitPriceSpecification", price: Number(r.targetPrice), priceCurrency: r.currency, unitCode: unitCode(r.unit) } } : {}),
    ...(buyer ? { seller: { "@type": "Organization", name: buyer } } : {}),
  };
}

export function itemListLd(name: string, items: { name: string; url: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((x, i) => ({ "@type": "ListItem", position: i + 1, name: x.name, url: abs(x.url) })),
  };
}

export type PageType = "WebPage" | "CollectionPage" | "AboutPage" | "ContactPage";

/** A section page as part of the site. `about`: the kind of goods a catalog page describes, with its HS codes. */
export function webPageLd(o: { lang: Locale; path: string; name: string; description?: string; type?: PageType; about?: { name: string; hsCodes: string[] } }) {
  const url = abs(`/${o.lang}${o.path}`);
  return {
    "@context": "https://schema.org",
    "@type": o.type ?? "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: o.name,
    description: o.description || undefined,
    inLanguage: o.lang,
    isPartOf: { "@id": `${siteBase()}/#website` },
    publisher: { "@id": `${siteBase()}/#organization` },
    about: o.about ? { "@type": "Thing", name: o.about.name, identifier: o.about.hsCodes.length ? o.about.hsCodes.map((c) => ({ "@type": "PropertyValue", propertyID: "HS", value: c })) : undefined } : undefined,
  };
}

/** The operator's contacts shown on the contacts page, added to the organization of the layout (same @id). */
export function contactsLd(c: { phone?: string; email?: string; telegram?: string; whatsapp?: string }) {
  const links = [c.telegram, c.whatsapp].filter(Boolean);
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteBase()}/#organization`,
    name: site.brand,
    contactPoint: { "@type": "ContactPoint", contactType: "customer support", telephone: c.phone || undefined, email: c.email || undefined, url: links.length ? links : undefined },
  };
}

/** A manufacturer that has not joined yet: only the public facts its page shows, no offers. */
export function producerLd(p: { slug: string; name: string; nativeName: string | null; country: string; city: string | null; founded: number | null }, lang: Locale, o: { site: string | null; about?: string; industries: string[]; wikidata: string | null }) {
  const url = abs(`/${lang}/producers/${p.slug}`);
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${url}#org`,
    name: p.name,
    alternateName: p.nativeName && p.nativeName !== p.name ? p.nativeName : undefined,
    url: o.site ?? url,
    mainEntityOfPage: url,
    description: o.about || undefined,
    foundingDate: p.founded ? String(p.founded) : undefined,
    address: { "@type": "PostalAddress", addressCountry: p.country, addressLocality: p.city ?? undefined },
    knowsAbout: o.industries.length ? o.industries : undefined,
    sameAs: o.wikidata ? [`https://www.wikidata.org/wiki/${o.wikidata}`] : undefined,
  };
}

const place = (name: string, country: string) => ({ "@type": "Place", name, address: { "@type": "PostalAddress", addressCountry: country, addressLocality: name } });

/** A carrier's trip with free space: a freight service with its price per unit. At a space auction the price is still open, so none is given. */
export function freightOfferLd(o: { id: string; mode: string; origin: string; originCountry: string; destination: string; destCountry: string; price: unknown; currency: string; capacity: unknown; capacityUnit: string; auctionEndsAt: Date | null; carrier: { id: string; slug: string | null; name: string } }, lang: Locale, mode: string) {
  const url = abs(`/${lang}/logistics/${o.id}`);
  const carrier = abs(`/${lang}/companies/${urlKey(o.carrier)}`);
  // Containers and pallets have no weight or volume code: the unit goes as text.
  const unit = UNIT_CODE[o.capacityUnit] ? { unitCode: UNIT_CODE[o.capacityUnit] } : { unitText: o.capacityUnit };
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${url}#service`,
    name: `${o.origin} → ${o.destination}`,
    serviceType: mode,
    url,
    provider: { "@type": "Organization", "@id": `${carrier}#org`, name: o.carrier.name, url: carrier },
    areaServed: [place(o.origin, o.originCountry), place(o.destination, o.destCountry)],
    offers: {
      "@type": "Offer",
      url,
      ...(o.auctionEndsAt ? { availabilityEnds: o.auctionEndsAt.toISOString() } : { priceSpecification: { "@type": "UnitPriceSpecification", price: Number(o.price), priceCurrency: o.currency, ...unit } }),
      inventoryLevel: { "@type": "QuantitativeValue", value: Number(o.capacity), ...unit },
    },
  };
}

/** A shipper's open transport tender: demand for a freight service. */
export function freightTenderLd(r: { id: string; origin: string; originCountry: string; destination: string; destCountry: string; cargo: string; deadline: Date; createdAt: Date; maxPrice: unknown; currency: string }, lang: Locale, name: string) {
  const url = abs(`/${lang}/freight/tenders/${r.id}`);
  return {
    "@context": "https://schema.org",
    "@type": "Demand",
    "@id": `${url}#demand`,
    name,
    description: r.cargo,
    url,
    availabilityStarts: r.createdAt.toISOString(),
    availabilityEnds: r.deadline.toISOString(),
    validThrough: r.deadline.toISOString(),
    areaServed: [place(r.origin, r.originCountry), place(r.destination, r.destCountry)],
    ...(r.maxPrice != null ? { priceSpecification: { "@type": "PriceSpecification", maxPrice: Number(r.maxPrice), priceCurrency: r.currency } } : {}),
  };
}

export function portLd(p: { id: string; country: string; lat: number; lon: number }, lang: Locale, name: string) {
  const url = abs(`/${lang}/ports/${p.id}`);
  return { "@context": "https://schema.org", "@type": "Place", "@id": `${url}#place`, name, url, address: { "@type": "PostalAddress", addressCountry: p.country }, geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lon } };
}

export function countryLd(code: string, lang: Locale, name: string) {
  const url = abs(`/${lang}/countries/${code.toLowerCase()}`);
  return { "@context": "https://schema.org", "@type": "Country", "@id": `${url}#country`, name, url, identifier: { "@type": "PropertyValue", propertyID: "ISO 3166-1 alpha-2", value: code } };
}

/** One HS code: a term of the HS nomenclature. */
export function hsCodeLd(code: string, lang: Locale, name: string, setName: string) {
  const url = abs(`/${lang}/hs/${code}`);
  return { "@context": "https://schema.org", "@type": "DefinedTerm", "@id": `${url}#term`, termCode: code, name, url, inDefinedTermSet: { "@type": "DefinedTermSet", "@id": abs(`/${lang}/hs#terms`), name: setName, url: abs(`/${lang}/hs`) } };
}

/** A reference table of terms on one page (HS chapters, Incoterms rules). */
export function termSetLd(path: string, lang: Locale, name: string, terms: { code: string; name: string; description?: string; url: string }[]) {
  const url = abs(`/${lang}${path}`);
  return {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet",
    "@id": `${url}#terms`,
    name,
    url,
    inLanguage: lang,
    hasDefinedTerm: terms.map((x) => ({ "@type": "DefinedTerm", termCode: x.code, name: x.name, description: x.description, url: abs(x.url) })),
  };
}
