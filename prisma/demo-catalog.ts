import { Prisma, type Incoterm, type PrismaClient } from "@prisma/client";
import { CITIES } from "../src/lib/geo";

/**
 * Demo catalog: 100 companies and 1000 products from the countries of the IMF trade-balance list
 * (statbase.ru, "Торговый баланс", net trade in goods and services). Companies and goods are invented
 * test data shaped after each country's typical exports; every product carries its HS code, the key of UN Comtrade statistics. Every demo company carries regScheme "DEMO",
 * so the whole set can be found and removed in one query. Runs once: only when no DEMO company exists.
 */

type Cat = "metals" | "chemicals" | "machinery" | "construction" | "energy" | "agro" | "textiles" | "auto";
export type Tpl = { hs: string; cat: Cat; en: string; ru: string; unit: string; min: number; max: number; kg?: number; moq: number; attr: [string, string]; variants: [string, string][]; certs: string[] };

const V = (s: string): [string, string] => [s, s];

export const TEMPLATES: Record<string, Tpl> = {
  // Metals
  hrc: { hs: "7208", cat: "metals", en: "Hot-rolled steel coil", ru: "Горячекатаный стальной рулон", unit: "t", min: 520, max: 680, moq: 100, attr: ["Grade / thickness", "Марка / толщина"], variants: ["S235JR 2 mm", "S355J2 4 mm", "Q235B 6 mm", "SS400 8 mm", "S275JR 10 mm", "A36 12 mm"].map(V), certs: ["EN 10025", "ISO 9001", "Mill test certificate"] },
  rebar: { hs: "7214", cat: "metals", en: "Rebar", ru: "Арматура", unit: "t", min: 480, max: 620, moq: 50, attr: ["Diameter", "Диаметр"], variants: [["B500C 8 mm", "A500C 8 мм"], ["B500C 12 mm", "A500C 12 мм"], ["B500C 16 mm", "A500C 16 мм"], ["B500C 20 mm", "A500C 20 мм"], ["B500C 25 mm", "A500C 25 мм"], ["B500C 32 mm", "A500C 32 мм"]], certs: ["BS 4449", "ГОСТ 34028", "ISO 9001"] },
  wirerod: { hs: "7213", cat: "metals", en: "Steel wire rod", ru: "Катанка стальная", unit: "t", min: 500, max: 640, moq: 50, attr: ["Grade / diameter", "Марка / диаметр"], variants: ["SAE1008 5.5 mm", "SAE1006 6.5 mm", "Q195 8 mm", "SAE1018 10 mm"].map(V), certs: ["ISO 9001", "Mill test certificate"] },
  crc: { hs: "7209", cat: "metals", en: "Cold-rolled steel coil", ru: "Холоднокатаный стальной рулон", unit: "t", min: 600, max: 780, moq: 50, attr: ["Grade / thickness", "Марка / толщина"], variants: ["DC01 0.5 mm", "DC03 0.8 mm", "SPCC 1.0 mm", "DC04 1.5 mm"].map(V), certs: ["EN 10130", "ISO 9001"] },
  galv: { hs: "7210", cat: "metals", en: "Galvanized steel coil", ru: "Оцинкованный стальной рулон", unit: "t", min: 700, max: 900, moq: 50, attr: ["Grade / coating", "Марка / покрытие"], variants: ["DX51D Z100", "DX51D Z140", "DX52D Z275", "SGCC Z120"].map(V), certs: ["EN 10346", "ISO 9001"] },
  alu: { hs: "7601", cat: "metals", en: "Aluminium ingot", ru: "Алюминий в чушках", unit: "t", min: 2300, max: 2700, moq: 25, attr: ["Grade", "Марка"], variants: [["A7 99.7%", "А7 99,7%"], ["A8 99.8%", "А8 99,8%"], ["P1020A", "P1020A"], ["A5 99.5%", "А5 99,5%"]], certs: ["LME registered", "ISO 9001"] },
  copper: { hs: "7403", cat: "metals", en: "Copper cathode", ru: "Медный катод", unit: "t", min: 8500, max: 9800, moq: 25, attr: ["Grade", "Марка"], variants: [["Grade A 99.99%", "Марка А 99,99%"], ["M00k", "М00к"], ["M0k", "М0к"]], certs: ["LME registered", "SGS inspection"] },
  stainless: { hs: "7219", cat: "metals", en: "Stainless steel sheet", ru: "Лист нержавеющий", unit: "t", min: 1900, max: 2600, moq: 10, attr: ["Grade / finish", "Марка / поверхность"], variants: ["AISI 304 2B", "AISI 316L 2B", "AISI 430 BA", "AISI 201 No.4"].map(V), certs: ["ASTM A240", "ISO 9001"] },
  pipe: { hs: "7304", cat: "metals", en: "Seamless steel pipe", ru: "Труба стальная бесшовная", unit: "t", min: 900, max: 1300, moq: 20, attr: ["Size / grade", "Размер / марка"], variants: ["57×4 mm st20", "89×6 mm st20", "159×8 mm 09G2S", "219×10 mm API 5L X52", "325×12 mm API 5L X60"].map(V), certs: ["API 5L", "ГОСТ 8732", "ISO 9001"] },
  beam: { hs: "7216", cat: "metals", en: "Steel H-beam", ru: "Двутавровая балка", unit: "t", min: 600, max: 760, moq: 25, attr: ["Profile", "Профиль"], variants: ["HEA 200", "HEB 300", "IPE 270", "20B1", "30Sh1"].map(V), certs: ["EN 10025", "ISO 9001"] },

  // Chemicals and fertilizers
  pp: { hs: "3902", cat: "chemicals", en: "Polypropylene granules", ru: "Полипропилен гранулированный", unit: "t", min: 950, max: 1250, moq: 20, attr: ["Grade", "Марка"], variants: ["homopolymer raffia", "homopolymer injection", "block copolymer", "random copolymer"].map((s) => [s, { "homopolymer raffia": "гомополимер для рафии", "homopolymer injection": "гомополимер литьевой", "block copolymer": "блок-сополимер", "random copolymer": "рандом-сополимер" }[s]!] as [string, string]), certs: ["REACH", "ISO 9001"] },
  hdpe: { hs: "3901", cat: "chemicals", en: "HDPE granules", ru: "Полиэтилен ПНД", unit: "t", min: 1000, max: 1300, moq: 20, attr: ["Grade", "Марка"], variants: [["film grade", "плёночный"], ["blow moulding", "выдувной"], ["pipe PE100", "трубный ПЭ100"], ["injection", "литьевой"]], certs: ["REACH", "ISO 9001"] },
  pvc: { hs: "3904", cat: "chemicals", en: "PVC resin", ru: "ПВХ смола", unit: "t", min: 700, max: 900, moq: 20, attr: ["Grade", "Марка"], variants: ["SG-5 K67", "SG-3 K70", "SG-8 K60"].map(V), certs: ["REACH", "SGS"] },
  urea: { hs: "3102", cat: "chemicals", en: "Urea 46% N", ru: "Карбамид 46% N", unit: "t", min: 300, max: 420, moq: 500, attr: ["Form", "Форма"], variants: [["granular", "гранулированный"], ["prilled", "приллированный"]], certs: ["SGS inspection"] },
  an: { hs: "3102", cat: "chemicals", en: "Ammonium nitrate", ru: "Аммиачная селитра", unit: "t", min: 260, max: 360, moq: 500, attr: ["Nitrogen", "Азот"], variants: [["34.4% N", "34,4% N"], ["33% N", "33% N"]], certs: ["ГОСТ 2-2013", "SGS inspection"] },
  methanol: { hs: "2905", cat: "chemicals", en: "Methanol", ru: "Метанол", unit: "t", min: 280, max: 380, moq: 500, attr: ["Purity", "Чистота"], variants: [["99.85% grade AA", "99,85% марка AA"]], certs: ["IMPCA", "SGS inspection"] },
  caustic: { hs: "2815", cat: "chemicals", en: "Caustic soda", ru: "Сода каустическая", unit: "t", min: 350, max: 480, moq: 25, attr: ["Form", "Форма"], variants: [["flakes 99%", "чешуя 99%"], ["pearls 99%", "гранулы 99%"], ["liquid 50%", "жидкая 50%"]], certs: ["REACH", "ISO 9001"] },
  pet: { hs: "3907", cat: "chemicals", en: "PET chips", ru: "ПЭТ гранулы", unit: "t", min: 850, max: 1050, moq: 20, attr: ["Grade", "Марка"], variants: [["bottle grade IV 0.80", "бутылочный IV 0,80"], ["fibre grade", "волоконный"]], certs: ["FDA", "REACH"] },
  dap: { hs: "3105", cat: "chemicals", en: "DAP fertilizer 18-46-0", ru: "Диаммофос 18-46-0", unit: "t", min: 550, max: 700, moq: 500, attr: ["Bagging", "Фасовка"], variants: [["bulk", "навалом"], ["50 kg bags", "мешки 50 кг"], ["1 t big bags", "биг-бэги 1 т"]], certs: ["SGS inspection"] },
  potash: { hs: "3104", cat: "chemicals", en: "Potassium chloride (MOP)", ru: "Калий хлористый", unit: "t", min: 280, max: 380, moq: 500, attr: ["Form", "Форма"], variants: [["granular 60% K2O", "гранулированный 60% K2O"], ["standard", "мелкий"]], certs: ["SGS inspection"] },
  tio2: { hs: "3206", cat: "chemicals", en: "Titanium dioxide rutile", ru: "Диоксид титана рутильный", unit: "t", min: 2500, max: 3200, moq: 5, attr: ["Grade", "Марка"], variants: [["coatings grade", "для ЛКМ"], ["plastics grade", "для пластиков"]], certs: ["REACH", "ISO 9001"] },

  // Machinery
  lathe: { hs: "8458", cat: "machinery", en: "CNC lathe", ru: "Токарный станок с ЧПУ", unit: "pcs", min: 18000, max: 65000, kg: 3500, moq: 1, attr: ["Max turning Ø", "Макс. Ø обработки"], variants: ["320 mm", "400 mm", "500 mm", "630 mm"].map(V), certs: ["CE", "ISO 9001"] },
  mill: { hs: "8457", cat: "machinery", en: "CNC vertical machining centre", ru: "Вертикальный фрезерный центр с ЧПУ", unit: "pcs", min: 35000, max: 120000, kg: 6000, moq: 1, attr: ["Table", "Стол"], variants: ["800×400 mm", "1000×500 mm", "1300×600 mm"].map(V), certs: ["CE", "ISO 9001"] },
  excavator: { hs: "8429", cat: "machinery", en: "Crawler excavator", ru: "Гусеничный экскаватор", unit: "pcs", min: 60000, max: 180000, kg: 22000, moq: 1, attr: ["Operating weight", "Масса"], variants: ["14 t", "21 t", "30 t", "36 t"].map(V), certs: ["CE", "EPA Tier 3"] },
  genset: { hs: "8502", cat: "machinery", en: "Diesel generator set", ru: "Дизельная электростанция", unit: "pcs", min: 8000, max: 40000, kg: 2500, moq: 1, attr: ["Power", "Мощность"], variants: [["100 kVA", "100 кВА"], ["250 kVA", "250 кВА"], ["500 kVA", "500 кВА"], ["1000 kVA", "1000 кВА"]], certs: ["CE", "ISO 8528"] },
  pump: { hs: "8413", cat: "machinery", en: "Centrifugal pump", ru: "Центробежный насос", unit: "pcs", min: 900, max: 6000, kg: 180, moq: 2, attr: ["Flow", "Подача"], variants: [["50 m³/h", "50 м³/ч"], ["100 m³/h", "100 м³/ч"], ["200 m³/h", "200 м³/ч"], ["400 m³/h", "400 м³/ч"]], certs: ["CE", "ISO 9906"] },
  motor: { hs: "8501", cat: "machinery", en: "Asynchronous electric motor", ru: "Асинхронный электродвигатель", unit: "pcs", min: 300, max: 4000, kg: 120, moq: 5, attr: ["Power", "Мощность"], variants: [["7.5 kW", "7,5 кВт"], ["22 kW", "22 кВт"], ["55 kW", "55 кВт"], ["110 kW", "110 кВт"]], certs: ["CE", "IE3"] },
  compressor: { hs: "8414", cat: "machinery", en: "Screw air compressor", ru: "Винтовой компрессор", unit: "pcs", min: 3000, max: 20000, kg: 900, moq: 1, attr: ["Capacity", "Производительность"], variants: [["3 m³/min", "3 м³/мин"], ["6 m³/min", "6 м³/мин"], ["12 m³/min", "12 м³/мин"]], certs: ["CE", "ISO 1217"] },
  forklift: { hs: "8427", cat: "machinery", en: "Diesel forklift", ru: "Дизельный вилочный погрузчик", unit: "pcs", min: 15000, max: 35000, kg: 4200, moq: 1, attr: ["Capacity", "Грузоподъёмность"], variants: ["3 t", "5 t", "7 t"].map(V), certs: ["CE", "ISO 3691"] },
  packer: { hs: "8422", cat: "machinery", en: "Packaging machine", ru: "Фасовочно-упаковочная машина", unit: "pcs", min: 12000, max: 50000, kg: 1500, moq: 1, attr: ["Type", "Тип"], variants: [["vertical form-fill-seal", "вертикальная"], ["flow-pack", "флоу-пак"], ["big-bag filler", "для биг-бэгов"]], certs: ["CE"] },
  transformer: { hs: "8504", cat: "machinery", en: "Power transformer", ru: "Силовой трансформатор", unit: "pcs", min: 20000, max: 90000, kg: 5000, moq: 1, attr: ["Rating", "Мощность"], variants: [["1000 kVA 10/0.4 kV", "1000 кВА 10/0,4 кВ"], ["2500 kVA 10/0.4 kV", "2500 кВА 10/0,4 кВ"], ["6300 kVA 35/10 kV", "6300 кВА 35/10 кВ"]], certs: ["IEC 60076", "ISO 9001"] },
  tractor: { hs: "8701", cat: "machinery", en: "Agricultural tractor", ru: "Трактор сельскохозяйственный", unit: "pcs", min: 25000, max: 90000, kg: 5500, moq: 1, attr: ["Power", "Мощность"], variants: [["82 hp", "82 л.с."], ["130 hp", "130 л.с."], ["300 hp", "300 л.с."]], certs: ["CE", "OECD tested"] },

  // Construction materials
  cement: { hs: "2523", cat: "construction", en: "Portland cement", ru: "Портландцемент", unit: "t", min: 55, max: 95, moq: 500, attr: ["Class", "Класс"], variants: [["CEM I 42.5R", "ЦЕМ I 42,5Б"], ["CEM II 32.5", "ЦЕМ II 32,5"], ["CEM I 52.5", "ЦЕМ I 52,5"]], certs: ["EN 197-1", "ГОСТ 31108"] },
  tiles: { hs: "6907", cat: "construction", en: "Porcelain tiles", ru: "Керамогранит", unit: "m2", min: 6, max: 18, kg: 22, moq: 1000, attr: ["Size", "Размер"], variants: [["60×60 matt", "60×60 матовый"], ["60×120 polished", "60×120 полированный"], ["30×60 structured", "30×60 структурный"], ["80×80 glazed", "80×80 глазурованный"]], certs: ["EN 14411", "CE"] },
  glass: { hs: "7005", cat: "construction", en: "Float glass", ru: "Флоат-стекло", unit: "m2", min: 4, max: 9, kg: 12.5, moq: 2000, attr: ["Thickness", "Толщина"], variants: [["4 mm clear", "4 мм прозрачное"], ["5 mm clear", "5 мм прозрачное"], ["6 mm tinted", "6 мм тонированное"]], certs: ["EN 572", "CE"] },
  gypsum: { hs: "6809", cat: "construction", en: "Gypsum board", ru: "Гипсокартон", unit: "pcs", min: 3, max: 6, kg: 25, moq: 2000, attr: ["Type", "Тип"], variants: [["12.5 mm standard", "12,5 мм стандарт"], ["12.5 mm moisture-resistant", "12,5 мм влагостойкий"], ["15 mm fire-resistant", "15 мм огнестойкий"]], certs: ["EN 520", "CE"] },
  rockwool: { hs: "6806", cat: "construction", en: "Stone wool insulation", ru: "Утеплитель из каменной ваты", unit: "m3", min: 45, max: 80, kg: 100, moq: 100, attr: ["Density", "Плотность"], variants: [["35 kg/m³", "35 кг/м³"], ["100 kg/m³", "100 кг/м³"], ["150 kg/m³", "150 кг/м³"]], certs: ["EN 13162", "CE"] },
  marble: { hs: "6802", cat: "construction", en: "Marble slabs", ru: "Мраморные слэбы", unit: "m2", min: 25, max: 90, kg: 55, moq: 300, attr: ["Finish", "Обработка"], variants: [["white polished 2 cm", "белый полированный 2 см"], ["beige honed 2 cm", "бежевый лощёный 2 см"], ["grey polished 3 cm", "серый полированный 3 см"]], certs: ["CE"] },
  plywood: { hs: "4412", cat: "construction", en: "Birch plywood", ru: "Фанера берёзовая", unit: "m3", min: 380, max: 650, kg: 650, moq: 20, attr: ["Size / grade", "Формат / сорт"], variants: [["1525×1525 18 mm B/BB", "1525×1525 18 мм B/BB"], ["2500×1250 12 mm BB/CP", "2500×1250 12 мм BB/CP"], ["film-faced 21 mm", "ламинированная 21 мм"]], certs: ["EN 636", "FSC", "CE"] },
  timber: { hs: "4407", cat: "construction", en: "Sawn timber", ru: "Пиломатериалы обрезные", unit: "m3", min: 180, max: 320, kg: 500, moq: 40, attr: ["Section", "Сечение"], variants: [["pine 50×150 mm", "сосна 50×150 мм"], ["spruce 47×100 mm", "ель 47×100 мм"], ["pine 25×100 mm", "сосна 25×100 мм"]], certs: ["FSC", "Phytosanitary"] },
  bricks: { hs: "6904", cat: "construction", en: "Clay facing bricks", ru: "Кирпич облицовочный", unit: "pallet", min: 180, max: 320, kg: 1200, moq: 20, attr: ["Colour", "Цвет"], variants: [["red", "красный"], ["buff", "соломенный"], ["brown", "коричневый"]], certs: ["EN 771-1", "CE"] },
  bitumen: { hs: "2713", cat: "construction", en: "Road bitumen", ru: "Битум дорожный", unit: "t", min: 380, max: 480, moq: 100, attr: ["Grade", "Марка"], variants: [["60/70", "60/70"], ["80/100", "80/100"]], certs: ["EN 12591", "SGS inspection"] },

  // Energy
  diesel: { hs: "2710", cat: "energy", en: "Diesel fuel EN590", ru: "Дизельное топливо ЕВРО-5", unit: "t", min: 650, max: 820, moq: 1000, attr: ["Sulphur", "Сера"], variants: [["10 ppm", "10 ppm"], ["50 ppm", "50 ppm"]], certs: ["EN 590", "SGS inspection"] },
  fueloil: { hs: "2710", cat: "energy", en: "Fuel oil", ru: "Мазут", unit: "t", min: 380, max: 480, moq: 2000, attr: ["Grade", "Марка"], variants: [["M100", "М100"], ["CST 380", "CST 380"]], certs: ["SGS inspection"] },
  lpg: { hs: "2711", cat: "energy", en: "LPG propane-butane", ru: "СУГ пропан-бутан", unit: "t", min: 450, max: 600, moq: 500, attr: ["Mix", "Смесь"], variants: [["PBT", "ПБТ"], ["propane 95%", "пропан 95%"]], certs: ["EN 589", "SGS inspection"] },
  jet: { hs: "2710", cat: "energy", en: "Jet fuel", ru: "Авиакеросин", unit: "t", min: 700, max: 850, moq: 1000, attr: ["Grade", "Марка"], variants: [["Jet A-1", "Jet A-1"], ["TS-1", "ТС-1"]], certs: ["ASTM D1655", "SGS inspection"] },
  coal: { hs: "2701", cat: "energy", en: "Thermal coal", ru: "Уголь энергетический", unit: "t", min: 80, max: 140, moq: 5000, attr: ["Calorific value", "Калорийность"], variants: [["NAR 5500 kcal", "NAR 5500 ккал"], ["NAR 6000 kcal", "NAR 6000 ккал"], ["GAR 4200 kcal", "GAR 4200 ккал"]], certs: ["SGS inspection"] },
  lng: { hs: "2711", cat: "energy", en: "LNG", ru: "СПГ", unit: "t", min: 450, max: 700, moq: 5000, attr: ["Delivery", "Поставка"], variants: [["spot cargo", "спотовый груз"], ["ISO tank", "ISO-танк"]], certs: ["SGS inspection"] },
  naphtha: { hs: "2710", cat: "energy", en: "Naphtha", ru: "Нафта", unit: "t", min: 550, max: 680, moq: 2000, attr: ["Type", "Тип"], variants: [["light", "лёгкая"], ["full range", "широкая фракция"]], certs: ["SGS inspection"] },
  baseoil: { hs: "2710", cat: "energy", en: "Base oil", ru: "Базовое масло", unit: "t", min: 800, max: 1100, moq: 20, attr: ["Group", "Группа"], variants: [["SN150 Group I", "SN150 группа I"], ["SN500 Group I", "SN500 группа I"], ["Group II 150N", "группа II 150N"]], certs: ["ISO 9001"] },
  petcoke: { hs: "2713", cat: "energy", en: "Petroleum coke", ru: "Нефтяной кокс", unit: "t", min: 120, max: 220, moq: 2000, attr: ["Sulphur", "Сера"], variants: [["S < 3%", "S < 3%"], ["S < 6%", "S < 6%"]], certs: ["SGS inspection"] },
  pellets: { hs: "4401", cat: "energy", en: "Wood pellets", ru: "Древесные пеллеты", unit: "t", min: 150, max: 230, moq: 100, attr: ["Grade", "Класс"], variants: [["ENplus A1 6 mm", "ENplus A1 6 мм"], ["industrial 8 mm", "индустриальные 8 мм"]], certs: ["ENplus", "FSC"] },

  // Agro and food
  wheat: { hs: "1001", cat: "agro", en: "Milling wheat", ru: "Пшеница продовольственная", unit: "t", min: 200, max: 260, moq: 1000, attr: ["Protein", "Протеин"], variants: [["12.5% class 3", "12,5% 3 класс"], ["11.5% class 4", "11,5% 4 класс"], ["13.5% class 2", "13,5% 2 класс"]], certs: ["Phytosanitary", "SGS inspection"] },
  barley: { hs: "1003", cat: "agro", en: "Feed barley", ru: "Ячмень фуражный", unit: "t", min: 170, max: 220, moq: 1000, attr: ["Test weight", "Натура"], variants: [["62 kg/hl", "62 кг/гл"], ["64 kg/hl", "64 кг/гл"]], certs: ["Phytosanitary"] },
  corn: { hs: "1005", cat: "agro", en: "Yellow corn", ru: "Кукуруза жёлтая", unit: "t", min: 180, max: 240, moq: 1000, attr: ["Moisture", "Влажность"], variants: [["14% max", "до 14%"], ["15% max", "до 15%"]], certs: ["Phytosanitary", "non-GMO"] },
  soymeal: { hs: "2304", cat: "agro", en: "Soybean meal", ru: "Соевый шрот", unit: "t", min: 380, max: 480, moq: 500, attr: ["Protein", "Протеин"], variants: [["46%", "46%"], ["48%", "48%"]], certs: ["GMP+", "Phytosanitary"] },
  sunoil: { hs: "1512", cat: "agro", en: "Refined sunflower oil", ru: "Подсолнечное масло рафинированное", unit: "t", min: 900, max: 1150, moq: 100, attr: ["Packing", "Фасовка"], variants: [["flexitank", "флексибак"], ["1 L PET bottles", "ПЭТ 1 л"], ["5 L PET bottles", "ПЭТ 5 л"]], certs: ["Halal", "ISO 22000"] },
  sugar: { hs: "1701", cat: "agro", en: "White sugar", ru: "Сахар белый", unit: "t", min: 450, max: 560, moq: 500, attr: ["Grade", "Сорт"], variants: [["ICUMSA 45", "ICUMSA 45"], ["ICUMSA 100", "ICUMSA 100"]], certs: ["Halal", "SGS inspection"] },
  rice: { hs: "1006", cat: "agro", en: "Rice", ru: "Рис", unit: "t", min: 380, max: 900, moq: 100, attr: ["Variety", "Сорт"], variants: [["long grain 5% broken", "длиннозёрный 5% дробл."], ["jasmine", "жасмин"], ["parboiled", "пропаренный"], ["basmati 1121", "басмати 1121"]], certs: ["Phytosanitary", "ISO 22000"] },
  coffee: { hs: "0901", cat: "agro", en: "Green coffee beans", ru: "Кофе зелёный в зёрнах", unit: "t", min: 3500, max: 6500, moq: 19, attr: ["Variety", "Сорт"], variants: [["Robusta grade 1 S18", "робуста 1 сорт S18"], ["Arabica washed", "арабика мытая"], ["Arabica natural", "арабика натуральная"]], certs: ["Rainforest Alliance", "Phytosanitary"] },
  palm: { hs: "1511", cat: "agro", en: "Palm oil", ru: "Пальмовое масло", unit: "t", min: 850, max: 1050, moq: 500, attr: ["Type", "Тип"], variants: [["RBD olein CP10", "RBD олеин CP10"], ["RBD stearin", "RBD стеарин"], ["crude CPO", "сырое CPO"]], certs: ["RSPO", "Halal"] },
  chicken: { hs: "0207", cat: "agro", en: "Frozen chicken", ru: "Курица замороженная", unit: "t", min: 1600, max: 2300, moq: 25, attr: ["Cut", "Разделка"], variants: [["leg quarters", "окорочка"], ["breast fillet", "филе грудки"], ["wings", "крылья"], ["whole griller", "тушка"]], certs: ["Halal", "Veterinary certificate"] },
  apples: { hs: "0808", cat: "agro", en: "Fresh apples", ru: "Яблоки свежие", unit: "t", min: 500, max: 900, moq: 20, attr: ["Variety", "Сорт"], variants: [["Golden Delicious", "Голден Делишес"], ["Gala", "Гала"], ["Granny Smith", "Гренни Смит"]], certs: ["GlobalGAP", "Phytosanitary"] },
  olive: { hs: "1509", cat: "agro", en: "Extra virgin olive oil", ru: "Оливковое масло Extra Virgin", unit: "t", min: 4500, max: 8000, moq: 5, attr: ["Packing", "Фасовка"], variants: [["bulk IBC", "наливом IBC"], ["1 L tins", "жесть 1 л"], ["0.5 L glass", "стекло 0,5 л"]], certs: ["IOC", "ISO 22000"] },
  butter: { hs: "0405", cat: "agro", en: "Butter 82% fat", ru: "Сливочное масло 82%", unit: "t", min: 5500, max: 7500, moq: 10, attr: ["Packing", "Фасовка"], variants: [["25 kg blocks", "монолит 25 кг"], ["250 g packs", "пачки 250 г"]], certs: ["Veterinary certificate", "ISO 22000"] },
  milkpowder: { hs: "0402", cat: "agro", en: "Milk powder", ru: "Сухое молоко", unit: "t", min: 2800, max: 4200, moq: 10, attr: ["Type", "Тип"], variants: [["skimmed 1.5%", "обезжиренное 1,5%"], ["whole 26%", "цельное 26%"], ["whey powder", "сухая сыворотка"]], certs: ["Veterinary certificate", "Halal"] },
  salmon: { hs: "0303", cat: "agro", en: "Frozen salmon", ru: "Лосось замороженный", unit: "t", min: 6000, max: 9500, moq: 5, attr: ["Cut", "Разделка"], variants: [["HOG 3–4 kg", "ПБГ 3–4 кг"], ["fillet trim D", "филе trim D"], ["HOG 5–6 kg", "ПБГ 5–6 кг"]], certs: ["ASC", "Veterinary certificate"] },
  cocoa: { hs: "1801", cat: "agro", en: "Cocoa beans", ru: "Какао-бобы", unit: "t", min: 6000, max: 9000, moq: 10, attr: ["Grade", "Сорт"], variants: [["grade I fermented", "1 сорт ферментированные"]], certs: ["Rainforest Alliance"] },
  cashew: { hs: "0801", cat: "agro", en: "Cashew kernels", ru: "Орехи кешью", unit: "t", min: 6000, max: 8500, moq: 5, attr: ["Grade", "Калибр"], variants: ["W240", "W320", "WS"].map(V), certs: ["HACCP", "Phytosanitary"] },
  dates: { hs: "0804", cat: "agro", en: "Dates", ru: "Финики", unit: "t", min: 1200, max: 3000, moq: 5, attr: ["Variety", "Сорт"], variants: [["Medjool", "Меджул"], ["Sukkari", "Суккари"], ["Khalas", "Халас"]], certs: ["Halal", "Phytosanitary"] },
  hazelnut: { hs: "0802", cat: "agro", en: "Hazelnut kernels", ru: "Фундук очищенный", unit: "t", min: 5500, max: 8000, moq: 5, attr: ["Calibre", "Калибр"], variants: [["11–13 mm", "11–13 мм"], ["13–15 mm", "13–15 мм"]], certs: ["HACCP", "Phytosanitary"] },
  tea: { hs: "0902", cat: "agro", en: "Black tea", ru: "Чай чёрный", unit: "t", min: 2200, max: 4500, moq: 5, attr: ["Grade", "Сорт"], variants: [["CTC BP1", "CTC BP1"], ["OPA leaf", "OPA листовой"], ["BOP", "BOP"]], certs: ["Rainforest Alliance", "ISO 22000"] },
  beef: { hs: "0202", cat: "agro", en: "Frozen beef", ru: "Говядина замороженная", unit: "t", min: 4500, max: 7000, moq: 20, attr: ["Cut", "Отруб"], variants: [["forequarter", "передняя четвертина"], ["striploin", "стриплойн"], ["trimmings 80CL", "тримминг 80CL"]], certs: ["Halal", "Veterinary certificate"] },

  // Textiles
  yarn: { hs: "5205", cat: "textiles", en: "Cotton yarn", ru: "Хлопковая пряжа", unit: "t", min: 2500, max: 3600, moq: 5, attr: ["Count", "Номер"], variants: [["Ne 20/1 OE", "Ne 20/1 пневмо"], ["Ne 30/1 combed", "Ne 30/1 гребенная"], ["Ne 40/1 compact", "Ne 40/1 компакт"]], certs: ["OEKO-TEX", "BCI"] },
  denim: { hs: "5209", cat: "textiles", en: "Denim fabric", ru: "Джинсовая ткань", unit: "m", min: 2.5, max: 5, kg: 0.45, moq: 3000, attr: ["Weight", "Плотность"], variants: [["10 oz stretch", "10 oz стрейч"], ["12 oz rigid", "12 oz жёсткая"], ["14 oz selvedge", "14 oz селвидж"]], certs: ["OEKO-TEX"] },
  polyester: { hs: "5407", cat: "textiles", en: "Polyester fabric", ru: "Полиэфирная ткань", unit: "m", min: 0.8, max: 2, kg: 0.2, moq: 5000, attr: ["Type", "Тип"], variants: [["oxford 600D PU", "оксфорд 600D ПУ"], ["taffeta 190T", "тафта 190T"], ["microfibre", "микрофибра"]], certs: ["OEKO-TEX"] },
  workwear: { hs: "6203", cat: "textiles", en: "Work overalls", ru: "Спецодежда (комбинезон)", unit: "pcs", min: 8, max: 25, kg: 1, moq: 500, attr: ["Fabric", "Ткань"], variants: [["twill 65/35 240 g", "смесовая 65/35 240 г"], ["cotton 100% 280 g", "хлопок 100% 280 г"], ["hi-vis", "сигнальная"]], certs: ["EN ISO 13688", "CE"] },
  towels: { hs: "6302", cat: "textiles", en: "Terry towels", ru: "Махровые полотенца", unit: "pcs", min: 1.5, max: 5, kg: 0.5, moq: 2000, attr: ["Size", "Размер"], variants: [["50×90 500 g/m²", "50×90 500 г/м²"], ["70×140 500 g/m²", "70×140 500 г/м²"], ["hotel white 600 g/m²", "отельные белые 600 г/м²"]], certs: ["OEKO-TEX"] },
  bedlinen: { hs: "6302", cat: "textiles", en: "Bed linen set", ru: "Комплект постельного белья", unit: "set", min: 10, max: 30, kg: 1.5, moq: 500, attr: ["Fabric", "Ткань"], variants: [["percale", "перкаль"], ["satin", "сатин"], ["calico", "бязь"]], certs: ["OEKO-TEX"] },
  rawcotton: { hs: "5201", cat: "textiles", en: "Raw cotton fibre", ru: "Хлопковое волокно", unit: "t", min: 1600, max: 2100, moq: 20, attr: ["Staple", "Штапель"], variants: [["1-1/8 inch", "1-1/8 дюйма"], ["1-3/32 inch", "1-3/32 дюйма"]], certs: ["BCI", "Phytosanitary"] },
  tshirts: { hs: "6109", cat: "textiles", en: "Cotton T-shirts", ru: "Футболки хлопковые", unit: "pcs", min: 1.8, max: 5, kg: 0.2, moq: 1000, attr: ["Fabric", "Полотно"], variants: [["single jersey 160 g", "кулирка 160 г"], ["single jersey 180 g", "кулирка 180 г"], ["pique polo", "поло пике"]], certs: ["OEKO-TEX", "BSCI"] },
  nonwoven: { hs: "5603", cat: "textiles", en: "PP spunbond nonwoven", ru: "Нетканое полотно спанбонд", unit: "t", min: 1800, max: 2600, moq: 5, attr: ["Density", "Плотность"], variants: [["17 g/m²", "17 г/м²"], ["40 g/m²", "40 г/м²"], ["80 g/m²", "80 г/м²"]], certs: ["OEKO-TEX", "ISO 9001"] },

  // Auto components
  tyres: { hs: "4011", cat: "auto", en: "Truck tyres", ru: "Грузовые шины", unit: "pcs", min: 180, max: 420, kg: 60, moq: 50, attr: ["Size", "Размер"], variants: ["315/80 R22.5", "385/65 R22.5", "295/80 R22.5", "12.00 R20"].map(V), certs: ["ECE R54", "DOT"] },
  brakes: { hs: "8708", cat: "auto", en: "Brake pads", ru: "Тормозные колодки", unit: "set", min: 8, max: 30, kg: 2, moq: 200, attr: ["Application", "Применение"], variants: [["passenger car", "легковые"], ["truck WVA 29087", "грузовые WVA 29087"], ["bus", "автобусные"]], certs: ["ECE R90", "ISO/TS 16949"] },
  battery: { hs: "8507", cat: "auto", en: "Starter battery", ru: "Аккумулятор стартерный", unit: "pcs", min: 45, max: 160, kg: 18, moq: 100, attr: ["Capacity", "Ёмкость"], variants: [["60 Ah", "60 А·ч"], ["100 Ah", "100 А·ч"], ["190 Ah truck", "190 А·ч грузовой"]], certs: ["EN 50342", "CE"] },
  shocks: { hs: "8708", cat: "auto", en: "Shock absorbers", ru: "Амортизаторы", unit: "pcs", min: 15, max: 60, kg: 3, moq: 200, attr: ["Type", "Тип"], variants: [["gas, passenger", "газовые, легковые"], ["oil, truck cab", "масляные, кабина"]], certs: ["ISO/TS 16949"] },
  wheels: { hs: "8708", cat: "auto", en: "Steel truck wheels", ru: "Диски колёсные грузовые", unit: "pcs", min: 50, max: 160, kg: 35, moq: 100, attr: ["Size", "Размер"], variants: ["22.5×9.00", "22.5×11.75", "17.5×6.75"].map(V), certs: ["ECE R124", "ISO 9001"] },
  filters: { hs: "8421", cat: "auto", en: "Oil and fuel filters", ru: "Фильтры масляные и топливные", unit: "pcs", min: 2, max: 12, kg: 0.5, moq: 1000, attr: ["Type", "Тип"], variants: [["spin-on oil", "масляный навинчиваемый"], ["fuel separator", "топливный сепаратор"], ["air panel", "воздушный панельный"]], certs: ["ISO/TS 16949"] },
  springs: { hs: "7320", cat: "auto", en: "Leaf springs", ru: "Рессоры листовые", unit: "pcs", min: 40, max: 150, kg: 35, moq: 50, attr: ["Application", "Применение"], variants: [["trailer, 10 leaves", "полуприцеп, 10 листов"], ["truck front", "грузовик передняя"]], certs: ["ISO 9001"] },
  headlights: { hs: "8512", cat: "auto", en: "LED headlights", ru: "Светодиодные фары", unit: "pcs", min: 25, max: 120, kg: 2.5, moq: 100, attr: ["Type", "Тип"], variants: [["truck combination", "грузовая комбинированная"], ["work light 48 W", "рабочая 48 Вт"]], certs: ["ECE R112", "E-mark"] },
  bearings: { hs: "8482", cat: "auto", en: "Wheel hub bearings", ru: "Подшипники ступицы", unit: "pcs", min: 6, max: 45, kg: 1.2, moq: 500, attr: ["Series", "Серия"], variants: ["6205-2RS", "30210", "33213", "HUB unit gen 2"].map(V), certs: ["ISO 9001", "ISO/TS 16949"] },
};

