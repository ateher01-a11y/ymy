// Demo data for local development and previews. All companies are fictional.
import { PrismaClient, Prisma, type Incoterm } from "@prisma/client";
import { applyDemoContent, applyDemoExtras, applyDemoLots, applyDemoTerms, dictionaryFaq } from "./demo-extras";

const db = new PrismaClient();
const D = (v: number | string) => new Prisma.Decimal(v);
const days = (n: number) => new Date(Date.now() + n * 86_400_000);

async function main() {
  await db.$transaction([
    db.bid.deleteMany(),
    db.deal.deleteMany(),
    db.rfq.deleteMany(),
    db.priceTier.deleteMany(),
    db.product.deleteMany(),
    db.logisticsOffer.deleteMany(),
    db.category.deleteMany(),
    db.membership.deleteMany(),
    db.company.deleteMany(),
    db.currencyRate.deleteMany(),
  ]);

  // Approximate demo rates, units per 1 USD.
  const rates: Record<string, number> = { USD: 1, EUR: 0.92, RUB: 92, CNY: 7.2, TRY: 34, AED: 3.6725, INR: 84 };
  for (const [quote, perUsd] of Object.entries(rates)) {
    await db.currencyRate.create({ data: { quote, perUsd: D(perUsd) } });
  }

  // Category names in every UI language. Product texts fall back to English until translated.
  const cats: [string, string, Record<string, string>][] = [
    ["metals", "🔩", { en: "Metals & rolled products", ru: "Металлы и прокат", zh: "金属及轧材", de: "Metalle & Walzprodukte", es: "Metales y laminados", it: "Metalli e laminati", fr: "Métaux et produits laminés", tr: "Metaller ve haddelenmiş ürünler", ar: "المعادن والمنتجات المدرفلة", pt: "Metais e laminados" }],
    ["chemicals", "🧪", { en: "Chemicals & polymers", ru: "Химия и полимеры", zh: "化工及聚合物", de: "Chemie & Polymere", es: "Química y polímeros", it: "Chimica e polimeri", fr: "Chimie et polymères", tr: "Kimya ve polimerler", ar: "الكيماويات والبوليمرات", pt: "Química e polímeros" }],
    ["machinery", "⚙️", { en: "Machinery & equipment", ru: "Оборудование и техника", zh: "机械设备", de: "Maschinen & Anlagen", es: "Maquinaria y equipos", it: "Macchinari e attrezzature", fr: "Machines et équipements", tr: "Makine ve ekipman", ar: "الآلات والمعدات", pt: "Máquinas e equipamentos" }],
    ["construction", "🧱", { en: "Building materials", ru: "Стройматериалы", zh: "建筑材料", de: "Baustoffe", es: "Materiales de construcción", it: "Materiali da costruzione", fr: "Matériaux de construction", tr: "Yapı malzemeleri", ar: "مواد البناء", pt: "Materiais de construção" }],
    ["energy", "🛢️", { en: "Energy & oil products", ru: "Энергоносители и нефтепродукты", zh: "能源及石油产品", de: "Energie & Mineralölprodukte", es: "Energía y derivados del petróleo", it: "Energia e prodotti petroliferi", fr: "Énergie et produits pétroliers", tr: "Enerji ve petrol ürünleri", ar: "الطاقة والمنتجات النفطية", pt: "Energia e derivados de petróleo" }],
    ["agro", "🌾", { en: "Agriculture & food", ru: "Агро и продукты питания", zh: "农业及食品", de: "Landwirtschaft & Lebensmittel", es: "Agricultura y alimentos", it: "Agricoltura e alimenti", fr: "Agriculture et alimentation", tr: "Tarım ve gıda", ar: "الزراعة والأغذية", pt: "Agricultura e alimentos" }],
    ["textiles", "🧵", { en: "Textiles", ru: "Текстиль", zh: "纺织品", de: "Textilien", es: "Textiles", it: "Tessile", fr: "Textile", tr: "Tekstil", ar: "المنسوجات", pt: "Têxteis" }],
    ["auto", "🚛", { en: "Auto parts", ru: "Автокомпоненты", zh: "汽车零部件", de: "Autoteile", es: "Autopartes", it: "Ricambi auto", fr: "Pièces automobiles", tr: "Otomotiv parçaları", ar: "قطع غيار السيارات", pt: "Autopeças" }],
  ];
  const cat: Record<string, string> = {};
  for (const [i, [slug, icon, name]] of cats.entries()) {
    const c = await db.category.create({ data: { slug, name, icon, sort: i } });
    cat[slug] = c.id;
  }

  const company = (type: Prisma.CompanyCreateInput["type"], name: string, country: string, city: string, verified = true, rating?: number, dealsDone = 0) =>
    db.company.create({ data: { type, name, country, city, verified, demo: true, rating: rating ? D(rating) : undefined, dealsDone } });

  const anatolia = await company("MANUFACTURER", "Anatolia Steel Works (demo)", "TR", "Iskenderun", true, 4.8, 42);
  const yangtze = await company("MANUFACTURER", "Yangtze Polymer Co. (demo)", "CN", "Ningbo", true, 4.6, 31);
  const deccan = await company("MANUFACTURER", "Deccan Textile Mills (demo)", "IN", "Surat", true, 4.4, 18);
  const ural = await company("MANUFACTURER", "Ural Machinery Plant (demo)", "RU", "Yekaterinburg", true, 4.7, 25);
  const gulf = await company("SUPPLIER", "Gulf Industrial Trading (demo)", "AE", "Dubai", true, 4.5, 57);
  const agro = await company("SUPPLIER", "Black Earth Agro (demo)", "KZ", "Kostanay", false);
  const buyer1 = await company("BUYER", "Nordic Build Group (demo)", "RU", "Saint Petersburg", true, 4.9, 12);
  const buyer2 = await company("BUYER", "Izmir Food Import (demo)", "TR", "Izmir", true, 4.3, 7);
  const baltic = await company("TERMINAL", "Baltic Port Terminal (demo)", "RU", "Saint Petersburg", true, 4.8, 120);
  const line = await company("CARRIER", "North Sea–Med Container Line (demo)", "RU", "Saint Petersburg", true, 4.6, 88);
  const silk = await company("CARRIER", "Silk Rail Logistics (demo)", "KZ", "Almaty", true, 4.5, 64);
  const cargoAir = await company("CARRIER", "SkyBridge Air Cargo (demo)", "AE", "Dubai", true, 4.2, 40);

  type P = {
    company: string; cat: string; slug: string; en: string; ru: string; origin: string; unit: string; currency: string;
    moq: number; lead: number; inc: Incoterm[]; tiers: [number, number][]; attrs: { key: string; value: string }[]; certs?: string[];
  };
  const products: P[] = [
    { company: anatolia.id, cat: "metals", slug: "hot-rolled-coil-s355", en: "Hot-rolled steel coil S355JR", ru: "Рулонная горячекатаная сталь S355JR", origin: "TR", unit: "t", currency: "USD", moq: 100, lead: 30, inc: ["FOB", "CIF", "DAP"], tiers: [[100, 640], [500, 615], [2000, 598]], attrs: [{ key: "Thickness", value: "2–16 mm" }, { key: "Width", value: "1250–2000 mm" }, { key: "Standard", value: "EN 10025-2" }], certs: ["EN 10204 3.1", "ISO 9001"] },
    { company: anatolia.id, cat: "metals", slug: "rebar-b500c", en: "Reinforcing bar B500C", ru: "Арматура B500C", origin: "TR", unit: "t", currency: "USD", moq: 50, lead: 21, inc: ["FOB", "CFR"], tiers: [[50, 585], [500, 560]], attrs: [{ key: "Diameter", value: "8–32 mm" }, { key: "Length", value: "12 m" }] },
    { company: yangtze.id, cat: "chemicals", slug: "hdpe-film-grade", en: "HDPE granules, film grade", ru: "Полиэтилен ПНД, плёночная марка", origin: "CN", unit: "t", currency: "USD", moq: 20, lead: 14, inc: ["FOB", "CIF", "DAP"], tiers: [[20, 1120], [100, 1080], [500, 1045]], attrs: [{ key: "MFI", value: "0.9 g/10 min" }, { key: "Density", value: "0.952 g/cm³" }], certs: ["REACH"] },
    { company: yangtze.id, cat: "chemicals", slug: "pvc-resin-sg5", en: "PVC resin SG-5", ru: "ПВХ смола SG-5", origin: "CN", unit: "t", currency: "USD", moq: 25, lead: 14, inc: ["FOB", "CFR"], tiers: [[25, 760], [250, 735]], attrs: [{ key: "K value", value: "66–68" }] },
    { company: deccan.id, cat: "textiles", slug: "cotton-denim-12oz", en: "Cotton denim fabric 12 oz", ru: "Деним хлопковый 12 oz", origin: "IN", unit: "m", currency: "USD", moq: 5000, lead: 25, inc: ["FOB", "CIF"], tiers: [[5000, 2.9], [20000, 2.65], [100000, 2.4]], attrs: [{ key: "Width", value: "150 cm" }, { key: "Composition", value: "98% cotton, 2% elastane" }], certs: ["OEKO-TEX 100"] },
    { company: ural.id, cat: "machinery", slug: "mining-dump-truck-body", en: "Dump truck body for 90 t mining trucks", ru: "Кузов карьерного самосвала 90 т", origin: "RU", unit: "pcs", currency: "RUB", moq: 1, lead: 60, inc: ["EXW", "FCA", "DAP"], tiers: [[1, 4_900_000], [5, 4_650_000]], attrs: [{ key: "Steel", value: "Hardox 450" }, { key: "Volume", value: "55 m³" }] },
    { company: gulf.id, cat: "energy", slug: "diesel-en590", en: "Diesel fuel EN 590, 10 ppm", ru: "Дизельное топливо EN 590, 10 ppm", origin: "AE", unit: "t", currency: "USD", moq: 1000, lead: 10, inc: ["FOB", "CIF"], tiers: [[1000, 735], [10000, 712]], attrs: [{ key: "Sulfur", value: "≤10 ppm" }, { key: "Cetane", value: "≥51" }] },
    { company: agro.id, cat: "agro", slug: "milling-wheat-12-5", en: "Milling wheat, protein 12.5%", ru: "Пшеница продовольственная, протеин 12,5%", origin: "KZ", unit: "t", currency: "USD", moq: 500, lead: 7, inc: ["FCA", "CPT", "DAP"], tiers: [[500, 232], [5000, 221]], attrs: [{ key: "Protein", value: "≥12.5%" }, { key: "Moisture", value: "≤14%" }] },
    { company: gulf.id, cat: "construction", slug: "portland-cement-cem1", en: "Portland cement CEM I 42.5R", ru: "Портландцемент ЦЕМ I 42,5Б", origin: "AE", unit: "t", currency: "USD", moq: 500, lead: 14, inc: ["FOB", "CFR"], tiers: [[500, 58], [5000, 53]], attrs: [{ key: "Packing", value: "Bulk / 50 kg bags / jumbo bags" }] },
  ];
  for (const p of products) {
    await db.product.create({
      data: {
        companyId: p.company, categoryId: cat[p.cat], slug: p.slug, name: { en: p.en, ru: p.ru }, originCountry: p.origin, unit: p.unit,
        currency: p.currency, moq: D(p.moq), leadTimeDays: p.lead, incoterms: p.inc, attributes: p.attrs, certificates: p.certs ?? [],
        priceTiers: { create: p.tiers.map(([minQty, price]) => ({ minQty: D(minQty), price: D(price), incoterm: p.inc[0] })) },
      },
    });
  }

  const rfq1 = await db.rfq.create({ data: { buyerId: buyer1.id, categoryId: cat.metals, title: "Hot-rolled coil S355, 2,000 t, delivery Saint Petersburg", quantity: D(2000), unit: "t", destination: "Saint Petersburg", destCountry: "RU", targetPrice: D(620), currency: "USD", format: "OPEN_AUCTION", closesAt: days(9) } });
  await db.rfq.create({ data: { buyerId: buyer2.id, categoryId: cat.agro, title: "Milling wheat 12.5%, 10,000 t, Izmir port", quantity: D(10000), unit: "t", destination: "Izmir", destCountry: "TR", currency: "USD", format: "SEALED", closesAt: days(14) } });
  await db.rfq.create({ data: { buyerId: buyer1.id, categoryId: cat.chemicals, title: "HDPE film grade, 300 t/month for 12 months", quantity: D(3600), unit: "t", destination: "Moscow", destCountry: "RU", currency: "USD", format: "LONG_TERM", closesAt: days(21) } });

  await db.bid.createMany({ data: [
    { rfqId: rfq1.id, supplierId: anatolia.id, unitPrice: D(612), currency: "USD", incoterm: "CIF", leadTimeDays: 35, paymentTerms: "30% prepayment, 70% against B/L", originCountry: "TR", deliveryOptions: [{ mode: "SEA", price: 38, days: 14, via: "Iskenderun → Saint Petersburg" }] },
    { rfqId: rfq1.id, supplierId: gulf.id, unitPrice: D(598), currency: "USD", incoterm: "FOB", leadTimeDays: 28, paymentTerms: "L/C at sight", originCountry: "AE", deliveryOptions: [{ mode: "SEA", price: 55, days: 24 }, { mode: "MULTIMODAL", price: 71, days: 18 }] },
  ] });

  await db.logisticsOffer.createMany({ data: [
    { carrierId: line.id, mode: "SEA", origin: "Saint Petersburg", originCountry: "RU", destination: "Mersin", destCountry: "TR", via: ["Baltic Port Terminal"], departsAt: days(4), transitDays: 16, capacity: D(120), capacityUnit: "TEU", price: D(1650), currency: "USD", hot: true, auctionEndsAt: days(2) },
    { carrierId: line.id, mode: "SEA", origin: "Mersin", originCountry: "TR", destination: "Saint Petersburg", destCountry: "RU", via: [], departsAt: days(21), transitDays: 16, capacity: D(300), capacityUnit: "TEU", price: D(1900), currency: "USD" },
    { carrierId: silk.id, mode: "RAIL", origin: "Xi'an", originCountry: "CN", destination: "Moscow", destCountry: "RU", via: ["Khorgos", "Almaty"], departsAt: days(6), transitDays: 14, capacity: D(80), capacityUnit: "TEU", price: D(3900), currency: "USD" },
    { carrierId: silk.id, mode: "RAIL", origin: "Kostanay", originCountry: "KZ", destination: "Saint Petersburg", destCountry: "RU", via: [], departsAt: days(3), transitDays: 9, capacity: D(3000), capacityUnit: "t", price: D(41), currency: "USD", hot: true },
    { carrierId: cargoAir.id, mode: "AIR", origin: "Dubai", originCountry: "AE", destination: "Moscow", destCountry: "RU", via: [], departsAt: days(1), transitDays: 1, capacity: D(12000), capacityUnit: "kg", price: D(3.2), currency: "USD", hot: true },
    { carrierId: baltic.id, mode: "MULTIMODAL", origin: "Saint Petersburg", originCountry: "RU", destination: "Almaty", destCountry: "KZ", via: ["Baltic Port Terminal", "Moscow"], transitDays: 12, capacity: D(500), capacityUnit: "TEU", price: D(2400), currency: "USD" },
  ] });

  await applyDemoExtras(db);
  await applyDemoTerms(db);
  await applyDemoLots(db);
  await applyDemoContent(db, await dictionaryFaq());
  console.log("Seeded demo data.");
}

main().finally(() => db.$disconnect());
