import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";

/**
 * Country export statistics by commodity, USD millions, latest available year per country. Two sources, kept in the
 * TradeStat tables: the UN Comtrade API by HS heading (lib/comtrade, refreshed monthly when COMTRADE_API_KEY is set)
 * and the statbase.ru snapshot by SITC rev. 4 group (seeded once). A product's HS code uses Comtrade data for its
 * heading when present, else the nearest SITC group from the snapshot.
 */

/** HS heading (4 digits) → SITC group name as statbase.ru labels it. */
export const HS_TO_SITC: Record<string, string> = {
  "7208": "Плоский прокат из железа без покрытия", "7209": "Плоский прокат из железа без покрытия", "7210": "Плоский прокат из железа с покрытием",
  "7219": "Плоский прокат из легированной стали", "7213": "Железные формы и профили", "7214": "Железные формы и профили", "7216": "Железные формы и профили",
  "7304": "Трубы, трубки и др. из железа", "7601": "Алюминий", "7403": "Медь",
  "3901": "Полимеры этилена", "3902": "Прочие пластмассы", "3904": "Полимеры винилхлорида или других галогенированных олефинов", "3907": "Другие полиэфиры и эпоксидные смолы",
  "3102": "Удобрения", "3104": "Удобрения", "3105": "Удобрения", "2905": "Спирты и фенолы", "2815": "Неорганические химические элементы", "3206": "Пигменты, краски, лаки",
  "8457": "Станки для обработки металла", "8458": "Станки для обработки металла", "8429": "Оборудование для гражданского строительства и его составные",
  "8502": "Электрогенераторные машины и их компоненты", "8413": "Насосы для жидкостей", "8501": "Вращающиеся электрические установки и их компоненты",
  "8414": "Газовые компрессоры и вентиляторы", "8427": "Подъемно-транспортное оборудование", "8422": "Прочие машины и оборудование", "8504": "Электрические станки", "8701": "Тракторы",
  "2523": "Строительные материалы кроме стекла и глины", "6802": "Строительные материалы кроме стекла и глины", "6907": "Огнеупорные строительные материалы", "6904": "Огнеупорные строительные материалы",
  "7005": "Стекло", "6809": "Минеральные изделия, не вкл. в др. кат.", "6806": "Минеральные изделия, не вкл. в др. кат.", "4412": "Древесина обработанная", "4407": "Дерево обработанное",
  "2713": "Остаточные нефтепродукты", "2710": "Нефть переработанная", "2711": "Сжиженный пропан и бутан", "2701": "Уголь не агломерированный", "4401": "Топливная древесина и древесный уголь",
  "1001": "Пшеница, спельта, меслин", "1003": "Ячмень", "1005": "Кукуруза", "2304": "Корма для животных", "1512": "Растительные жиры и масла \"мягкие\"", "1509": "Растительные жиры и масла \"мягкие\"",
  "1511": "Растительные жиры и масла \"сырые\"", "1701": "Сахар, патока и мед", "1006": "Рис", "0901": "Кофе и его заменители", "0207": "Прочее мясо и субпродукты", "0202": "Мясо КРС",
  "0808": "Фрукты и орехи свежие или сушеные", "0801": "Фрукты и орехи свежие или сушеные", "0802": "Фрукты и орехи свежие или сушеные", "0804": "Фрукты и орехи свежие или сушеные",
  "0405": "Масла и жиры на основе молока", "0402": "Молоко и молочные продукты, кроме масла и сыра", "0303": "Рыба свежая", "1801": "Какао", "0902": "Чай и мате",
  "5205": "Текстильная пряжа", "5209": "Хлопчатобумажные ткани", "5407": "Ткани из искусственных текстильных материалов", "6203": "Мужская одежда (не вязаная и не трикотажная)",
  "6109": "Мужская одежда (вязаная или трикотажная)", "6302": "Изделия текстильных материалов", "5201": "Хлопок", "5603": "Специальная пряжа и сопутствующие товары",
  "4011": "Резиновые шины и прочее.", "8708": "Запчасти для транспортных средств", "7320": "Запчасти для транспортных средств", "8421": "Неэлектрические части машин",
  "8507": "Электрические оборудование и станки", "8512": "Электрические оборудование и станки", "8482": "Шариковые или роликовые подшипники",
};

export type CountryExport = {
  group: string; // commodity label (SITC group name in Russian, or Comtrade's HS description)
  source: "COMTRADE" | "STATBASE";
  fetchedAt: Date;
  worldUsdM: number;
  countries: number;
  country?: { usdM: number; year: number; rank: number; share: number };
  top: { code: string; usdM: number; year: number }[];
};

/** Export of the product's commodity from the country, its world rank and the top exporters; null without data. */
export const countryExport = cache(async (hsCode: string | null | undefined, country: string): Promise<CountryExport | null> => {
  if (!hsCode) return null;
  const sitc = HS_TO_SITC[hsCode.slice(0, 4)];
  const keys = [`HS:${hsCode.slice(0, 4)}`, ...(sitc ? [`SITC:${sitc}`] : [])];
  const groups = await db.tradeStatGroup.findMany({ where: { key: { in: keys } } });
  const g = keys.map((k) => groups.find((x) => x.key === k)).find(Boolean);
  if (!g) return null;
  const [top, own] = await Promise.all([
    db.tradeStat.findMany({ where: { key: g.key }, orderBy: { rank: "asc" }, take: 5 }),
    db.tradeStat.findUnique({ where: { key_country: { key: g.key, country } } }),
  ]);
  const world = Number(g.worldUsdM);
  return {
    group: g.label,
    source: g.source === "COMTRADE" ? "COMTRADE" : "STATBASE",
    fetchedAt: g.fetchedAt,
    worldUsdM: world,
    countries: g.countries,
    country: own ? { usdM: Number(own.usdM), year: own.year, rank: own.rank, share: world ? Number(own.usdM) / world : 0 } : undefined,
    top: top.map((r) => ({ code: r.country, usdM: Number(r.usdM), year: r.year })),
  };
});

/** HS headings with a statistics mapping, for the Comtrade loader. */
export const STAT_HS = Object.keys(HS_TO_SITC);
