import "server-only";
import { productSlug } from "@/lib/slug";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { countryCodes } from "@/lib/countries";
import { locales } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { safeOutboundUrl } from "@/lib/webhooks";
import { site } from "@/config/site";

/** One line of a stock/price update, whatever it came from (API, CSV, YML). */
export const stockRow = z.object({
  sku: z.string().trim().min(1).max(100),
  stock: z.coerce.number().min(0).optional(),
  price: z.coerce.number().positive().optional(),
  currency: z.string().refine((c) => (site.currencies as readonly string[]).includes(c)).optional(),
  // Only needed to create a product that does not exist yet:
  name: z.string().trim().min(2).max(200).optional(),
  category: z.string().trim().optional(), // category slug or its name in any language
  origin: z.string().trim().optional(), // ISO code or the country's name in any language
  unit: z.string().trim().max(20).optional(),
  moq: z.coerce.number().positive().optional(),
  description: z.string().trim().max(8000).optional(),
  brand: z.string().trim().max(100).optional(),
  // Photo links: one, or several separated by spaces, commas or "|".
  image: z.string().trim().max(5000).optional(),
});
export type StockRow = z.input<typeof stockRow>;

const MAX_ROWS = 5000;

/** Defaults the seller picks for a whole file: used where a new row has no category or origin of its own. */
export type ImportDefaults = { categoryId?: string; origin?: string; unit?: string; locale?: string };

const norm = (v: string) => v.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ");

let countryIndex: Map<string, string> | null = null;
/** "RU", "Россия", "Russia", "Russie"… → "RU". */
export function resolveCountry(v: string | undefined) {
  if (!v) return undefined;
  const up = v.trim().toUpperCase();
  if (countryCodes.includes(up)) return up;
  if (!countryIndex) {
    countryIndex = new Map();
    for (const code of countryCodes) for (const l of locales) countryIndex.set(norm(countryName(code, l)), code);
  }
  return countryIndex.get(norm(v));
}

/** http(s) links only, at most 10. */
export function parseImages(v: string | undefined) {
  return (v ?? "")
    .split(/[\s,|]+/)
    .map((x) => x.trim())
    .filter((x) => /^https?:\/\/[^\s]+$/i.test(x) && x.length <= 500)
    .slice(0, 10);
}

/**
 * Updates stock and the base price of the seller's products by SKU and creates missing ones when
 * the row carries name, category and origin. Every run is logged with per-row errors.
 */
