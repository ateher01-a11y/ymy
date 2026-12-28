import "server-only";
import { urlKey } from "@/lib/slug";
/**
 * Plain Markdown versions of the portal for AI: llms.txt (map of the site), llms-full.txt (catalog digest)
 * and /md/{lang}/… copies of product, supplier, tender and catalog pages — no menus or scripts, facts first,
 * every number with its unit and currency.
 */
import { db } from "@/lib/db";
import { site } from "@/config/site";
import { locales, t, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { applyPromo } from "@/lib/pricing";
import { acceptedPayments } from "@/lib/pricing";
import { productOffer, siteBase } from "@/lib/agent/offers";
import { TOOLS } from "@/lib/agent/tools";
import { type GoodsCategory, categoryChildren, goodsTree, inCategory } from "@/lib/goods";

const n = (v: unknown, lang: string) => new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(Number(v));
const money = (v: unknown, cur: string, lang: string) => `${n(v, lang)} ${cur}`;
/** Marks the pages of the demo companies, whose lists AI readers don't get at all. */
const EXAMPLE = "> Example: an invented company with invented prices, shows how the portal works. Not a real offer.\n\n";
const line = (k: string, v: unknown) => (v == null || v === "" ? "" : `- **${k}:** ${v}\n`);

export async function llmsTxt() {
  const base = siteBase();
  const [cats, suppliers, products, companies] = await Promise.all([
    db.category.findMany({ where: { parentId: null }, orderBy: { sort: "asc" }, include: { _count: { select: { products: { where: { published: true, company: { blocked: false, demo: false } } } } } } }),
    db.company.findMany({ where: { blocked: false, demo: false, products: { some: { published: true } } }, orderBy: [{ verified: "desc" }, { dealsDone: "desc" }], take: 25 }),
    db.product.count({ where: { published: true, company: { demo: false } } }),
    db.company.count({ where: { blocked: false, demo: false } }),
  ]);
  return `# ${site.brand}

> ${site.tagline.en}. Manufacturers, suppliers, buyers, carriers and terminals of many countries trade wholesale and large wholesale here: prices by volume, the full delivered price to the buyer's city (freight, duties, port, bank and trade costs), tenders and reverse auctions, deals with documents and freight search. ${n(products, "en")} products from ${n(companies, "en")} companies, 10 languages.

Русский: ${site.tagline.ru}. Цена «под ключ» до города покупателя, тендеры, сделки с документами, поиск перевозки.

Prices shown are the sellers' prices; delivered totals are the portal's estimates (VAT shown apart). Paying and signing contracts are done by people; AI agents can search, compare and prepare orders and tenders within limits set by the company.

## For AI agents
- [MCP server](${base}/api/mcp): Streamable HTTP, no key needed for search and prices. Tools: ${TOOLS.map((x) => x.name).join(", ")}.
- [Agent tools as REST](${base}/api/v1/agent/tools): the same tools with JSON Schemas, POST /api/v1/agent/tools/{name}.
- [OpenAPI 3.1](${base}/api/v1/openapi.json): full REST API for ERP/CRM integration (company API keys).
- [Developer docs](${base}/en/developers): keys, scopes (read / write / order), money limits, webhooks.
- [AI purchasing assistant](${base}/en/assistant?q=500%20t%20rebar%20to%20Kazan): plain-words request → ranked delivered offers.
- [Full catalog digest](${base}/llms-full.txt)

## Main sections
- [Catalog](${base}/en/catalog): all goods, filters by category, origin, quantity, delivery city and delivered price
- [Suppliers](${base}/en/suppliers): manufacturers and suppliers with ratings and terms
- [Tenders](${base}/en/rfq): open purchase tenders and reverse auctions
- [Freight search](${base}/en/freight): compare sea, rail, road and air delivery
- [Logistics](${base}/en/logistics): routes and free space of carriers
- [Transport competitions](${base}/en/freight/tenders): shippers post cargo, carriers compete with prices
- [Departure schedules](${base}/en/schedules), [freight index](${base}/en/freight/index), [cargo tracking](${base}/en/track)
- [Counterparty check](${base}/en/check): dossier of a company before a deal
- [HS codes](${base}/en/hs), [ports](${base}/en/ports), [countries](${base}/en/countries), [Incoterms 2020](${base}/en/incoterms), [calculators](${base}/en/tools)
- [Pricing](${base}/en/pricing), [trade finance](${base}/en/finance), [cargo insurance](${base}/en/insurance)
- [World prices](${base}/en/exchanges): exchange prices of commodities vs sellers' prices
- [FAQ](${base}/en/faq): how buying, selling, payment, delivery and commission work
- [How to sell](${base}/en/info/how): for suppliers

## Guides and articles
Buyer and seller guides on petroleum products, industrial goods, trade and logistics; every article exists in ${locales.length} languages (/{lang}/blog/{slug}, Markdown at /md/{lang}/blog/{slug}).
${(await blogIndexMd()) || "- [Blog](" + base + "/en/blog)"}

## Catalog categories
${cats.map((c) => `- [${t(c.name, "en")}](${base}/md/en/catalog/${c.slug}): ${c._count.products} products (${t(c.name, "ru")})`).join("\n")}

## Suppliers
${suppliers.map((c) => `- [${c.name}](${base}/md/en/companies/${urlKey(c)}): ${c.type.toLowerCase()}, ${countryName(c.country, "en")}${c.verified ? ", verified" : ""}`).join("\n")}

## Optional
- Pages in Markdown: add /md before any product, supplier, tender or catalog URL, e.g. ${base}/md/en/catalog, or send "Accept: text/markdown".
- Languages: ${locales.join(", ")} (path prefix, e.g. /ru/catalog).
- [Sitemap](${base}/sitemap.xml)
`;
}

export async function llmsFull() {
  const base = siteBase();
  const rows = await db.product.findMany({
    where: { published: true, company: { blocked: false, demo: false } },
    include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } },
    orderBy: [{ category: { sort: "asc" } }, { updatedAt: "desc" }],
    take: 5000,
  });
  const byCat = new Map<string, typeof rows>();
  for (const p of rows) byCat.set(t(p.category.name, "en"), [...(byCat.get(t(p.category.name, "en")) ?? []), p]);
  const head = await llmsTxt();
  const body = [...byCat].map(([cat, ps]) =>
    `## ${cat}\n${ps.map((p) => {
      const low = p.priceTiers.length ? Math.min(...p.priceTiers.map((x) => applyPromo(Number(x.price), p))) : null;
      return `- [${t(p.name, "en")}](${base}/md/en/products/${p.slug}): ${low != null ? `from ${money(low, p.currency, "en")}/${p.unit}` : "price on request"}, MOQ ${n(p.moq, "en")} ${p.unit}, ${countryName(p.originCountry, "en")}, ${p.company.name}${p.company.verified ? " (verified)" : ""}${p.hsCode ? `, HS ${p.hsCode}` : ""}${p.stock != null ? `, stock ${n(p.stock, "en")} ${p.unit}` : ""}`;
    }).join("\n")}`,
  );
  return `${head}\n# Catalog digest\n\n${body.join("\n\n")}\n`;
}

