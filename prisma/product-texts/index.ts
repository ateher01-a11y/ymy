import type { PrismaClient } from "@prisma/client";
import { TEMPLATES } from "../demo-catalog";
import { AGRO_RU } from "./agro.ru";
import { AUTO_RU } from "./auto.ru";
import { CHEMICALS_RU } from "./chemicals.ru";
import { CONSTRUCTION_RU } from "./construction.ru";
import { ENERGY_RU } from "./energy.ru";
import { MACHINERY_RU } from "./machinery.ru";
import { METALS_RU } from "./metals.ru";
import { TEXTILES_RU } from "./textiles.ru";
import type { TypeTexts } from "./types";

/**
 * Product descriptions written to the product-text brief: the position itself, the product type, the supplier's
 * terms (from its own data) and questions and answers. Russian first; other languages keep their current text.
 * All eight categories of the demo catalog. Runs on every deploy and touches only demo and seed companies, so a real
 * supplier's own description is never overwritten; re-running with unchanged texts changes nothing.
 * Also, for every demo product: the characteristic label in Russian, corrected grade names, the GOST equivalent.
 */
export const TEXTS: Record<string, TypeTexts> = { ...CONSTRUCTION_RU, ...METALS_RU, ...CHEMICALS_RU, ...MACHINERY_RU, ...ENERGY_RU, ...AGRO_RU, ...TEXTILES_RU, ...AUTO_RU };

/** Characteristic that carries the Russian standard equivalent of an international grade. */
export const GOST_KEY = "Аналог по ГОСТ";

const UNIT_RU: Record<string, string> = { t: "т", kg: "кг", m3: "м³", m2: "м²", m: "м", pcs: "шт.", set: "компл.", l: "л", container: "конт." };
const PACKED_EN = " (export packing)";
const PACKED_RU = " (экспортная упаковка)";

type Attr = { key: string; value: string };
type Row = {
  id: string; name: unknown; description: unknown; attributes: unknown; moq: unknown; unit: string; incoterms: string[];
  leadTimeDays: number | null; capacityMonth: unknown; capacityMaxMonth: unknown; certificates: string[];
  company: { name: string; city: string | null; country: string };
};

const num = (v: unknown) => new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 3 }).format(Number(v));
const country = (code: string) => {
  try {
    return new Intl.DisplayNames(["ru"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

/** "## Условия поставщика": only facts the product and company records hold. */
function supplierBlock(p: Row) {
  const unit = UNIT_RU[p.unit] ?? p.unit;
  const where = [p.company.city, country(p.company.country)].filter(Boolean).join(", ");
  const s = [`${p.company.name} (${where}) отгружает эту позицию партиями от ${num(p.moq)} ${unit}.`];
  if (p.incoterms.length) s.push(`Базис поставки: ${p.incoterms.join(", ")}.`);
  if (p.leadTimeDays) s.push(`Подготовка партии к отгрузке — около ${p.leadTimeDays} дн.`);
  if (p.capacityMonth != null) {
    const grow = p.capacityMaxMonth != null && Number(p.capacityMaxMonth) > Number(p.capacityMonth) ? `, с возможностью роста до ${num(p.capacityMaxMonth)} ${unit}` : "";
    s.push(`Производственная мощность — ${num(p.capacityMonth)} ${unit} в месяц${grow}.`);
  }
  if (p.certificates.length) s.push(`Документы и сертификаты: ${p.certificates.join(", ")}.`);
  return `## Условия поставщика\n\n${s.join(" ")}`;
}

function faqBlock(faq: [string, string][]) {
  return `## Вопросы и ответы\n\n${faq.map(([q, a]) => `### ${q}\n\n${a}`).join("\n\n")}`;
}

export async function applyProductTexts(db: PrismaClient) {
  const keys = Object.keys(TEMPLATES).sort((a, b) => TEMPLATES[b].en.length - TEMPLATES[a].en.length);
  const rows = (await db.product.findMany({
    where: { company: { OR: [{ regScheme: "DEMO" }, { name: { endsWith: "(demo)" } }] } },
    select: {
      id: true, name: true, description: true, attributes: true, moq: true, unit: true, incoterms: true, leadTimeDays: true,
      capacityMonth: true, capacityMaxMonth: true, certificates: true, company: { select: { name: true, city: true, country: true } },
    },
  })) as Row[];
  let n = 0;
  for (const p of rows) {
    const name = (p.name ?? {}) as Record<string, string>;
    const en = name.en ?? "";
    const key = keys.find((k) => en.startsWith(`${TEMPLATES[k].en} `));
    if (!key) continue;
    const tpl = TEMPLATES[key];
    const old = (p.description ?? {}) as Record<string, string>;
    // Every demo product: the characteristic label in Russian (the catalog picked English or Russian at random).
    let attrs = (Array.isArray(p.attributes) ? (p.attributes as Attr[]) : []).map((a) => (a.key === tpl.attr[0] ? { ...a, key: tpl.attr[1] } : a));
    let description: Record<string, string> = old;
    let newName = name;

    const packed = en.endsWith(PACKED_EN);
    const variantEn = en.slice(tpl.en.length + 1, packed ? -PACKED_EN.length : undefined);
    const vt = TEXTS[key]?.variants[variantEn];
    if (vt) {
      const ru = [
        vt.text,
        packed ? "Эта позиция — в экспортной упаковке: партия дополнительно защищена для морской перевозки и перевалки в портах." : null,
        TEXTS[key].about,
        supplierBlock(p),
        faqBlock(TEXTS[key].faq),
      ].filter(Boolean).join("\n\n");
      description = { ...old, ru, ...(old.en ? { en: old.en.replace(/\s*Demo listing \(test data\)\.?/, "") } : {}) };
      if (vt.rename) newName = { ...name, ru: `${tpl.ru} ${vt.rename}${packed ? PACKED_RU : ""}` };
      const variantRu = vt.rename ?? tpl.variants.find(([v]) => v === variantEn)?.[1];
      // The variant's own characteristic (grade, size...) follows a corrected name.
      if (variantRu) attrs = attrs.map((a) => (a.key === tpl.attr[1] ? { ...a, value: variantRu } : a));
      attrs = attrs.filter((a) => a.key !== GOST_KEY);
      for (const [k, value] of TEXTS[key].attrs ?? []) if (!attrs.some((a) => a.key === k)) attrs.push({ key: k, value });
      if (vt.gost) attrs.push({ key: GOST_KEY, value: vt.gost });
    }

    const changed =
      JSON.stringify(description) !== JSON.stringify(old) || JSON.stringify(newName) !== JSON.stringify(name) || JSON.stringify(attrs) !== JSON.stringify(p.attributes);
    if (!changed) continue;
    await db.product.update({ where: { id: p.id }, data: { description, name: newName, attributes: attrs } });
    n++;
  }
  return n;
}