export async function applyStock(companyId: string, rows: unknown[], source: string, defaults: ImportDefaults = {}) {
  const errors: { row: number; sku?: string; error: string }[] = [];
  let updated = 0;
  let created = 0;
  // A category is found by its slug or by its name in any language ("metals", "Металлы и прокат").
  const cats = new Map<string, string>();
  // Sections go last: when a section and its goods share a name, the section wins.
  for (const c of (await db.category.findMany()).sort((a, b) => Number(!a.parentId) - Number(!b.parentId))) {
    cats.set(norm(c.slug), c.id);
    for (const n of Object.values((c.name as Record<string, string> | null) ?? {})) if (typeof n === "string") cats.set(norm(n.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, "")), c.id);
  }
  const lang = defaults.locale && (locales as readonly string[]).includes(defaults.locale) ? defaults.locale : "en";
  for (const [i, raw] of rows.slice(0, MAX_ROWS).entries()) {
    const p = stockRow.safeParse(raw);
    if (!p.success) {
      errors.push({ row: i + 1, sku: (raw as { sku?: string })?.sku, error: p.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") });
      continue;
    }
    const r = p.data;
    const existing = await db.product.findUnique({ where: { companyId_sku: { companyId, sku: r.sku } }, include: { priceTiers: { orderBy: { minQty: "asc" } } } });
    if (existing) {
      // Strict: a feed never re-labels prices in another currency or quantities in another unit.
      if (r.currency && r.currency !== existing.currency) {
        errors.push({ row: i + 1, sku: r.sku, error: `currency mismatch: the product is priced in ${existing.currency}, the feed sends ${r.currency}; send prices in ${existing.currency} or change the product's currency in the account` });
        continue;
      }
      if (r.unit && normUnit(r.unit) !== normUnit(existing.unit)) {
        errors.push({ row: i + 1, sku: r.sku, error: `unit mismatch: the product is sold in ${existing.unit}, the feed sends ${r.unit}; send stock in ${existing.unit}` });
        continue;
      }
      const images = parseImages(r.image);
      await db.$transaction(async (tx) => {
        await tx.product.update({
          where: { id: existing.id },
          data: {
            ...(r.stock !== undefined ? { stock: new Prisma.Decimal(r.stock), stockUpdatedAt: new Date() } : {}),
            ...(images.length ? { images } : {}),
          },
        });
        // The price in a feed is the base (smallest-quantity) tier.
        if (r.price !== undefined) {
          const base = existing.priceTiers[0];
          if (base) await tx.priceTier.update({ where: { id: base.id }, data: { price: new Prisma.Decimal(r.price) } });
          else await tx.priceTier.create({ data: { productId: existing.id, minQty: existing.moq, price: new Prisma.Decimal(r.price), incoterm: existing.incoterms[0] ?? "EXW" } });
        }
      });
      updated++;
      continue;
    }
    // The file's own category or country wins; one the portal does not know falls back to the defaults picked for the file.
    const categoryId = (r.category ? cats.get(norm(r.category.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, ""))) : undefined) ?? defaults.categoryId;
    const origin = resolveCountry(r.origin) ?? defaults.origin;
    if (!r.name || !categoryId || !origin || r.price === undefined) {
      const missing = [!r.name && "name", !categoryId && (r.category ? `category "${r.category}" not found` : "category"), !origin && (r.origin ? `country "${r.origin}" not found` : "origin"), r.price === undefined && "price"].filter(Boolean);
      errors.push({ row: i + 1, sku: r.sku, error: `new sku: to create a product send name, category, origin and price (missing: ${missing.join(", ")})` });
      continue;
    }
    const moq = r.moq ?? 1;
    await db.product.create({
      data: {
        companyId,
        sku: r.sku,
        categoryId,
        slug: productSlug(lang === "en" ? { en: r.name } : { [lang]: r.name, en: r.name }),
        // The name is the seller's language; English keeps it too until a translation is added.
        name: lang === "en" ? { en: r.name } : { [lang]: r.name, en: r.name },
        ...(r.description ? { description: { [lang]: r.description } } : {}),
        brand: r.brand ?? null,
        images: parseImages(r.image),
        originCountry: origin,
        unit: r.unit ? normUnit(r.unit) : (defaults.unit ?? "pcs"),
        currency: r.currency ?? site.defaultCurrency,
        moq: new Prisma.Decimal(moq),
        incoterms: ["EXW"],
        stock: r.stock !== undefined ? new Prisma.Decimal(r.stock) : null,
        stockUpdatedAt: r.stock !== undefined ? new Date() : null,
        published: true,
        priceTiers: { create: [{ minQty: new Prisma.Decimal(moq), price: new Prisma.Decimal(r.price), incoterm: "EXW" }] },
      },
    });
    created++;
  }
  if (rows.length > MAX_ROWS) errors.push({ row: MAX_ROWS + 1, error: `only the first ${MAX_ROWS} rows are processed per run` });
  return db.importRun.create({ data: { companyId, source, total: Math.min(rows.length, MAX_ROWS), updated, created, errors } });
}

/** CSV with a header row; comma or semicolon separated; quotes supported. Columns as in StockRow. */
export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const split = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q && ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = !q;
      else if (ch === sep && !q) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out.map((v) => v.trim());
  };
  const head = split(lines[0]).map((h) => {
    const k = h.toLowerCase().replace(/[*:.]+$/g, "").trim();
    return HEADER_ALIASES[k] ?? k;
  });
  return lines.slice(1).map((l) => {
    const cells = split(l);
    const row: Record<string, string> = {};
    head.forEach((h, i) => {
      let v = cells[i];
      if (v === undefined || v === "") return;
      // Numbers like "1 234,50" from spreadsheets
      if (/^-?[\d\s\u00a0]+([.,]\d+)?$/.test(v)) v = v.replace(/[\s\u00a0]/g, "").replace(",", ".");
      row[h] = v;
    });
    return row;
  });
}

