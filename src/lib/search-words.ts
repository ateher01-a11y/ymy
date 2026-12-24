/**
 * Words of the catalog search, without a database: word forms, spelling mistakes, the wrong keyboard layout,
 * and words that mean the same or cover whole sections of the catalog ("металл" → steel, pig iron, copper…).
 */
import { normalize } from "@/lib/search-terms";

const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/;
export const isCjk = (w: string) => CJK.test(w);

// Forms the ending rules would mix up with another word (медь/мёд, уголь/угол) or not bring together.
const IRREGULAR: Record<string, string> = Object.fromEntries(
  ([
    ["медь", "меди медью"], ["уголь", "угля углю углем угли углей углями"], ["семя", "семена семян семенами семенам"], ["лен", "льна льном льну"], ["рожь", "ржи рожью"],
    ["соль", "соли солью солей"], ["мел", "мела мелом"], ["мель", "мели"], ["масло", "масел"], ["зерно", "зерен"], ["стекло", "стекол"], ["ель", "ели"], ["кость", "кости костей"], ["чай", "чая чаи чаев"],
    ["сырье", "сырья сырьем сырью"], ["овес", "овса овсом"], ["лед", "льда"], ["foot", "feet"], ["knife", "knives"], ["leaf", "leaves"],
  ] as const).flatMap(([base, forms]) => [base, ...forms.split(" ")].map((f) => [f, `=${base}`])),
);
const RU_ADJ = /(ыми|ими|ого|его|ому|ему|ый|ий|ой|ая|яя|ое|ее|ые|ие|ым|им|ых|их|ую|юю)$/;
const RU_NOUN = /(иями|ями|ами|иях|ях|ах|иям|ям|ам|ием|ев|ов|ей|ем|ом|ью|ия|ие|ии|ию|а|я|о|е|ы|и|у|ю|ь|й)$/;

/** The part of a word that stays the same in its forms: "насосы", "насосов" → "насос"; "pumps", "pumpen" → "pump". */
export function stem(word: string): string {
  const w = normalize(word);
  if (Object.hasOwn(IRREGULAR, w)) return IRREGULAR[w];
  if (/^[а-я-]+$/.test(w)) {
    if (w.length < 4) return w;
    for (const re of w.length > 5 ? [RU_ADJ, RU_NOUN] : [RU_NOUN]) {
      const s = w.replace(re, "");
      if (s !== w && s.length >= 3) return fleeting(s);
    }
    return fleeting(w);
  }
  if (/^[a-zà-öø-ÿßğışœ-]+$/.test(w)) {
    if (/ies$/.test(w) && w.length > 5) return `${w.slice(0, -3)}y`;
    const s = w.replace(/(lar|ler)$/, "").replace(/(es|en|s|e|n|i|o|a)$/, "");
    return s.length >= 4 ? s : w.length > 3 ? w.replace(/s$/, "") : w;
  }
  if (/^[\u0600-\u06ff]+$/.test(w)) return w.replace(/^ال(?=.{3})/, "");
  return w;
}
/** "станок" and "станки", "огурец" and "огурцы": the vowel that drops out before the ending. */
const fleeting = (s: string) => (s.length > 4 ? s.replace(/([^аеиоуыэюя])[оеё]([кц])$/, "$1$2") : s);

