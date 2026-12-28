/**
 * Producer directory (/producers): industries of unclaimed company pages, in every UI language,
 * with the catalog section a claimed company's goods would usually go to.
 * Keys are set by the import (prisma/producers.ts) from Wikidata "industry" labels.
 */
import type { Locale } from "@/lib/i18n";

type Names = Record<Locale, string>;
type Industry = { key: string; heavy?: boolean; cat?: string; names: Names };

const n = (en: string, ru: string, zh: string, de: string, es: string, it: string, fr: string, tr: string, ar: string, pt: string): Names =>
  ({ en, ru, zh, de, es, it, fr, tr, ar, pt });

export const INDUSTRIES: Industry[] = [
  { key: "steel", heavy: true, cat: "metals", names: n("Iron and steel", "Чёрная металлургия", "钢铁", "Eisen und Stahl", "Siderurgia", "Siderurgia", "Sidérurgie", "Demir-çelik", "الحديد والصلب", "Siderurgia") },
  { key: "nonferrous", heavy: true, cat: "metals", names: n("Non-ferrous metals and aluminium", "Цветная металлургия и алюминий", "有色金属及铝", "Nichteisenmetalle und Aluminium", "Metales no ferrosos y aluminio", "Metalli non ferrosi e alluminio", "Métaux non ferreux et aluminium", "Demir dışı metaller ve alüminyum", "المعادن غير الحديدية والألمنيوم", "Metais não ferrosos e alumínio") },
  { key: "metalwork", heavy: true, cat: "metals", names: n("Metalworking and metal products", "Металлообработка и металлоизделия", "金属加工及制品", "Metallbearbeitung und Metallwaren", "Metalurgia y productos metálicos", "Lavorazione dei metalli", "Travail des métaux", "Metal işleme ve metal ürünleri", "تشغيل المعادن والمنتجات المعدنية", "Metalurgia e produtos metálicos") },
  { key: "mining", heavy: true, names: n("Mining and quarrying", "Горная добыча и карьеры", "采矿及采石", "Bergbau und Steinbrüche", "Minería y canteras", "Miniere e cave", "Mines et carrières", "Madencilik ve taş ocakları", "التعدين والمحاجر", "Mineração e pedreiras") },
  { key: "coal", heavy: true, cat: "energy", names: n("Coal", "Уголь", "煤炭", "Kohle", "Carbón", "Carbone", "Charbon", "Kömür", "الفحم", "Carvão") },
  { key: "oilgas", heavy: true, cat: "energy", names: n("Oil and gas", "Нефть и газ", "石油天然气", "Öl und Gas", "Petróleo y gas", "Petrolio e gas", "Pétrole et gaz", "Petrol ve gaz", "النفط والغاز", "Petróleo e gás") },
  { key: "refining", heavy: true, cat: "chemicals", names: n("Refining and petrochemicals", "Нефтепереработка и нефтехимия", "炼油及石化", "Raffinerie und Petrochemie", "Refinación y petroquímica", "Raffinazione e petrolchimica", "Raffinage et pétrochimie", "Rafineri ve petrokimya", "التكرير والبتروكيماويات", "Refino e petroquímica") },
  { key: "chemicals", heavy: true, cat: "chemicals", names: n("Chemicals", "Химическая промышленность", "化工", "Chemie", "Química", "Chimica", "Chimie", "Kimya", "الكيماويات", "Química") },
  { key: "fertilizers", heavy: true, cat: "chemicals", names: n("Fertilizers", "Удобрения", "化肥", "Düngemittel", "Fertilizantes", "Fertilizzanti", "Engrais", "Gübre", "الأسمدة", "Fertilizantes") },
  { key: "plastics", heavy: true, cat: "chemicals", names: n("Plastics and rubber", "Пластмассы и резина", "塑料及橡胶", "Kunststoffe und Gummi", "Plásticos y caucho", "Plastica e gomma", "Plastiques et caoutchouc", "Plastik ve kauçuk", "البلاستيك والمطاط", "Plásticos e borracha") },
  { key: "building", heavy: true, cat: "construction", names: n("Cement and building materials", "Цемент и стройматериалы", "水泥及建材", "Zement und Baustoffe", "Cemento y materiales de construcción", "Cemento e materiali edili", "Ciment et matériaux de construction", "Çimento ve yapı malzemeleri", "الأسمنت ومواد البناء", "Cimento e materiais de construção") },
  { key: "glass", heavy: true, cat: "construction", names: n("Glass and ceramics", "Стекло и керамика", "玻璃及陶瓷", "Glas und Keramik", "Vidrio y cerámica", "Vetro e ceramica", "Verre et céramique", "Cam ve seramik", "الزجاج والسيراميك", "Vidro e cerâmica") },
  { key: "wood", heavy: true, cat: "construction", names: n("Timber, wood and paper", "Лес, древесина и бумага", "木材及造纸", "Holz und Papier", "Madera y papel", "Legno e carta", "Bois et papier", "Orman, ahşap ve kâğıt", "الأخشاب والورق", "Madeira e papel") },
  { key: "machinery", cat: "machinery", names: n("Machinery and equipment", "Машиностроение и оборудование", "机械设备", "Maschinenbau und Anlagen", "Maquinaria y equipos", "Macchinari e impianti", "Machines et équipements", "Makine ve ekipman", "الآلات والمعدات", "Máquinas e equipamentos") },
  { key: "electrical", cat: "machinery", names: n("Electrical equipment and electronics", "Электротехника и электроника", "电气及电子", "Elektrotechnik und Elektronik", "Equipos eléctricos y electrónica", "Elettrotecnica ed elettronica", "Électrotechnique et électronique", "Elektrik ve elektronik", "المعدات الكهربائية والإلكترونيات", "Equipamentos elétricos e eletrônica") },
  { key: "auto", cat: "auto", names: n("Automotive", "Автомобили и автокомпоненты", "汽车及零部件", "Automobilindustrie", "Automoción", "Automotive", "Automobile", "Otomotiv", "صناعة السيارات", "Automotivo") },
  { key: "vehicles", heavy: true, cat: "machinery", names: n("Ships, aircraft and rolling stock", "Суда, авиа- и железнодорожная техника", "船舶、航空及轨道车辆", "Schiffe, Flugzeuge und Schienenfahrzeuge", "Buques, aeronaves y material rodante", "Navi, aerei e materiale rotabile", "Navires, aéronefs et matériel roulant", "Gemi, uçak ve demiryolu araçları", "السفن والطائرات وعربات السكك", "Navios, aeronaves e material rodante") },
  { key: "textiles", cat: "textiles", names: n("Textiles, apparel and leather", "Текстиль, одежда, обувь и кожа", "纺织、服装及皮革", "Textilien, Bekleidung und Leder", "Textil, confección y cuero", "Tessile, abbigliamento e pelle", "Textile, habillement et cuir", "Tekstil, hazır giyim ve deri", "المنسوجات والملابس والجلود", "Têxteis, vestuário e couro") },
  { key: "furniture", names: n("Furniture and household goods", "Мебель и товары для дома", "家具及家居用品", "Möbel und Haushaltswaren", "Muebles y artículos del hogar", "Mobili e casalinghi", "Meubles et articles ménagers", "Mobilya ve ev eşyası", "الأثاث والأدوات المنزلية", "Móveis e utilidades domésticas") },
  { key: "pharma", names: n("Pharmaceuticals, medical and cosmetics", "Фармацевтика, медтехника и косметика", "医药、医疗器械及化妆品", "Pharma, Medizintechnik und Kosmetik", "Farmacia, material médico y cosmética", "Farmaceutica, medicale e cosmetica", "Pharmacie, médical et cosmétique", "İlaç, tıbbi cihaz ve kozmetik", "الأدوية والمعدات الطبية ومستحضرات التجميل", "Farmacêutica, médica e cosméticos") },
  { key: "food", cat: "agro", names: n("Food products", "Продукты питания", "食品", "Lebensmittel", "Alimentación", "Alimentare", "Agroalimentaire", "Gıda", "المنتجات الغذائية", "Alimentos") },
  { key: "beverages", cat: "agro", names: n("Beverages", "Напитки", "饮料", "Getränke", "Bebidas", "Bevande", "Boissons", "İçecekler", "المشروبات", "Bebidas") },
  { key: "agro", cat: "agro", names: n("Agriculture", "Сельское хозяйство", "农业", "Landwirtschaft", "Agricultura", "Agricoltura", "Agriculture", "Tarım", "الزراعة", "Agricultura") },
  { key: "fishing", cat: "agro", names: n("Fish and seafood", "Рыба и морепродукты", "水产品", "Fisch und Meeresfrüchte", "Pescados y mariscos", "Pesce e frutti di mare", "Poissons et fruits de mer", "Balık ve deniz ürünleri", "الأسماك والمأكولات البحرية", "Peixes e frutos do mar") },
  { key: "packaging", names: n("Packaging", "Упаковка", "包装", "Verpackung", "Embalaje", "Imballaggi", "Emballage", "Ambalaj", "التغليف", "Embalagens") },
  { key: "energy", cat: "energy", names: n("Power and energy", "Электроэнергетика", "电力及能源", "Energie und Strom", "Energía eléctrica", "Energia elettrica", "Énergie et électricité", "Enerji ve elektrik", "الطاقة والكهرباء", "Energia elétrica") },
  { key: "construction", cat: "construction", names: n("Construction", "Строительство", "建筑", "Bauwesen", "Construcción", "Costruzioni", "Construction", "İnşaat", "البناء", "Construção") },
  { key: "logistics", names: n("Logistics and transport", "Логистика и перевозки", "物流及运输", "Logistik und Transport", "Logística y transporte", "Logistica e trasporti", "Logistique et transport", "Lojistik ve taşımacılık", "الخدمات اللوجستية والنقل", "Logística e transporte") },
  { key: "trade", names: n("Wholesale and foreign trade", "Оптовая и внешняя торговля", "批发及外贸", "Groß- und Außenhandel", "Comercio mayorista y exterior", "Commercio all'ingrosso ed estero", "Commerce de gros et international", "Toptan ve dış ticaret", "تجارة الجملة والتجارة الخارجية", "Comércio atacadista e exterior") },
  { key: "manufacturing", names: n("Industrial manufacturing", "Промышленное производство", "工业制造", "Industrielle Fertigung", "Fabricación industrial", "Produzione industriale", "Production industrielle", "Endüstriyel üretim", "التصنيع الصناعي", "Fabricação industrial") },
  { key: "conglomerate", names: n("Industrial groups", "Промышленные группы и холдинги", "工业集团", "Industriekonzerne", "Grupos industriales", "Gruppi industriali", "Groupes industriels", "Sanayi grupları", "المجموعات الصناعية", "Grupos industriais") },
];