export async function productMd(slug: string, lang: Locale, o: { city?: string | null; qty?: number | null } = {}) {
  const r = await productOffer(slug, { lang, city: o.city ?? null, qty: o.qty ?? null });
  if (!r) return null;
  const p = r.product;
  const x = r.offer;
  const base = siteBase();
  const attrs = Array.isArray(p.attributes) ? (p.attributes as { key: string; value: string }[]) : [];
  let md = `# ${t(p.name, lang)}\n\n${p.company.demo ? EXAMPLE : ""}`;
  md += `${t(p.description, lang) || ""}\n\n`;
  md += line("Supplier", `[${p.company.name}](${base}/md/${lang}/companies/${urlKey(p.company)}) — ${countryName(p.company.country, lang)}${p.company.city ? `, ${p.company.city}` : ""}${p.company.verified ? " (verified)" : ""}${p.company.rating ? `, rating ${Number(p.company.rating)}/5` : ""}`);
  md += line("Category", t(p.category.name, lang));
  md += line("Brand", p.brand);
  md += line("Country of origin", countryName(p.originCountry, lang));
  md += line("SKU", p.sku);
  md += line("HS code", p.hsCode);
  md += line("Unit", p.unit);
  md += line("Minimum order", `${n(p.moq, lang)} ${p.unit}`);
  md += line("In stock", p.stock == null ? null : `${n(p.stock, lang)} ${p.unit}`);
  md += line("Production capacity", p.capacityMonth == null ? null : `${n(p.capacityMonth, lang)} ${p.unit}/month`);
  md += line("Lead time", p.leadTimeDays == null ? null : `${p.leadTimeDays} days`);
  md += line("Incoterms", p.incoterms.join(", "));
  md += line("Certificates", p.certificates.join(", "));
  md += `\n## Wholesale prices\n\n| From quantity | Price per ${p.unit} | Term |\n|---|---|---|\n`;
  md += p.priceTiers.map((tier) => `| ${n(tier.minQty, lang)} ${p.unit} | ${money(applyPromo(Number(tier.price), p), p.currency, lang)} | ${tier.incoterm} |`).join("\n");
  if (attrs.length) md += `\n\n## Characteristics\n\n${attrs.map((a) => `- **${a.key}:** ${a.value}`).join("\n")}`;
  if (x?.landed && x.delivery) {
    md += `\n\n## Delivered price to ${x.delivery.to}\n\nFor ${n(x.lot?.quantity, lang)} ${p.unit}: goods ${money(x.landed.goods, x.landed.currency, lang)}, delivery and trade costs ${money(x.landed.extraCosts, x.landed.currency, lang)}, **total ${money(x.landed.total, x.landed.currency, lang)}** (${money(x.landed.perUnit, x.landed.currency, lang)} per ${p.unit}), about ${x.landed.days} days; ${x.delivery.mode}, ${n(x.delivery.distanceKm, lang)} km from ${x.delivery.from}. Import VAT apart: ${money(x.landed.importVat, x.landed.currency, lang)}. Estimate.`;
  } else {
    md += `\n\n## Delivered price\n\nAdd ?city=<city id>&qty=<quantity> to this URL (city ids: MCP tool list_cities) for the full delivered price with freight and duties.`;
  }
  const c = p.company;
  md += `\n\n## Supplier terms\n\n${line("Payment", acceptedPayments(c.paymentMethods).join(", "))}${line("Deferred payment", c.deferDays ? `${c.deferDays} days` : null)}${line("Minimum order sum", c.minOrder == null ? null : money(c.minOrder, c.termsCurrency ?? p.currency, lang))}${line("Delivery regions", c.deliveryRegions.join(", "))}${line("Returns", c.returnPolicy)}`;
  md += `\n\nPage: ${base}/${lang}/products/${p.slug}\n`;
  return md;
}