export const splitWords = (s: string) => normalize(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

/** Words of a request that say nothing about the goods. */
const NOISE = new Set(("купить куплю продать продам продажа заказать нужен нужна нужно нужны ищу найти цена цены цену стоимость прайс оптом опт оптовый оптовая оптовые крупный недорого дешево поставщик поставщики производитель производители завод поставка доставка товар товары"
  + " для из и в во на с со от до по под или за к о the a an of for and or in on with from to buy sale sell price prices wholesale bulk supplier suppliers manufacturer order cheap goods product products"
  + " kaufen preis und für von mit der die das acheter prix le la les de du des et pour en comprar precio al por mayor el los las y para acquistare prezzo di il per satın al toptan fiyat ve için preço atacado e 价格 批发 购买 شراء سعر بالجملة"
  + " мм см м кг т тн тонн тонна тонны шт mm cm kg pcs").split(/\s+/).map(normalize));
export const meaningful = (words: string[]) => { const l = words.filter((w) => !NOISE.has(w)); return l.length ? l : words; };

const RU_KEYS = "йцукенгшщзхъфывапролджэячсмитьбю";
const EN_KEYS = "qwertyuiop[]asdfghjkl;'zxcvbnm,.";
/** The word typed with the other keyboard layout: "yfcjc" → "насос". */
export const otherLayout = (w: string) => [...w.toLowerCase()].map((ch) => { const e = EN_KEYS.indexOf(ch), r = RU_KEYS.indexOf(ch); return e >= 0 ? RU_KEYS[e] : r >= 0 ? EN_KEYS[r] : ch; }).join("");

const TRANSLIT: [RegExp, string][] = ([["shch", "щ"], ["sch", "щ"], ["zh", "ж"], ["kh", "х"], ["ts", "ц"], ["ch", "ч"], ["sh", "ш"], ["yu", "ю"], ["ya", "я"], ["yo", "е"], ["ju", "ю"], ["ja", "я"], ["ye", "е"], ["iy", "ий"], ["yy", "ый"],
  ["a", "а"], ["b", "б"], ["v", "в"], ["w", "в"], ["g", "г"], ["d", "д"], ["e", "е"], ["z", "з"], ["i", "и"], ["j", "й"], ["k", "к"], ["l", "л"], ["m", "м"], ["n", "н"], ["o", "о"], ["p", "п"], ["r", "р"], ["s", "с"], ["t", "т"], ["u", "у"], ["f", "ф"], ["h", "х"], ["c", "ц"], ["y", "ы"], ["x", "кс"], ["q", "к"], ["'", "ь"]] as const).map(([a, b]) => [new RegExp(a, "g"), b]);
/** A Russian word in Latin letters: "armatura" → "арматура". */
export const toCyrillic = (w: string) => TRANSLIT.reduce((s, [re, to]) => s.replace(re, to), w.toLowerCase());

// Letters people mix up cost half a mistake.
const CLOSE = new Set(["оа", "еи", "ъь", "ыи", "зс", "дт", "бп", "гк", "шщ", "вф", "жш", "эе", "яе", "ьй", "йи", "юу", "цс", "ie", "ea", "ck", "sz", "yi", "ou", "vw", "sc", "ae", "ää", "aä", "oö", "uü", "eé", "eè", "cç", "nñ"].flatMap((p) => [p, [...p].reverse().join("")]));
/** Damerau–Levenshtein distance; confusable and doubled letters cost 0.5. Stops above `max`. */
export function distance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max * 2) return Infinity;
  let p2: number[] = [];
  let p = [0];
  for (let j = 1; j <= b.length; j++) p[j] = p[j - 1] + (b[j - 1] === b[j - 2] ? 0.5 : 1);
  for (let i = 1; i <= a.length; i++) {
    const drop = a[i - 1] === a[i - 2] ? 0.5 : 1;
    const c = [p[0] + drop];
    let best = c[0];
    for (let j = 1; j <= b.length; j++) {
      const x = a[i - 1], y = b[j - 1];
      let v = Math.min(p[j] + drop, c[j - 1] + (y === b[j - 2] ? 0.5 : 1), p[j - 1] + (x === y ? 0 : CLOSE.has(x + y) ? 0.5 : 1));
      if (i > 1 && j > 1 && x === b[j - 2] && a[i - 2] === y) v = Math.min(v, p2[j - 2] + 1);
      c[j] = v;
      if (v < best) best = v;
    }
    if (best > max) return Infinity;
    p2 = p;
    p = c;
  }
  return p[b.length] <= max ? p[b.length] : Infinity;
}
export const allowedMistakes = (w: string) => (w.length < 4 ? 0.5 : w.length < 6 ? 1 : w.length < 10 ? 2 : 3);

