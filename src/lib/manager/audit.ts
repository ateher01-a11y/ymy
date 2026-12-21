import "server-only";
/**
 * Card check the AI manager works from: what is missing or weak on the company card and on each product card,
 * with a 0..100 score. Rules follow the product-text brief (ТЗ: 1500–2500 characters, blocks about the type,
 * the item, the supplier and FAQ) and the technical SEO of PR #54 (readable URL, title and meta are built from
 * these fields, so the bot fills the fields, not the meta).
 */
import { dbAll as db } from "@/lib/db";
import { t, type Locale } from "@/lib/i18n";

export type Issue = { id: string; weight: number; text: string; productId?: string; product?: string; editUrl: string };
export type Audit = { score: number; company: Issue[]; products: Issue[]; productCount: number; weakProducts: number };

const len = (v: unknown, lang: string) => t(v, lang as Locale).trim().length;

/** Card check of a registered company. Texts are in Russian for Russian-speaking companies, otherwise in English. */
export async function auditCompany(companyId: string, lang: string): Promise<Audit> {
  const c = await db.company.findUnique({
    where: { id: companyId },
    include: {
      products: { take: 200, orderBy: { updatedAt: "desc" }, include: { priceTiers: { select: { id: true } } } },
      verifications: { select: { status: true }, take: 3 },
    },
  });
  if (!c) return { score: 0, company: [], products: [], productCount: 0, weakProducts: 0 };
  const L = `/${lang}`;
  // Issues read in Russian on Russian pages, in English elsewhere (the bot retells them in the company's language).
  const tr = (en: string, ru: string) => (lang === "ru" ? ru : en);
  const company: Issue[] = [];
  const add = (id: string, weight: number, text: string, editUrl = `${L}/account`) => company.push({ id, weight, text, editUrl });
  const about = len(c.description, lang);
  if (about < 300) add("about", 15, tr(`Company description is ${about ? `short (${about} chars)` : "empty"}: 600–1500 chars about what the company makes, capacity, plants, markets, certificates. In ${lang}, and in English for foreign buyers.`, `Описание компании ${about ? `короткое (${about} знаков)` : "пустое"}: нужно 600–1500 знаков о том, что компания производит, мощности, заводы, рынки, сертификаты.`));
  if (lang !== "en" && len((c.description as Record<string, string> | null)?.en, "en") < 200) add("aboutEn", 5, tr("No English company description: foreign buyers and search engines outside the home country don't see the company.", "Нет описания компании на английском: иностранные покупатели и зарубежные поисковики её не видят."));
  if (!c.logoUrl) add("logo", 5, tr("No logo.", "Нет логотипа."));
  if (!c.city) add("city", 4, tr("City is not set: delivery prices to buyers are counted from it.", "Не указан город: от него считается цена доставки покупателю."));
  if (!c.website) add("site", 3, tr("Website is not set.", "Не указан сайт."));
  const seller = ["MANUFACTURER", "SUPPLIER"].includes(c.type);
  if (seller) {
    if (!c.paymentMethods.length) add("pay", 6, tr("Payment terms are not set (safe deal, bank transfer, LC, deferral).", "Не заданы условия оплаты (безопасная сделка, перевод, аккредитив, отсрочка)."), `${L}/account/terms`);
    if (c.minOrder == null) add("minOrder", 3, tr("Minimum order sum is not set.", "Не указана минимальная сумма заказа."), `${L}/account/terms`);
    if (!c.deliveryRegions.length) add("regions", 4, tr("Countries it ships to are not set.", "Не указаны страны, куда вы отгружаете."), `${L}/account/terms`);
  }
  if (!c.verified && !c.verifications.some((v) => v.status === "PENDING")) add("verify", 10, tr("Company is not verified: buyers trust verified suppliers more and they rank higher. Upload registration documents.", "Компания не проверена: проверенным поставщикам больше доверяют, и они выше в выдаче. Загрузите регистрационные документы."), `${L}/account/verification`);
  if (seller && c.products.length === 0) add("noProducts", 25, tr("No products yet. Add them one by one or upload a price list (CSV/Excel or YML feed).", "Пока нет товаров. Добавьте по одному или загрузите прайс (CSV/Excel или YML-фид)."), `${L}/account/products`);

  const products: Issue[] = [];
  let weak = 0;
  for (const p of c.products) {
    const name = t(p.name, lang as Locale) || p.slug;
    const url = `${L}/account/products/${p.id}/edit`;
    const pi: Issue[] = [];
    const push = (id: string, weight: number, text: string) => pi.push({ id: `${id}:${p.id}`, weight, text, productId: p.id, product: name, editUrl: url });
    const d = len(p.description, lang);
    if (d < 1500) push("text", 8, tr(`Description ${d ? `${d} chars` : "empty"}; needs 1500–2500 chars per the brief: what it is and where it is used, this exact item (grade, standard, sizes), supplier terms (MOQ, lead time, shipping), 3–5 FAQ.`, `Описание ${d ? `${d} знаков` : "пустое"}; по ТЗ нужно 1500–2500 знаков: что это и где применяется, конкретная позиция (марка, ГОСТ, размеры), условия поставщика (минимальная партия, срок, отгрузка), 3–5 вопросов и ответов.`));
    const attrs = Array.isArray(p.attributes) ? p.attributes.length : 0;
    if (attrs < 5) push("attrs", 5, tr(`Only ${attrs} characteristics; add at least 5–8 (grade, standard/GOST, size, packing, origin…).`, `Всего ${attrs} характеристик; нужно 5–8 (марка, ГОСТ, размер, упаковка, происхождение…).`));
    if (!p.images.length) push("photo", 5, tr("No photos.", "Нет фото."));
    if (p.priceTiers.length === 0) push("price", 8, tr("No price.", "Нет цены."));
    else if (p.priceTiers.length === 1) push("tiers", 2, tr("One price only; volume tiers (from 1 t / 20 t / 100 t) convert better in wholesale.", "Одна цена; в опте лучше работают цены от объёма (от 1 т / 20 т / 100 т)."));
    if (p.leadTimeDays == null) push("lead", 3, tr("Lead time is not set.", "Не указан срок поставки."));
    if (!p.hsCode) push("hs", 3, tr("HS code (ТН ВЭД) is not set: duties and analogues can't be calculated.", "Не указан код ТН ВЭД: не считаются пошлины и аналоги."));
    if (p.stock == null && p.capacityMonth == null) push("stock", 2, tr("Neither stock nor monthly capacity is set.", "Не указаны ни остаток, ни мощность в месяц."));
    if (!p.certificates.length) push("certs", 1, tr("No certificates listed.", "Не указаны сертификаты."));
    if (pi.reduce((s, x) => s + x.weight, 0) >= 10) weak++;
    products.push(...pi);
  }
  const companyLoss = company.reduce((s, x) => s + x.weight, 0);
  const productLoss = c.products.length ? products.reduce((s, x) => s + x.weight, 0) / c.products.length : 0;
  // Company card counts for 60 points, the average product card for 40.
  const score = Math.max(0, Math.round(100 - Math.min(60, companyLoss) - Math.min(40, productLoss)));
  products.sort((a, b) => b.weight - a.weight);
  return { score, company, products: products.slice(0, 40), productCount: c.products.length, weakProducts: weak };
}