export async function companyMd(id: string, lang: Locale) {
  const c = await db.company.findFirst({ where: { OR: [{ id }, { slug: id }], blocked: false }, include: { products: { where: { published: true }, include: { priceTiers: { orderBy: { minQty: "asc" } } }, take: 200, orderBy: { updatedAt: "desc" } }, _count: { select: { products: { where: { published: true } } } } } });
  if (!c) return null;
  const base = siteBase();
  let md = `# ${c.name}\n\n${c.demo ? EXAMPLE : ""}${t(c.description, lang) || ""}\n\n`;
  md += line("Type", c.type.toLowerCase()) + line("Country", countryName(c.country, lang)) + line("City", c.city) + line("Verified by the platform", c.verified ? "yes" : "no");
  md += line("Rating", c.rating ? `${Number(c.rating)}/5 from completed deals` : null) + line("Completed deals", c.dealsDone) + line("Website", c.website) + line("Products", c._count.products);
  md += line("Payment methods", acceptedPayments(c.paymentMethods).join(", ")) + line("Delivery regions", c.deliveryRegions.join(", ")) + line("Minimum order sum", c.minOrder == null ? null : money(c.minOrder, c.termsCurrency ?? "USD", lang));
  if (c.products.length) {
    md += `\n## Products\n\n${c.products.map((p) => {
      const low = p.priceTiers.length ? Math.min(...p.priceTiers.map((x) => applyPromo(Number(x.price), p))) : null;
      return `- [${t(p.name, lang)}](${base}/md/${lang}/products/${p.slug}): ${low != null ? `from ${money(low, p.currency, lang)}/${p.unit}` : "price on request"}, MOQ ${n(p.moq, lang)} ${p.unit}`;
    }).join("\n")}`;
  }
  return `${md}\n\nPage: ${base}/${lang}/companies/${urlKey(c)}\n`;
}

export async function rfqMd(id: string, lang: Locale) {
  const r = await db.rfq.findFirst({ where: { OR: [{ id }, { slug: id }], status: { not: "DRAFT" } }, include: { buyer: true, category: true, items: { orderBy: { sort: "asc" } }, _count: { select: { bids: true } } } });
  if (!r) return null;
  let md = `# Tender: ${r.title}\n\n${r.buyer.demo ? EXAMPLE : ""}${r.description ?? ""}\n\n`;
  md += line("Status", r.status) + line("Quantity", `${n(r.quantity, lang)} ${r.unit}`) + line("Delivery to", `${r.destination}, ${countryName(r.destCountry, lang)}`);
  md += line("Target price", r.targetPrice == null ? null : `${money(r.targetPrice, r.currency, lang)} per ${r.unit}`) + line("Format", r.format) + line("Incoterms", r.incoterms.join(", "));
  md += line("Closes", r.closesAt.toISOString().slice(0, 10)) + line("Offers so far", r._count.bids) + line("Only verified suppliers", r.verifiedOnly ? "yes" : "no") + line("Category", r.category ? t(r.category.name, lang) : null);
  if (r.items.length) md += `\n## Positions\n\n${r.items.map((i) => `- ${i.name}: ${n(i.quantity, lang)} ${i.unit}${i.description ? ` — ${i.description}` : ""}`).join("\n")}`;
  return `${md}\n\nTo bid, a supplier signs in: ${siteBase()}/${lang}/rfq/${urlKey(r)}\n`;
}