export const INDUSTRY = new Map(INDUSTRIES.map((i) => [i.key, i]));
export const industryName = (key: string, lang: Locale) => INDUSTRY.get(key)?.names[lang] ?? INDUSTRY.get(key)?.names.en ?? key;

/** Registrable part of a host: "mail.kibar.com" → "kibar.com", "www.vestel.com.tr" → "vestel.com.tr". */
export function baseDomain(host: string) {
  const h = host.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  const parts = h.split(".");
  // Two-level public suffixes like com.tr, co.uk, com.cn, co.jp, com.br.
  const sld = parts.length >= 3 && /^(com|co|net|org|gov|edu|ac|or|ne|gr|go|ltd|plc)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2;
  return parts.slice(sld ? -3 : -2).join(".");
}

/** The e-mail belongs to the company's domain (same registrable domain: info@kibar.com for www.kibar.com). */
export function emailOnDomain(email: string, domain: string | null | undefined) {
  if (!domain) return false;
  const at = email.toLowerCase().split("@")[1];
  return Boolean(at) && baseDomain(at) === baseDomain(domain);
}

/** Free mailboxes never prove a company. */
export const FREE_MAIL = /@(gmail|googlemail|yahoo|hotmail|outlook|live|icloud|me|aol|mail|yandex|ya|rambler|bk|inbox|list|qq|163|126|sina|gmx|web|proton|protonmail|zoho)\./i;