const NOUN: Record<Cat, [string, string][]> = {
  metals: [["Steel", "Сталь"], ["Metals", "Металл"], ["Metallurgical", "Металлургия"]],
  chemicals: [["Chemicals", "Химпром"], ["Polymers", "Полимер"], ["Fertilizers", "Агрохим"]],
  machinery: [["Machinery", "Машзавод"], ["Engineering", "Инжиниринг"], ["Industrial Equipment", "Промоборудование"]],
  construction: [["Building Materials", "Стройматериалы"], ["Construction Supply", "СтройСнаб"], ["Timber", "Лес"]],
  energy: [["Energy", "Энерго"], ["Petroleum Trading", "Нефтетрейд"], ["Fuel", "Топливо"]],
  agro: [["Agro", "Агро"], ["Foods", "Продукт"], ["Farms", "Хозяйство"]],
  textiles: [["Textile", "Текстиль"], ["Mills", "Ткани"], ["Garments", "Швейная фабрика"]],
  auto: [["Auto Parts", "Автокомпонент"], ["Motor Components", "Автодеталь"], ["Truck Parts", "Грузодеталь"]],
};

/** Countries from the statbase.ru trade-balance list, with company count, cities, name roots and typical export goods. */
const COUNTRIES: { code: string; n: number; cities: string[]; currency?: string; suffix: string; roots: string[]; goods: string[] }[] = [
  { code: "CN", n: 9, cities: ["Shanghai", "Ningbo", "Guangzhou", "Shenzhen", "Beijing", "Urumqi"], suffix: "Co., Ltd.", roots: ["Jiangnan", "Huaxia", "Pearl River", "Donghai", "Changjiang", "Tianshan", "Zhongyuan", "Bohai", "Lingnan"], goods: ["hrc", "rebar", "galv", "pvc", "pp", "lathe", "mill", "excavator", "genset", "motor", "compressor", "forklift", "polyester", "tshirts", "towels", "tyres", "battery", "bearings", "headlights", "glass", "tiles", "tio2", "nonwoven", "stainless"] },
  { code: "IE", n: 1, cities: ["Dublin"], currency: "EUR", suffix: "Ltd", roots: ["Shannon"], goods: ["butter", "milkpowder", "beef"] },
  { code: "SG", n: 1, cities: ["Singapore"], suffix: "Pte. Ltd.", roots: ["Merlion"], goods: ["baseoil", "jet", "naphtha", "pp", "hdpe"] },
  { code: "NL", n: 1, cities: ["Rotterdam"], currency: "EUR", suffix: "B.V.", roots: ["Maas", "Delta"], goods: ["butter", "milkpowder", "diesel", "naphtha", "hdpe", "caustic"] },
  { code: "AE", n: 1, cities: ["Dubai", "Abu Dhabi"], suffix: "FZE", roots: ["Gulf Crest", "Al Noor"], goods: ["alu", "diesel", "fueloil", "lpg", "bitumen", "dates", "rebar"] },
  { code: "DE", n: 5, cities: ["Hamburg", "Munich", "Berlin"], currency: "EUR", suffix: "GmbH", roots: ["Rhein", "Elbe", "Schwarzwald", "Hanse", "Weser"], goods: ["lathe", "mill", "pump", "compressor", "transformer", "packer", "brakes", "shocks", "filters", "bearings", "caustic", "tio2", "pellets"] },
  { code: "KR", n: 3, cities: ["Busan", "Seoul"], suffix: "Co., Ltd.", roots: ["Hanbit", "Daehan", "Seorak"], goods: ["crc", "galv", "stainless", "tyres", "battery", "headlights", "excavator", "pp", "pet"] },
  { code: "CH", n: 1, cities: ["Zurich"], currency: "EUR", suffix: "AG", roots: ["Alpina"], goods: ["pump", "packer", "motor"] },
  { code: "ES", n: 3, cities: ["Valencia", "Madrid"], currency: "EUR", suffix: "S.L.", roots: ["Levante", "Iberia", "Castilla"], goods: ["tiles", "olive", "apples", "marble", "brakes", "wheels"] },
  { code: "RU", n: 7, cities: ["Moscow", "Saint Petersburg", "Novorossiysk", "Yekaterinburg", "Krasnodar", "Kazan", "Novosibirsk"], currency: "RUB", suffix: "ООО", roots: ["Волга", "Урал", "Балтика", "Кубань", "Сибирь", "Кама", "Ладога"], goods: ["wheat", "barley", "sunoil", "diesel", "fueloil", "coal", "urea", "an", "potash", "hrc", "rebar", "pipe", "alu", "plywood", "timber", "pellets", "methanol"] },
  { code: "NO", n: 1, cities: ["Oslo"], currency: "EUR", suffix: "AS", roots: ["Fjord"], goods: ["salmon", "alu"] },
  { code: "IT", n: 3, cities: ["Milan", "Genoa"], currency: "EUR", suffix: "S.p.A.", roots: ["Lombarda", "Tirrena", "Appennino"], goods: ["packer", "pump", "olive", "marble", "tiles", "denim", "stainless"] },
  { code: "QA", n: 1, cities: ["Doha"], suffix: "W.L.L.", roots: ["Al Dafna"], goods: ["lng", "urea", "methanol"] },
  { code: "DK", n: 1, cities: ["Copenhagen"], currency: "EUR", suffix: "A/S", roots: ["Nordsø"], goods: ["butter", "milkpowder", "pump"] },
  { code: "VN", n: 2, cities: ["Ho Chi Minh City"], suffix: "JSC", roots: ["Mekong", "Saigon Delta"], goods: ["coffee", "cashew", "rice", "tshirts", "denim", "towels", "workwear"] },
  { code: "ID", n: 2, cities: ["Jakarta"], suffix: "PT", roots: ["Nusantara", "Borneo"], goods: ["coal", "palm", "cocoa", "coffee", "tyres"] },
  { code: "PL", n: 2, cities: ["Warsaw"], currency: "EUR", suffix: "Sp. z o.o.", roots: ["Wisła", "Mazowsze"], goods: ["apples", "plywood", "timber", "battery", "brakes", "beam"] },
  { code: "PE", n: 1, cities: ["Callao"], suffix: "S.A.C.", roots: ["Andina"], goods: ["copper"] },
  { code: "MY", n: 2, cities: ["Kuala Lumpur"], suffix: "Sdn. Bhd.", roots: ["Semenanjung", "Klang Valley"], goods: ["palm", "hdpe", "pp", "lng"] },
  { code: "CZ", n: 1, cities: ["Prague"], currency: "EUR", suffix: "s.r.o.", roots: ["Vltava"], goods: ["lathe", "compressor", "bearings"] },
  { code: "TH", n: 2, cities: ["Bangkok"], suffix: "Co., Ltd.", roots: ["Chao Phraya", "Siam"], goods: ["rice", "sugar", "chicken", "shocks", "tyres"] },
  { code: "SA", n: 2, cities: ["Jeddah", "Riyadh"], suffix: "Co.", roots: ["Najd", "Red Sea"], goods: ["hdpe", "pp", "methanol", "urea", "lpg", "dates"] },
  { code: "SE", n: 1, cities: ["Gothenburg"], currency: "EUR", suffix: "AB", roots: ["Norrland"], goods: ["timber", "pellets", "bearings"] },
  { code: "OM", n: 1, cities: ["Sohar"], suffix: "LLC", roots: ["Batinah"], goods: ["urea", "methanol", "diesel"] },
  { code: "KW", n: 1, cities: ["Kuwait City"], suffix: "K.S.C.", roots: ["Al Ahmadi"], goods: ["fueloil", "jet", "petcoke"] },
  { code: "CL", n: 1, cities: ["Valparaíso"], suffix: "S.A.", roots: ["Atacama"], goods: ["copper", "apples"] },
  { code: "IL", n: 1, cities: ["Haifa"], suffix: "Ltd", roots: ["Carmel"], goods: ["potash", "pump"] },
  { code: "AT", n: 1, cities: ["Vienna"], currency: "EUR", suffix: "GmbH", roots: ["Donau"], goods: ["crc", "pellets", "transformer"] },
  { code: "HU", n: 1, cities: ["Budapest"], currency: "EUR", suffix: "Kft.", roots: ["Pannonia"], goods: ["tyres", "bearings", "corn"] },
  { code: "KZ", n: 2, cities: ["Almaty", "Kostanay"], suffix: "ТОО", roots: ["Сарыарка", "Тобол"], goods: ["wheat", "barley", "copper", "coal", "alu"] },
  { code: "BR", n: 2, cities: ["Santos", "São Paulo"], suffix: "Ltda.", roots: ["Paraná", "Cerrado"], goods: ["sugar", "coffee", "soymeal", "corn", "chicken", "beef", "pellets"] },
  { code: "ZA", n: 1, cities: ["Durban"], suffix: "(Pty) Ltd", roots: ["Highveld"], goods: ["coal", "apples", "stainless"] },
  { code: "PT", n: 1, cities: ["Lisbon"], currency: "EUR", suffix: "Lda.", roots: ["Tejo"], goods: ["towels", "bedlinen", "olive", "marble"] },
  { code: "TR", n: 6, cities: ["Istanbul", "Iskenderun", "Izmir", "Mersin", "Ankara"], suffix: "A.Ş.", roots: ["Anadolu", "Ege", "Marmara", "Toros", "Karadeniz", "Kapadokya"], goods: ["rebar", "hrc", "wirerod", "pipe", "denim", "towels", "bedlinen", "tshirts", "tiles", "marble", "cement", "hazelnut", "apples", "wheels", "springs", "brakes"] },
  { code: "AZ", n: 1, cities: ["Baku"], suffix: "LLC", roots: ["Xəzər"], goods: ["diesel", "urea", "hazelnut"] },
  { code: "AU", n: 1, cities: ["Sydney"], suffix: "Pty Ltd", roots: ["Southern Cross"], goods: ["coal", "beef", "barley"] },
  { code: "AR", n: 1, cities: ["Buenos Aires"], suffix: "S.A.", roots: ["Pampa"], goods: ["soymeal", "corn", "beef", "sunoil"] },
  { code: "FI", n: 1, cities: ["Helsinki"], currency: "EUR", suffix: "Oy", roots: ["Saimaa"], goods: ["plywood", "timber", "stainless"] },
  { code: "UZ", n: 1, cities: ["Tashkent"], suffix: "LLC", roots: ["Fergana"], goods: ["rawcotton", "yarn", "workwear"] },
  { code: "BY", n: 1, cities: ["Minsk"], currency: "RUB", suffix: "ОАО", roots: ["Неман"], goods: ["tractor", "potash", "tyres", "milkpowder"] },
  { code: "FR", n: 1, cities: ["Marseille", "Paris"], currency: "EUR", suffix: "SAS", roots: ["Provence", "Loire"], goods: ["wheat", "barley", "milkpowder", "genset"] },
  { code: "MX", n: 1, cities: ["Mexico City"], suffix: "S.A. de C.V.", roots: ["Bajío"], goods: ["headlights", "shocks", "filters"] },
  { code: "BE", n: 1, cities: ["Antwerp"], currency: "EUR", suffix: "NV", roots: ["Schelde"], goods: ["caustic", "pp", "glass"] },
  { code: "MA", n: 1, cities: ["Casablanca"], suffix: "SARL", roots: ["Atlas"], goods: ["dap", "olive"] },
  { code: "EG", n: 1, cities: ["Alexandria", "Cairo"], suffix: "S.A.E.", roots: ["Nile Valley"], goods: ["urea", "yarn", "rice", "cement"] },
  { code: "JP", n: 2, cities: ["Tokyo"], suffix: "K.K.", roots: ["Kanto", "Setouchi"], goods: ["mill", "lathe", "bearings", "excavator", "tyres"] },
  { code: "BD", n: 1, cities: ["Chittagong"], suffix: "Ltd", roots: ["Padma"], goods: ["tshirts", "denim", "workwear"] },
  { code: "PK", n: 1, cities: ["Karachi"], suffix: "(Pvt.) Ltd", roots: ["Indus"], goods: ["towels", "bedlinen", "yarn", "rice"] },
  { code: "GB", n: 1, cities: ["London"], suffix: "Ltd", roots: ["Pennine"], goods: ["pump", "genset", "baseoil"] },
  { code: "IN", n: 5, cities: ["Mumbai", "Chennai", "Surat", "New Delhi"], currency: "USD", suffix: "Pvt. Ltd.", roots: ["Deccan", "Malabar", "Narmada", "Konkan", "Ganga"], goods: ["yarn", "denim", "tshirts", "bedlinen", "rice", "tea", "sugar", "rebar", "stainless", "pet", "caustic", "brakes", "springs", "battery", "pump"] },
  { code: "US", n: 4, cities: ["Houston", "New York", "Los Angeles"], suffix: "Inc.", roots: ["Great Plains", "Gulf Coast", "Pacific Ridge", "Appalachian"], goods: ["corn", "soymeal", "beef", "lng", "lpg", "naphtha", "hdpe", "excavator", "genset", "transformer", "pellets"] },
  { code: "CA", n: 1, cities: ["Toronto"], suffix: "Inc.", roots: ["Laurentian"], goods: ["potash", "wheat", "timber"] },
  { code: "RO", n: 1, cities: ["Constanța"], currency: "EUR", suffix: "S.R.L.", roots: ["Dobrogea"], goods: ["wheat", "corn", "pipe"] },
  { code: "GR", n: 1, cities: ["Piraeus"], currency: "EUR", suffix: "S.A.", roots: ["Aegean"], goods: ["olive", "marble", "alu"] },
  { code: "PH", n: 1, cities: ["Manila"], suffix: "Inc.", roots: ["Luzon"], goods: ["sugar", "cashew"] },
];

