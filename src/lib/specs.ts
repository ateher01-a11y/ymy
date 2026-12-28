/**
 * Characteristics of a product as separate rows ("Format", "Thickness", "Grade", "Standard"…), the same on the page and in
 * schema.org additionalProperty. Sellers and price lists often put several into one ("Size / grade: 2500×1250 12 mm BB/CP");
 * a value that can't be split with certainty stays as the seller wrote it.
 */
import { attrLabel } from "@/lib/attr-labels";

export type Spec = { key: string; value: string };
type Label = "format" | "size" | "thickness" | "diameter" | "grade" | "coating" | "finish" | "standard" | "species";

const LABELS: Record<Label, Record<string, string>> = {
  format: { en: "Sheet size", ru: "Формат", zh: "板材规格", de: "Format", es: "Formato", it: "Formato", fr: "Format", tr: "Levha ölçüsü", ar: "مقاس اللوح", pt: "Formato" },
  size: { en: "Size", ru: "Размер", zh: "尺寸", de: "Abmessungen", es: "Medidas", it: "Dimensioni", fr: "Dimensions", tr: "Ölçü", ar: "المقاس", pt: "Dimensões" },
  thickness: { en: "Thickness", ru: "Толщина", zh: "厚度", de: "Dicke", es: "Espesor", it: "Spessore", fr: "Épaisseur", tr: "Kalınlık", ar: "السماكة", pt: "Espessura" },
  diameter: { en: "Diameter", ru: "Диаметр", zh: "直径", de: "Durchmesser", es: "Diámetro", it: "Diametro", fr: "Diamètre", tr: "Çap", ar: "القطر", pt: "Diâmetro" },
  grade: { en: "Grade", ru: "Марка", zh: "等级", de: "Güte", es: "Grado", it: "Grado", fr: "Nuance", tr: "Kalite", ar: "الدرجة", pt: "Grau" },
  coating: { en: "Coating", ru: "Покрытие", zh: "镀层", de: "Beschichtung", es: "Recubrimiento", it: "Rivestimento", fr: "Revêtement", tr: "Kaplama", ar: "الطلاء", pt: "Revestimento" },
  finish: { en: "Finish", ru: "Поверхность", zh: "表面处理", de: "Oberfläche", es: "Acabado", it: "Finitura", fr: "Finition", tr: "Yüzey", ar: "التشطيب", pt: "Acabamento" },
  standard: { en: "Standard", ru: "Стандарт", zh: "标准", de: "Norm", es: "Norma", it: "Norma", fr: "Norme", tr: "Standart", ar: "المعيار", pt: "Norma" },
  species: { en: "Wood species", ru: "Порода", zh: "树种", de: "Holzart", es: "Especie de madera", it: "Specie legnosa", fr: "Essence", tr: "Ağaç türü", ar: "نوع الخشب", pt: "Espécie de madeira" },
};
const label = (k: Label, lang: string) => LABELS[k][lang] ?? LABELS[k].en;

const MM = "(?:mm|мм)";
const NUM = "\\d+(?:[.,]\\d+)?";
const SHEET = new RegExp(`^(${NUM}\\s*[×xх*]\\s*${NUM})\\s+(${NUM})\\s*(${MM})\\s+(\\S.*)$`, "i");
const PIPE = new RegExp(`^(${NUM}(?:\\s*[×xх*]\\s*${NUM})+)\\s*(${MM})\\s+(\\S.*)$`, "i");
const TAIL_MM = new RegExp(`^(\\S.*?)\\s+(${NUM}\\s*${MM})$`, "i");
/** Veneer grades of plywood, face/back: BB/CP, B/BB, II/III. */
const VENEER = /^(?:[A-ES]{1,2}|I{1,3}|IV)\/(?:[A-ES]{1,2}|CP|I{1,3}|IV)$/;

/** Wood species in English for the languages other than Russian (sellers and the demo texts write them in Russian). */
const SPECIES_EN: Record<string, string> = { Берёза: "Birch", Береза: "Birch", Сосна: "Pine", Ель: "Spruce", Лиственница: "Larch", Дуб: "Oak", Бук: "Beech", Тополь: "Poplar" };

/** Splits a combined characteristic; null when its parts are not certain. */
function split(key: string, value: string, lang: string): Spec[] | null {
  const row = (k: Label, v: string): Spec => ({ key: label(k, lang), value: v.replace(/(\d\s*)(?:mm|мм)$/i, lang === "ru" ? "$1мм" : "$1mm") });
  const sort = (v: string): Spec => (VENEER.test(v) && lang === "ru" ? { key: "Сорт", value: v } : row("grade", v));
  switch (key) {
    case "Size / grade": {
      const sheet = SHEET.exec(value);
      if (sheet) return [row("format", `${sheet[1]} ${sheet[3]}`), row("thickness", `${sheet[2]} ${sheet[3]}`), sort(sheet[4])];
      const pipe = PIPE.exec(value);
      return pipe ? [row("size", `${pipe[1]} ${pipe[2]}`), row("grade", pipe[3])] : null;
    }
    case "Grade / thickness":
    case "Grade / diameter": {
      const m = TAIL_MM.exec(value);
      return m ? [row("grade", m[1]), row(key === "Grade / thickness" ? "thickness" : "diameter", m[2])] : null;
    }
    case "Grade / coating": {
      const m = /^(\S+)\s+((?:Z|ZF|ZA|AZ)\d{2,3})$/.exec(value);
      return m ? [row("grade", m[1]), row("coating", m[2])] : null;
    }
    case "Grade / finish": {
      const m = /^(\S.*?)\s+(2B|2D|BA|HL|No\.\s?\d)$/.exec(value);
      return m ? [row("grade", m[1]), row("finish", m[2])] : null;
    }
  }
  return null;
}

const isHsKey = (key: string) => /^(?:HS|HTS)\b|ТН\s?ВЭД/i.test(key);
/** Product standards among certificates: "EN 636", "ГОСТ 34028", "API 5L". Management systems (ISO 9001…) are certificates. */
const isStandard = (c: string) => /^(?:EN|ГОСТ|GOST|ASTM|DIN|BS|API|IEC|GB|JIS|ТУ|ISO)[\s-]?(?:[A-Z]{0,2}\s?)?\d/i.test(c) && !/^ISO[\s-]?(?:9001|14001|22000|27001|45001|50001)\b/i.test(c);

export function productSpecs(p: { attributes: unknown; hsCode: string | null; certificates: string[] }, lang: string, hsLabel: string): { specs: Spec[]; certificates: string[] } {
  const attrs = (Array.isArray(p.attributes) ? (p.attributes as Spec[]) : []).filter((a) => a?.key && a.value && !(p.hsCode && isHsKey(a.key)));
  const specs = attrs.flatMap((a) => {
    if (a.key === "Порода" || a.key === "Wood species") return [{ key: label("species", lang), value: lang === "ru" ? a.value : (SPECIES_EN[a.value] ?? a.value) }];
    return split(attrLabel(a.key, "en"), String(a.value).trim(), lang) ?? [{ key: attrLabel(a.key, lang), value: a.value }];
  });
  const standards = p.certificates.filter(isStandard);
  const key = label("standard", lang);
  if (standards.length && !specs.some((s) => s.key === key)) specs.push({ key, value: standards.join(", ") });
  if (p.hsCode) specs.push({ key: hsLabel, value: p.hsCode });
  return { specs, certificates: p.certificates.filter((c) => !isStandard(c)) };
}