/** Column names a seller's own price list may use (Russian 1C/Excel exports, plural English). */
const HEADER_ALIASES: Record<string, string> = {
  "артикул": "sku", "код": "sku", "vendorcode": "sku", "article": "sku",
  "остаток": "stock", "остатки": "stock", "количество": "stock", "наличие": "stock", "qty": "stock", "quantity": "stock",
  "цена": "price", "валюта": "currency",
  "название": "name", "наименование": "name", "товар": "name", "title": "name",
  "категория": "category", "страна": "origin", "страна происхождения": "origin", "country": "origin",
  "единица": "unit", "ед. изм": "unit", "ед.изм": "unit", "ед": "unit",
  "мин. партия": "moq", "минимальная партия": "moq", "мин партия": "moq",
  "описание": "description", "бренд": "brand", "производитель": "brand", "vendor": "brand",
  "фото": "image", "изображение": "image", "картинка": "image", "images": "image", "picture": "image", "photo": "image",
};

const decode = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();

/** YML (Yandex Market Language) / similar XML feeds: <offer id="SKU"> with price, currencyId, count|quantity|stock, name. */
export function parseYml(xml: string): Record<string, string>[] {
  const rows: Record<string, string>[] = [];
  // <categories><category id="1">Металлопрокат</category>: the offer's categoryId turns into its name.
  const catNames = new Map([...xml.matchAll(/<category\b[^>]*\bid="([^"]+)"[^>]*>([\s\S]*?)<\/category>/g)].map((c) => [c[1], decode(c[2])]));
  for (const m of xml.matchAll(/<offer\b([^>]*)>([\s\S]*?)<\/offer>/g)) {
    const id = m[1].match(/\bid="([^"]+)"/)?.[1];
    const tag = (t: string) => {
      const v = m[2].match(new RegExp(`<${t}>([\\s\\S]*?)</${t}>`))?.[1];
      return v === undefined ? undefined : decode(v);
    };
    const row: Record<string, string> = { sku: tag("vendorCode") ?? id ?? "" };
    const price = tag("price");
    const cur = tag("currencyId");
    const stock = tag("count") ?? tag("quantity") ?? tag("stock") ?? tag("outlets")?.match(/instock="(\d+)"/)?.[1];
    const name = tag("name");
    const pictures = [...m[2].matchAll(/<picture>([\s\S]*?)<\/picture>/g)].map((x) => decode(x[1]));
    const description = tag("description")?.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    const origin = tag("country_of_origin");
    const vendor = tag("vendor");
    const catId = tag("categoryId");
    if (pictures.length) row.image = pictures.join(" ");
    if (description) row.description = description.slice(0, 8000);
    if (origin) row.origin = origin;
    if (vendor) row.brand = vendor;
    if (catId && catNames.has(catId)) row.category = catNames.get(catId)!;
    if (price) row.price = price;
    if (cur) row.currency = cur === "RUR" ? "RUB" : cur;
    if (stock) row.stock = stock;
    if (name) row.name = name;
    rows.push(row);
  }
  return rows;
}

/** Downloads a feed from a public URL (no internal addresses), up to 10 MB. */
export async function fetchFeed(url: string) {
  if (!(await safeOutboundUrl(url))) throw new Error("url not allowed");
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`feed answered ${res.status}`);
  const text = await res.text();
  if (text.length > 10_000_000) throw new Error("feed larger than 10 MB");
  return text;
}

/** Picks the parser by declared format or by sniffing the content. */
export function parseFeed(text: string, format?: string) {
  const fmt = format ?? (/<yml_catalog|<offers?[\s>]/i.test(text) ? "yml" : "csv");
  return fmt === "yml" || fmt === "xml" ? parseYml(text) : parseCsv(text);
}

/** Unit spelling in feeds: Russian and English abbreviations of the same unit compare equal. */
const UNIT_ALIASES: Record<string, string> = { "т": "t", "тн": "t", "tonne": "t", "ton": "t", "кг": "kg", "шт": "pcs", "pc": "pcs", "piece": "pcs", "м3": "m3", "м³": "m3", "m³": "m3", "м2": "m2", "м²": "m2", "м": "m", "компл": "set", "tons": "t", "tonnes": "t", "pieces": "pcs", "л": "l", "литр": "l", "liter": "l", "litre": "l", "паллет": "pallet", "палл": "pallet", "teu": "TEU" };
function normUnit(u: string) {
  const k = u.trim().toLowerCase().replace(/\.$/, "");
  return UNIT_ALIASES[k] ?? k;
}