export async function catalogMd(lang: Locale, category?: string | null) {
  const base = siteBase();
  const tree = await goodsTree();
  const cat = category ? tree.bySlug.get(category) : undefined;
  const link = (c: GoodsCategory) => `[${t(c.name, lang)}](${base}/md/${lang}/catalog/${c.slug})`;
  const rows = await db.product.findMany({
    where: { published: true, company: { blocked: false, demo: false }, ...(cat ? { category: inCategory(cat.slug) } : {}) },
    include: { company: true, priceTiers: { orderBy: { minQty: "asc" } } },
    orderBy: { updatedAt: "desc" },
    take: 300,
  });
  let md = `# ${cat ? t(cat.name, lang) : "Catalog"} — ${site.brand}\n\n`;
  if (cat) {
    md += `Path: ${tree.path(cat.slug).map(link).join(" › ")}\n\n`;
    if (cat.hsCodes.length) md += `HS code: ${cat.hsCodes.join(", ")}. Usual unit: ${cat.unit}.\n\n`;
    const from = tree.madeFrom(cat);
    const used = tree.usedFor(cat);
    if (from.length) md += `Made from: ${from.map(link).join(", ")}\n\n`;
    if (used.length) md += `Used to make: ${used.map(link).join(", ")}\n\n`;
    for (const c of categoryChildren(tree, cat.slug)) {
      const kids = categoryChildren(tree, c.slug);
      md += `- ${link(c)}${kids.length ? `: ${kids.map(link).join(", ")}` : ""}\n`;
    }
    md += "\n";
  } else {
    md += `${tree.sections.map((c) => `- ${link(c)}: ${categoryChildren(tree, c.slug).map(link).join(", ")}`).join("\n")}\n\n`;
  }
  md += `| Product | Price from | MOQ | Origin | Supplier |\n|---|---|---|---|---|\n`;
  md += rows.map((p) => {
    const low = p.priceTiers.length ? Math.min(...p.priceTiers.map((x) => applyPromo(Number(x.price), p))) : null;
    return `| [${t(p.name, lang).replace(/\|/g, "/")}](${base}/md/${lang}/products/${p.slug}) | ${low != null ? `${money(low, p.currency, lang)}/${p.unit}` : "—"} | ${n(p.moq, lang)} ${p.unit} | ${countryName(p.originCountry, lang)} | ${p.company.name.replace(/\|/g, "/")}${p.company.verified ? " ✓" : ""} |`;
  }).join("\n");
  return `${md}\n\nFor the delivered price to a city use the MCP server ${base}/api/mcp (tool find_best_offers).\n`;
}

/** An article in Markdown: title, summary, body (pictures with absolute URLs), FAQ and its HTML address. */
export async function blogMd(slug: string, lang: Locale) {
  const p = await db.post.findFirst({ where: { slug, published: true, OR: [{ publishedAt: null }, { publishedAt: { lte: new Date() } }] } });
  if (!p || (p.langs.length && !p.langs.includes(lang))) return null;
  const base = siteBase();
  // Pictures are files (/blog/{slug}/….svg); other links are portal pages written without a language.
  const body = t(p.body, lang).replace(/\]\((\/[^)\s]*)\)/g, (_, u: string) => `](${base}${/\.svg$/.test(u) ? u : `/${lang}${u}`})`);
  const faq = ((p.faq as Record<string, { q: string; a: string }[]> | null)?.[lang] ?? []);
  return `# ${t(p.title, lang)}

> ${t(p.excerpt, lang)}

URL: ${base}/${lang}/blog/${p.slug}
Published: ${(p.publishedAt ?? p.createdAt).toISOString().slice(0, 10)} · Updated: ${p.updatedAt.toISOString().slice(0, 10)} · Publisher: ${site.brand}

${body}
${faq.length ? `\n## FAQ\n\n${faq.map((f) => `### ${f.q}\n\n${f.a}`).join("\n\n")}\n` : ""}`;
}

/** Live SEO articles for llms.txt: English titles with links to their Markdown copies. */
export async function blogIndexMd() {
  const base = siteBase();
  const posts = await db.post.findMany({ where: { published: true, topic: { not: null }, publishedAt: { lte: new Date() } }, orderBy: { publishedAt: "desc" }, select: { slug: true, title: true, excerpt: true, langs: true } });
  // English copy where the article is out in English, else its first language.
  return posts.map((p) => {
    const l = (!p.langs.length || p.langs.includes("en") ? "en" : p.langs[0]) as Locale;
    return `- [${t(p.title, l)}](${base}/md/${l}/blog/${p.slug}): ${t(p.excerpt, l)}`;
  }).join("\n");
}