// Small deterministic random generator, so every demo database gets the same catalog.
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PAYMENTS = ["SAFE_DEAL", "BANK_TRANSFER", "LC", "DEFERRED", "CARD_ON_DELIVERY"];
const SEA_TERMS: Incoterm[] = ["FOB", "CFR", "CIF"];
const LAND_TERMS: Incoterm[] = ["EXW", "FCA", "DAP"];

function slugify(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").replace(/[\s_]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}

function round(v: number) {
  if (v >= 1000) return Math.round(v / 5) * 5;
  if (v >= 100) return Math.round(v);
  if (v >= 10) return Math.round(v * 10) / 10;
  return Math.round(v * 100) / 100;
}

/**
 * Stowage factor, m³ per tonne of cargo as shipped (packing included): dense steel takes little room,
 * machines in crates and textiles a lot. It decides whether a lot pays by weight or by volume.
 */
const M3_PER_T: Record<Cat, number> = { metals: 0.3, chemicals: 1.6, machinery: 3, construction: 0.9, energy: 1.25, agro: 1.5, textiles: 3.5, auto: 4 };
const M3_PER_T_TPL: Record<string, number> = {
  alu: 0.5, copper: 0.15, methanol: 1.27, urea: 1.4, caustic: 1.0, excavator: 2.5, gypsum: 1.3, tiles: 0.55, glass: 0.45, marble: 0.4, bricks: 0.6,
  bitumen: 1.0, lpg: 1.9, lng: 2.2, coal: 1.25, pellets: 1.6, petcoke: 1.4, wheat: 1.3, barley: 1.45, corn: 1.4, sunoil: 1.15, palm: 1.15, olive: 1.2,
  sugar: 1.3, coffee: 1.8, chicken: 2.2, beef: 2.0, salmon: 2.0, apples: 2.5, tea: 3.0, milkpowder: 2.0, butter: 1.6, rawcotton: 2.5, yarn: 3.0,
};

/** Volume of one unit, m³ (null for pieces without weight). */
function unitVolume(key: string, tpl: Tpl): number | null {
  if (tpl.unit === "m3") return 1;
  const kg = tpl.kg ?? (tpl.unit === "t" ? 1000 : tpl.unit === "kg" ? 1 : null);
  if (kg == null) return null;
  return Math.round((kg / 1000) * (M3_PER_T_TPL[key] ?? M3_PER_T[tpl.cat]) * 10000) / 10000;
}

/** One-off for catalogs created before volumes existed: fills the unit volume of demo products from their template. */
export async function applyDemoVolumes(db: PrismaClient) {
  const list = await db.product.findMany({ where: { unitVolumeM3: null, company: { regScheme: "DEMO" } }, select: { id: true, name: true } });
  if (!list.length) return 0;
  const tpls = Object.entries(TEMPLATES).sort((a, b) => b[1].en.length - a[1].en.length);
  let n = 0;
  for (const p of list) {
    const en = (p.name as { en?: string })?.en ?? "";
    const hit = tpls.find(([, t]) => en.startsWith(`${t.en} `));
    const v = hit ? unitVolume(hit[0], hit[1]) : null;
    if (v == null) continue;
    await db.product.update({ where: { id: p.id }, data: { unitVolumeM3: new Prisma.Decimal(v) } });
    n++;
  }
  return n;
}

/** Stable pseudo-random number 0…1 from a string (same product, same numbers on every deploy). */
function unit01(id: string, salt: number) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/**
 * One-off for existing data: HS code from the "HS / ТН ВЭД" attribute for every product, and for demo products
 * a production capacity per month (tens to hundreds of minimum orders), how far it can grow and in how many days.
 */
export async function applyDemoCapacity(db: PrismaClient) {
  const list = await db.product.findMany({
    where: { OR: [{ hsCode: null }, { capacityMonth: null, company: { regScheme: "DEMO" } }] },
    select: { id: true, hsCode: true, attributes: true, moq: true, capacityMonth: true, company: { select: { regScheme: true } } },
  });
  let n = 0;
  for (const p of list) {
    const data: Prisma.ProductUpdateInput = {};
    if (!p.hsCode && Array.isArray(p.attributes)) {
      const hs = (p.attributes as { key?: string; value?: string }[]).find((a) => /HS|ТН ВЭД/i.test(a.key ?? ""))?.value?.replace(/\D/g, "");
      if (hs && hs.length >= 4) data.hsCode = hs.slice(0, 10);
    }
    if (p.capacityMonth == null && p.company.regScheme === "DEMO") {
      const moq = Number(p.moq) || 1;
      const month = Math.round(moq * (8 + unit01(p.id, 1) * 192));
      data.capacityMonth = new Prisma.Decimal(month);
      data.capacityMaxMonth = new Prisma.Decimal(Math.round(month * (1.2 + unit01(p.id, 2) * 1.8)));
      data.capacityRampDays = 30 + Math.round(unit01(p.id, 3) * 5) * 30;
    }
    if (Object.keys(data).length) {
      await db.product.update({ where: { id: p.id }, data });
      n++;
    }
  }
  return n;
}

export const DEMO_COMPANIES = COUNTRIES.reduce((n, c) => n + c.n, 0);

export async function applyDemoCatalog(db: PrismaClient, perCompany = 10) {
  if (await db.company.count({ where: { regScheme: "DEMO" } })) return false;
  const cats = new Map((await db.category.findMany()).map((c) => [c.slug, c.id]));
  if (cats.size === 0) return false;
  const rates = Object.fromEntries((await db.currencyRate.findMany()).map((r) => [r.quote, Number(r.perUsd)]));
  const rand = rng(20261216);
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const between = (a: number, b: number) => a + (b - a) * rand();
  const now = Date.now();
  let products = 0;

  for (const country of COUNTRIES) {
    const goods = country.goods.filter((g) => TEMPLATES[g]);
    for (let i = 0; i < country.n; i++) {
      // Each company specialises in one industry of the country's export list, the companies taking turns.
      const kinds = [...new Set(goods.map((g) => TEMPLATES[g].cat))];
      const kind = kinds[i % kinds.length];
      const sameKind = goods.filter((g) => TEMPLATES[g].cat === kind);
      const shift = Math.floor(i / kinds.length);
      const own = sameKind.map((_, k) => sameKind[(k + shift) % sameKind.length]).slice(0, 4);
      // Too few variants for a full range: add related goods of the same kind.
      const room = () => own.reduce((n, g) => n + TEMPLATES[g].variants.length * 2, 0);
      for (const g of Object.keys(TEMPLATES)) {
        if (room() >= perCompany) break;
        if (!own.includes(g) && TEMPLATES[g].cat === TEMPLATES[own[0]].cat) own.push(g);
      }
      const main = TEMPLATES[own[0]].cat;
      const [nounEn, nounRu] = pick(NOUN[main]);
      const root = country.roots[i % country.roots.length];
      const cyr = /[а-яё]/i.test(root);
      const name = cyr ? `${country.suffix} «${root} ${nounRu}»` : `${root} ${nounEn} ${country.suffix}`;
      const hub = country.cities[i % country.cities.length];
      // Russian-language companies keep their city in Russian, as on the old site.
      const city = (cyr && CITIES.find((c) => c.country === country.code && c.en === hub)?.ru) || hub;
      const currency = country.currency ?? (country.code === "CN" && i % 3 === 0 ? "CNY" : country.code === "TR" && i % 3 === 0 ? "TRY" : country.code === "IN" && i % 2 === 1 ? "INR" : "USD");
      const minOrderUsd = pick([0, 5000, 10000, 25000, 50000]);
      const toCur = (usd: number) => usd * (rates[currency] ?? 1);
      const verified = rand() < 0.65;
      const company = await db.company.create({
        data: {
          type: rand() < 0.75 ? "MANUFACTURER" : "SUPPLIER",
          name,
          country: country.code,
          city,
          regScheme: "DEMO",
          demo: true,
          regNumber: `DEMO-${country.code}-${String(i + 1).padStart(3, "0")}`,
          description: {
            en: `Demo company (test data). ${nounEn} producer and exporter from ${city}: ${own.map((g) => TEMPLATES[g].en.toLowerCase()).join(", ")}.`,
            ru: `Демо-компания (тестовые данные). Производитель и экспортёр из города ${city}: ${own.map((g) => TEMPLATES[g].ru.toLowerCase()).join(", ")}.`,
          },
          verified,
          rating: verified ? new Prisma.Decimal(between(3.8, 5).toFixed(2)) : null,
          dealsDone: verified ? Math.floor(between(3, 120)) : 0,
          paymentMethods: PAYMENTS.filter((_, k) => k === 0 || rand() < 0.5),
          deferDays: rand() < 0.3 ? pick([15, 30, 45, 60]) : null,
          termsCurrency: currency,
          minOrder: minOrderUsd ? new Prisma.Decimal(round(toCur(minOrderUsd))) : null,
          orderDays: [1, 2, 3, 4, 5],
          orderCutoff: pick(["12:00", "14:00", "16:00"]),
          deliveryDays: pick([[1, 3, 5], [2, 4], [1, 2, 3, 4, 5]]),
          deliveryRegions: [],
          discounts: rand() < 0.4 ? [{ from: round(toCur(20000)), percent: 2 }, { from: round(toCur(100000)), percent: 4 }] : undefined,
        },
      });

      // Products: walk through the company's goods and their variants.
      const seen = new Set<string>();
      const incoterms = rand() < 0.6 ? SEA_TERMS : LAND_TERMS;
      for (let k = 0; k < perCompany * 12 && seen.size < perCompany; k++) {
        const key = own[k % own.length];
        const tpl = TEMPLATES[key];
        const variant = tpl.variants[Math.floor(k / own.length) % tpl.variants.length];
        const id = `${key}:${variant[0]}`;
        // Variants exhausted: one more line of the same product in export packing.
        const second = seen.has(id);
        if (second && seen.has(`${id}#2`)) continue;
        seen.add(second ? `${id}#2` : id);
        const en = `${tpl.en} ${variant[0]}${second ? " (export packing)" : ""}`;
        const ru = `${tpl.ru} ${variant[1]}${second ? " (экспортная упаковка)" : ""}`;
        const usd = between(tpl.min, tpl.max);
        const price = round(toCur(usd));
        const moq = tpl.moq * pick([1, 1, 2, 5]);
        const terms = incoterms.slice(0, 1 + Math.floor(rand() * incoterms.length));
        const n = products++;
        await db.product.create({
          data: {
            companyId: company.id,
            categoryId: cats.get(tpl.cat)!,
            slug: `${slugify(en)}-${country.code.toLowerCase()}${n}`,
            name: { en, ru },
            description: {
              en: `${en}. Producer: ${name}, ${city}. Minimum order ${moq} ${tpl.unit}. Demo listing (test data).`,
              ru: `${ru}. Производитель: ${name}, ${city}. Минимальный заказ ${moq} ${tpl.unit}. Демо-товар (тестовые данные).`,
            },
            originCountry: country.code,
            unit: tpl.unit,
            unitWeightKg: tpl.kg ? new Prisma.Decimal(tpl.kg) : null,
            unitVolumeM3: unitVolume(key, tpl) != null ? new Prisma.Decimal(unitVolume(key, tpl)!) : null,
            currency,
            moq: new Prisma.Decimal(moq),
            leadTimeDays: Math.floor(between(5, 45)),
            incoterms: terms,
            attributes: [{ key: rand() < 0.5 ? tpl.attr[0] : tpl.attr[1], value: variant[1] }, { key: "HS / ТН ВЭД", value: tpl.hs }],
            certificates: tpl.certs.filter(() => rand() < 0.7),
            images: [],
            sku: `${country.code}${String(i + 1).padStart(2, "0")}-${String(seen.size).padStart(3, "0")}`,
            stock: rand() < 0.6 ? new Prisma.Decimal(Math.round(moq * between(2, 40))) : null,
            stockUpdatedAt: new Date(now - Math.floor(between(0, 10)) * 86400_000),
            promoPercent: rand() < 0.08 ? pick([3, 5, 7, 10, 12]) : null,
            createdAt: new Date(now - Math.floor(between(0, 90)) * 86400_000),
            priceTiers: {
              create: [
                { minQty: new Prisma.Decimal(moq), price: new Prisma.Decimal(price), incoterm: terms[0] },
                { minQty: new Prisma.Decimal(moq * 5), price: new Prisma.Decimal(round(price * 0.97)), incoterm: terms[0] },
                { minQty: new Prisma.Decimal(moq * 20), price: new Prisma.Decimal(round(price * 0.93)), incoterm: terms[terms.length - 1] },
              ],
            },
          },
        });
      }
    }
  }
  return { companies: DEMO_COMPANIES, products };
}
