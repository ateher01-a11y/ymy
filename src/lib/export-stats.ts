import data from "@/data/sitc-exports.json";

/**
 * Country export statistics by commodity group (UN Comtrade, SITC rev. 4, via statbase.ru "Экспорт с детализацией по
 * товарам"), latest available year per country, USD millions. HS codes of products map to the nearest SITC group.
 */
/** group name → [world export USD M, reporting countries, "ISO2usdM/yy/rank,..." (top 5 + producer countries)] */
const GROUPS = data as unknown as Record<string, [number, number, string]>;

/** HS heading (4 digits) → SITC group name as statbase.ru labels it. */
const HS_TO_SITC: Record<string, string> = {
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
  group: string; // SITC group name (Russian, as in the source)
  worldUsdM: number; // sum of the latest values of all reporting countries
  countries: number;
  country?: { usdM: number; year: number; rank: number; share: number };
  top: { code: string; usdM: number; year: number }[];
};

type Row = { code: string; usdM: number; year: number; rank: number };
const parsed = new Map<string, Row[]>();
function rowsOf(name: string): Row[] {
  const hit = parsed.get(name);
  if (hit) return hit;
  const rows: Row[] = [];
  for (const r of (GROUPS[name]?.[2] ?? "").split(",")) {
    const m = /^([A-Z]{2})(\d+)\/(\d+)\/(\d+)$/.exec(r);
    if (m) rows.push({ code: m[1] === "UK" ? "GB" : m[1], usdM: Number(m[2]), year: 2000 + Number(m[3]), rank: Number(m[4]) });
  }
  rows.sort((x, y) => x.rank - y.rank);
  parsed.set(name, rows);
  return rows;
}

/** Export of the product's commodity group from the country, its world rank and the top exporters; null without data. */
export function countryExport(hsCode: string | null | undefined, country: string): CountryExport | null {
  const name = hsCode ? HS_TO_SITC[hsCode.slice(0, 4)] : undefined;
  const g = name ? GROUPS[name] : undefined;
  if (!name || !g) return null;
  const rows = rowsOf(name);
  const world = g[0];
  const c = rows.find((r) => r.code === country);
  return {
    group: name,
    worldUsdM: world,
    countries: g[1],
    country: c ? { usdM: c.usdM, year: c.year, rank: c.rank, share: world ? c.usdM / world : 0 } : undefined,
    top: rows.slice(0, 5).map(({ code, usdM, year }) => ({ code, usdM, year })),
  };
}

/** SITC groups with data, for the product form hint and tests. */
export const STAT_HS = Object.keys(HS_TO_SITC);