export const alphabet = (w: string) => (/[а-я]/.test(w) ? "ru" : /[a-zà-ÿğış]/.test(w) ? "la" : "other");
/** The known word closest to a misspelt one. `weight`: how common a word is; the names of the catalog's own sections weigh most. */
export function closest(word: string, known: Map<string, number>, max = allowedMistakes(word)): { word: string; distance: number } | null {
  const own = alphabet(word);
  let best: { word: string; distance: number; score: number } | null = null;
  for (const [k, weight] of known) {
    if (k.length < 3 || alphabet(k) !== own || /\d/.test(k)) continue;
    const limit = best ? Math.min(max, best.score + 0.6) : max;
    const d = distance(word, k, limit);
    if (d === Infinity) continue;
    const score = d + (k[0] === word[0] ? 0 : 0.5) - Math.min(0.45, Math.log10(1 + weight) / 10);
    if (!best || score < best.score) best = { word: k, distance: d, score };
  }
  return best && { word: best.word, distance: best.distance };
}

/**
 * Words with one meaning in the languages of the site and, after "|", the sections, groups or goods they cover.
 * A name on a company's site stays in its language, so "медный" has to find "copper"; and a word like "металл" or
 * "еда" has to open everything under it although the goods themselves are called otherwise.
 */
const CONCEPTS = `
металл металлический металлопрокат металлоизделия metal metals metall metallic métal metallo metalli 金属 معدن معادن | metals
железо железный iron eisen fer hierro ferro demir 铁 حديد | chugun-polufabrikaty-i-zagotovka listovoy-i-rulonnyy-prokat sortovoy-prokat-i-truby provoloka-kord-i-kanaty zhelezorudnoe-syre
сталь стальной steel stahl acier acero acciaio çelik aço 钢 فولاذ صلب | listovoy-i-rulonnyy-prokat sortovoy-prokat-i-truby provoloka-kord-i-kanaty chugun-polufabrikaty-i-zagotovka
чугун чугунный pig-iron gusseisen roheisen fonte arrabio ghisa gusa 生铁 铸铁 | chugun-polufabrikaty-i-zagotovka
литье литейный отливка отливки casting castings foundry guss gussteile moulage fundición fusione döküm fundição 铸件 | chugun-polufabrikaty-i-zagotovka
сляб слябы slab slabs bramme brammen 板坯
блюм блюмы bloom blooms
заготовка заготовки billet billets knüppel billette palanquilla
чермет | listovoy-i-rulonnyy-prokat sortovoy-prokat-i-truby provoloka-kord-i-kanaty chugun-polufabrikaty-i-zagotovka lom-chernyh-metallov
цветмет цветной | alyuminiy-syre-i-polufabrikaty med-latun-bronza tsink-svinets-nikel-olovo-redkie-metally
прокат rolled walzstahl laminé laminado | listovoy-i-rulonnyy-prokat sortovoy-prokat-i-truby
нержавейка нержавеющий нерж stainless edelstahl inoxydable inox inoxidable inossidabile paslanmaz 不锈钢
оцинковка оцинкованный galvanized galvanised verzinkt galvanisé galvanizado zincato galvanizli 镀锌
медь медный copper kupfer cuivre cobre rame bakır 铜 نحاس | med-latun-bronza
латунь латунный brass messing laiton latón ottone pirinç latão 黄铜
бронза бронзовый bronze bronce bronzo bronz 青铜
алюминий алюминиевый люминий aluminium aluminum alu aluminio alluminio alüminyum alumínio 铝 ألومنيوم | alyuminiy-syre-i-polufabrikaty
цинк цинковый zinc zink zinco çinko 锌
свинец свинцовый lead blei plomb plomo piombo kurşun chumbo 铅
никель никелевый nickel níquel nichel nikel 镍
олово оловянный tin zinn étain estaño stagno kalay estanho 锡
титан титановый titanium titan titane titanio titanyum titânio 钛
золото золотой gold oro altın ouro 黄金
серебро серебряный silver silber argent plata argento gümüş prata 银
проволока wire draht alambre filo tel arame 线材
трос канат rope cable seil corde cuerda fune halat corda 绳
труба трубы трубный трубопрокат pipe pipes tube tubes rohr rohre tuyau tubo tubos tubi boru 管 أنابيب
лист листовой sheet plate blech tôle chapa lamiera levha sac 板
профнастил профлист штакетник corrugated trapezblech | listovoy-i-rulonnyy-prokat
лом металлолом scrap schrott ferraille chatarra rottame hurda sucata 废金属 خردة | lom-metallov
отходы вторсырье утиль waste recycling recycled abfall déchets residuos rifiuti atık resíduos 废料 | recycling
руда руды ore ores erz minerai mineral minerale cevher minério 矿石 خام | ores
минерал минералы minerals minéraux minerali mineraller minerais | ores
дерево древесина деревянный лесоматериалы пиломатериалы wood wooden timber lumber holz bois madera legno ahşap kereste madeira 木材 خشب | wood
доска вагонка брус board plank bretter planche tabla tavola tahta tábua | kruglyy-les-i-pilomaterialy
бумага бумажный paper papier papel carta kağıt 纸 ورق | bumaga-i-karton
картон картонный cardboard paperboard karton pappe carton cartón cartone papelão 纸板
пластик пластмасса пластиковый пластмассовый полимер полимерный plastic plastics kunststoff plastique plástico plastica plastik polymer 塑料 بلاستيك | polimery-pervichnye polufabrikaty-iz-plastmass
полиэтилен polyethylene polyethylen polyéthylène polietileno polietilene polietilen pe pvd пнд пвд hdpe ldpe 聚乙烯
полипропилен polypropylene polypropylen polypropylène polipropileno polipropilene polipropilen pp 聚丙烯
пвх поливинилхлорид pvc 聚氯乙烯
резина резиновый каучук rubber gummi kautschuk caoutchouc caucho goma gomma kauçuk lastik borracha 橡胶 مطاط | rubber
шина покрышка покрышки резина-авто tyre tyres tire tires reifen pneu pneus neumático neumáticos pneumatico pneumatici lastik pneus 轮胎 إطارات | shiny-i-kamery
стекло стеклянный glass glas verre vidrio vetro cam vidro 玻璃 زجاج
керамика керамический ceramic ceramics keramik céramique cerámica ceramica seramik cerâmica 陶瓷
кирпич кирпичный brick bricks ziegel brique ladrillo mattone tuğla tijolo 砖
цемент цементный cement zement ciment cemento çimento cimento 水泥 أسمنت
бетон бетонный concrete beton béton hormigón calcestruzzo concreto 混凝土 خرسانة
песок песчаный sand sable arena sabbia kum areia 砂 رمل
щебень гравий gravel crushed kies schotter gravier grava ghiaia çakıl brita 碎石
камень каменный stone stein pierre piedra pietra taş pedra 石材 حجر | zapolniteli-i-kamen
стройматериал стройматериалы строительный строительство building construction baustoffe bau construcción costruzione inşaat construção 建材 | construction
утеплитель теплоизоляция изоляция изоляционный insulation dämmung isolation aislamiento isolamento yalıtım 保温 | krovlya-izolyatsiya-otdelka
краска лак лакокрасочный эмаль paint paints lacquer varnish farbe farben lack peinture pintura vernice boya tinta 油漆 دهان
клей adhesive adhesives glue klebstoff kleber colle adhesivo adesivo yapıştırıcı 胶粘剂
химия химический химикат реактив реагент chemical chemicals chemie chemikalien chimie químico chimica kimya química 化学 كيماويات | chemicals
кислота acid acids säure acide ácido acido asit 酸
удобрение удобрения агрохимия fertilizer fertilizers fertiliser dünger düngemittel engrais fertilizante fertilizantes concime gübre 肥料 أسمدة | udobreniya-i-agrohimiya
нефть нефтепродукты нефтепродукт oil petroleum erdöl öl pétrole petróleo petrolio petrol 石油 نفط | neft-i-motornoe-toplivo masla-parafiny-bitum
топливо гсм горючее fuel fuels kraftstoff brennstoff carburant combustible combustibile yakıt combustível 燃料 وقود | energy
дизель дизтопливо солярка дт diesel gasoil gazole 柴油 ديزل
бензин gasoline petrol benzin essence gasolina benzina 汽油 بنزين
газ газовый gas gaz gás 气体 غاز | gaz
уголь угольный coal kohle charbon carbón carbone kömür carvão 煤 فحم | ugol-i-koks
смазка масло-моторное lubricant lubricants grease schmierstoff lubrifiant lubricante lubrificante yağlayıcı 润滑油
еда продукты продовольствие питание пищевой пища food foods foodstuff lebensmittel aliment alimentaire alimento alimentos alimentare gıda 食品 أغذية | agro ingredients
сельхозка сельхозпродукция агропродукция аграрный сельское agriculture agricultural agrar landwirtschaft agricole agrícola agricolo tarım 农产品 زراعة | agro
зерно зерновые злаки grain grains cereal cereals getreide céréales cereales cereali tahıl hububat grãos cereais 谷物 粮食 حبوب | zernovye-kultury
пшеница пшеничный wheat weizen blé trigo grano buğday 小麦 قمح
ячмень ячменный barley gerste orge cebada orzo arpa cevada 大麦 شعير
кукуруза кукурузный corn maize mais maïs maíz mısır milho 玉米 ذرة
рис рисовый rice reis riz arroz riso pirinç 大米 أرز
соя соевый soy soya soybean soja soia 大豆 صويا
подсолнечник подсолнечный подсолнух семечки семечка sunflower sonnenblume tournesol girasol girasole ayçiçeği 葵花
крупа гранулы-крупа groats grütze gruau sémola | krupy-i-hlopya
мука мучной flour mehl farine harina farina un farinha 面粉 دقيق
сахар сахарный sugar zucker sucre azúcar zucchero şeker açúcar 糖 سكر
соль солевой salt salz sel sal sale tuz 盐 ملح
мясо мясной meat fleisch viande carne et 肉 لحم
рыба рыбный морепродукты fish seafood fisch poisson pescado pesce balık peixe 鱼 سمك
молоко молочный молочка dairy milk milch lait leche latte süt leite 牛奶 حليب
сыр cheese käse fromage queso formaggio peynir queijo 奶酪 جبن
овощи овощ овощной vegetable vegetables gemüse légumes légume verduras hortalizas verdure sebze legumes 蔬菜 خضروات
фрукты фрукт фруктовый fruit fruits obst früchte fruta frutas frutta meyve 水果 فواكه
орех орехи ореховый nut nuts nüsse noix nuez nueces noci fındık nozes 坚果 مكسرات
напиток напитки сок лимонад вода drink drinks beverage juice water getränke saft boisson jus bebida zumo bevanda succo içecek suco 饮料 مشروبات | bakaleya-i-gotovye-produkty
сладости конфеты шоколад печенье sweets candy chocolate confectionery cookies biscuits süßwaren schokolade chocolat dulces cioccolato çikolata doces 糖果 巧克力
специя специи пряность пряности приправа spice spices gewürz épices especias spezie baharat especiarias 香料 توابل
корм корма кормовой комбикорм feed futter aliment-bétail pienso mangime yem ração 饲料 علف | korma-i-shroty
семена посевной seed seeds saatgut semences semillas sementi tohum sementes 种子 بذور
скот животные livestock cattle vieh bétail ganado bestiame hayvan gado 牲畜 ماشية | semena-i-zhivye-zhivotnye
ткань ткани тканевый текстиль текстильный материя fabric fabrics textile textiles stoff gewebe tissu tela tejido tessuto kumaş tecido 面料 纺织 قماش نسيج | textiles
одежда спецодежда форма clothing clothes apparel garment workwear kleidung vêtement vêtements ropa abbigliamento giyim roupa 服装 ملابس
обувь ботинки сапоги туфли кроссовки footwear shoes shoe boots schuhe chaussures calzado zapatos scarpe calzature ayakkabı calçado sapatos 鞋 أحذية
хлопок хлопковый cotton baumwolle coton algodón cotone pamuk algodão 棉 قطن
шерсть шерстяной wool wolle laine lana yün lã 羊毛 صوف
кожа кожаный leather leder cuir cuero pelle cuoio deri couro 皮革 جلد | leather
мех меховой пушнина fur pelz fourrure piel pelliccia kürk pele 毛皮 فرو
оборудование техника станок машина агрегат установка equipment machine machines machinery maschine maschinen anlage équipement équipo maquinaria macchina macchinari makine ekipman máquina máquinas equipamento 设备 机器 معدات آلات | machinery
станок станки станочный machine-tool werkzeugmaschine werkzeugmaschinen machine-outil torno tezgah 机床 | stanki-i-metalloobrabotka
насос помпа pump pumps pumpe pumpen pompe bomba bombas pompa 泵 مضخة
компрессор compressor kompressor compresseur compresor compressore kompresör 压缩机 ضاغط
двигатель мотор электродвигатель engine engines motor motors moteur motore motori 发动机 电机 محرك
генератор электростанция generator generators genset générateur generador generatore jeneratör gerador 发电机 مولد
трактор тракторы tractor tractors traktor traktoren tracteur trattore traktör trator 拖拉机 جرار
сельхозтехника комбайн harvester agricultural-machinery landmaschinen mähdrescher moissonneuse cosechadora mietitrebbia biçerdöver colheitadeira 农机 | spetstehnika-i-selhozmashiny
спецтехника стройтехника экскаватор бульдозер погрузчик автокран excavator bulldozer loader forklift bagger gabelstapler excavatrice excavadora escavatore ekskavatör 挖掘机 叉车 حفارة | spetstehnika-i-selhozmashiny
автомобиль авто машины автотехника car cars vehicle vehicles auto automobile fahrzeug fahrzeuge voiture véhicule coche vehículo veicolo araç araba veículo carro 汽车 سيارة سيارات | transportnye-sredstva
грузовик фура самосвал truck trucks lorry lkw camion camión kamyon caminhão 卡车 شاحنة
запчасти запчасть автозапчасти комплектующие деталь детали spare parts part ersatzteile teile pièces repuestos piezas ricambi yedek parça peças 零件 قطع | zapchasti-i-avtokomponenty components
подшипник подшипниковый bearing bearings lager wälzlager roulement roulements rodamiento rodamientos cuscinetto cuscinetti rulman rolamento rolamentos 轴承 محمل
болт гайка шуруп саморез винт метиз метизы крепеж крепежный дюбель анкер fastener fasteners bolt bolts screw screws nut-bolt schraube schrauben vis tornillo tornillos vite viti cıvata vida parafuso parafusos 紧固件 螺栓 براغي | krepezh
инструмент инструменты tool tools werkzeug werkzeuge outil outils herramienta herramientas utensile utensili alet takım ferramenta ferramentas 工具 أدوات | instrument-abrazivy-svarka
сварка сварочный welding schweißen schweiß soudage soldadura saldatura kaynak soldagem 焊接 لحام
клапан задвижка вентиль кран-шаровой затвор valve valves ventil ventile armatur vanne válvula válvulas valvola valvole vana 阀门 صمام
фильтр фильтры filter filters filtre filtro filtros 过滤器 مرشح
гидравлика гидравлический hydraulic hydraulics hydraulik hydraulisch hydraulique hidráulico idraulico hidrolik 液压 هيدروليك
кабель провод кабельный cable cables wire-cable kabel leitung câble câbles cavo cavi kablo cabo cabos 电缆 كابل | kabel-i-provod
электрика электротехника электрический электро electrical electric elektrisch elektro électrique eléctrico elettrico elektrik elétrico 电气 كهرباء | electrical
электроника электронный electronics electronic elektronik électronique electrónica elettronica eletrônica 电子 إلكترونيات | elektronnye-komponenty
свет светильник лампа освещение светодиодный light lighting lamp lamps led leuchte lampe éclairage luminaire iluminación lámpara illuminazione lampada aydınlatma iluminação 灯具 照明 إضاءة
аккумулятор акб батарея battery batteries batterie batterien akku batería baterías batteria akü bateria 电池 بطارية | akkumulyatory-i-solnechnaya-energetika
солнечный солнечная solar photovoltaic photovoltaik solaire fotovoltaico güneş 太阳能 شمسية
трансформатор transformer transformers transformator transformateur transformador trasformatore trafo 变压器 محول
упаковка упаковочный тара packaging packing verpackung emballage embalaje envase imballaggio ambalaj embalagem 包装 تغليف | packaging
бутылка бутылки банка bottle bottles jar flasche bouteille botella bottiglia şişe garrafa 瓶 زجاجة | zhestkaya-tara
мешок пакет пакеты bag bags sack beutel tüte sac bolsa saco sacchetto torba çuval 袋 أكياس | gibkaya-i-bumazhnaya-upakovka
коробка ящик короб box boxes schachtel kiste boîte caja scatola kutu caixa 箱 صندوق
мебель стол стул шкаф диван кровать furniture table chair möbel tisch stuhl meuble meubles mueble muebles mobili mobilya móveis 家具 أثاث
посуда кастрюля тарелка сковорода tableware cookware kitchenware dishes geschirr vaisselle vajilla stoviglie mutfak louça 餐具 أواني
игрушка игрушки игрушечный toy toys spielzeug jouet jouets juguete juguetes giocattolo oyuncak brinquedo 玩具 ألعاب
косметика косметический парфюмерия духи крем cosmetics cosmetic perfume kosmetik cosmétique cosmético cosmetico kozmetik cosméticos 化妆品 مستحضرات
медицина медицинский лекарство лекарства фармацевтика medical medicine pharmaceutical medizin medizinisch médical médico medico tıbbi 医疗 طبي | medical
перчатки перчатка рукавицы glove gloves handschuhe gants guantes guanti eldiven luvas 手套 قفازات
сиз каска респиратор защитный ppe helmet safety schutzausrüstung sécurité seguridad sicurezza güvenlik segurança 防护 سلامة | sredstva-zaschity-i-ohrana-truda
окно окна дверь двери window windows door doors fenster tür türen fenêtre porte ventana puerta finestra porta pencere kapı janela 门窗 نوافذ أبواب
плитка кафель керамогранит tile tiles fliese fliesen carrelage carreau azulejo baldosa piastrella piastrelle karo fayans 瓷砖 بلاط
холодильник холодильный морозильный refrigerator fridge freezer refrigeration kühlschrank réfrigérateur frigorífico frigorifero buzdolabı geladeira 冰箱 ثلاجة
компьютер ноутбук телефон смартфон computer laptop phone smartphone rechner ordinateur ordenador bilgisayar telefon computador 电脑 手机 حاسوب هاتف
корабль судно катер лодка ship boat vessel schiff boot bateau navire barco nave gemi navio 船舶 سفينة
`;
export type Concept = { words: string[]; stems: Set<string>; slugs: string[] };
export const concepts: Concept[] = CONCEPTS.trim().split("\n").map((line) => {
  const [words, slugs = ""] = line.split("|");
  const list = words.trim().split(/\s+/).map(normalize);
  return { words: list, stems: new Set(list.map(stem)), slugs: slugs.trim().split(/\s+/).filter(Boolean) };
});
const byStem = new Map<string, Concept[]>();
for (const c of concepts) for (const s of c.stems) byStem.set(s, [...(byStem.get(s) ?? []), c]);
export const conceptsOf = (word: string): Concept[] => byStem.get(stem(word)) ?? [];
