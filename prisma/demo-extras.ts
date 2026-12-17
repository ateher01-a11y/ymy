import type { PrismaClient } from "@prisma/client";

/**
 * Demo promotions and brands (added with the cart step). Applied once to a demo
 * database: runs only if no product has a promotion yet, and touches only demo slugs.
 */
export async function applyDemoExtras(db: PrismaClient) {
  if (await db.product.count({ where: { promoPercent: { not: null } } })) return false;
  const promos: Record<string, number> = { "rebar-b500c": 7, "pvc-resin-sg5": 5, "cotton-denim-12oz": 10 };
  const brands: Record<string, string> = { "hot-rolled-coil-s355": "Anatolia Steel", "rebar-b500c": "Anatolia Steel", "hdpe-film-grade": "YangtzePoly", "pvc-resin-sg5": "YangtzePoly", "cotton-denim-12oz": "Deccan Denim" };
  for (const [slug, promoPercent] of Object.entries(promos)) await db.product.updateMany({ where: { slug }, data: { promoPercent } });
  for (const [slug, brand] of Object.entries(brands)) await db.product.updateMany({ where: { slug, brand: null }, data: { brand } });
  return true;
}

/**
 * Demo supplier terms (added with the supplier-card step): schedules, payment methods,
 * minimum orders and discount ladders. Runs once: only if no company has set payment methods.
 */
export async function applyDemoTerms(db: PrismaClient) {
  if (await db.company.count({ where: { NOT: { paymentMethods: { isEmpty: true } } } })) return false;
  const weekdays = [1, 2, 3, 4, 5];
  const terms: Record<string, Parameters<PrismaClient["company"]["updateMany"]>[0]["data"]> = {
    "Anatolia Steel Works (demo)": {
      paymentMethods: ["SAFE_DEAL", "BANK_TRANSFER", "LC", "DEFERRED"], deferDays: 30, termsCurrency: "USD", minOrder: 10000,
      deliveryCost: "FOB Iskenderun included; CIF by quote", discounts: [{ from: 50000, percent: 2 }, { from: 200000, percent: 4 }],
      orderDays: weekdays, orderCutoff: "15:00", deliveryDays: [1, 3, 5], deliveryRegions: ["TR", "RU", "AE", "DE", "IT", "EG"],
      regularOffer: "Regular buyers: fixed monthly price for 3 months and 45-day deferment.", awards: ["ISO 9001:2015", "EN 10204 3.1 mill certificates"],
      inventorySystem: "SAP",
    },
    "Yangtze Polymer Co. (demo)": {
      paymentMethods: ["SAFE_DEAL", "BANK_TRANSFER", "LC"], termsCurrency: "USD", minOrder: 25000,
      discounts: [{ from: 100000, percent: 3 }], orderDays: weekdays, orderCutoff: "17:00", deliveryDays: [2, 4],
      deliveryRegions: ["CN", "RU", "KZ", "TR", "IN"], awards: ["REACH registered"], inventorySystem: "1C",
    },
    "Deccan Textile Mills (demo)": {
      paymentMethods: ["SAFE_DEAL", "BANK_TRANSFER", "CASH"], termsCurrency: "USD", minOrder: 3000, freeDeliveryFrom: 50000,
      deliveryCost: "150 USD to Nhava Sheva port", discounts: [{ from: 30000, percent: 3 }, { from: 100000, percent: 5 }],
      orderDays: [1, 2, 3, 4, 5, 6], deliveryDays: [1, 4], deliveryRegions: ["IN", "AE", "TR", "RU"],
    },
    "Gulf Industrial Trading (demo)": {
      paymentMethods: ["SAFE_DEAL", "BANK_TRANSFER", "DEFERRED", "CARD_ON_DELIVERY"], deferDays: 14, termsCurrency: "USD",
      orderDays: [7, 1, 2, 3, 4], orderCutoff: "13:00", deliveryDays: [7, 2, 4], deliveryRegions: ["AE", "SA", "IN", "TR", "EG"],
      regularOffer: "Fuel and cement: price fixed for the month for contracts from 5,000 t.",
    },
  };
  for (const [name, data] of Object.entries(terms)) await db.company.updateMany({ where: { name }, data });
  return true;
}

/**
 * Demo lot terms for the old-format auction (hot / one-off / archive lots, positions, price step,
 * a question with the customer's answer). Runs once: only if no lot has positions yet.
 */
export async function applyDemoLots(db: PrismaClient) {
  if (await db.rfqItem.count()) return false;
  const coil = await db.rfq.findFirst({ where: { title: { startsWith: "Hot-rolled coil S355" } } });
  if (coil) {
    await db.rfq.update({
      where: { id: coil.id },
      data: {
        hot: true, priceStep: 5, paymentMethod: "SAFE_DEAL", deliveryBy: "SUPPLIER",
        requirements: "EN 10025-2, mill certificate 3.1 for every heat. Coils up to 25 t, inner diameter 762 mm. Packing for sea transport.",
        items: { create: [
          { sort: 0, name: "Coil S355JR 4 × 1250 mm", quantity: 1200, unit: "t", description: "Edges mill, oiled" },
          { sort: 1, name: "Coil S355JR 8 × 1500 mm", quantity: 800, unit: "t", description: "Edges trimmed" },
        ] },
      },
    });
    const seller = await db.company.findFirst({ where: { name: "Anatolia Steel Works (demo)" } });
    if (seller) {
      await db.rfqQuestion.create({ data: { rfqId: coil.id, companyId: seller.id, text: "Is delivery in two lots of 1,000 t acceptable, 3 weeks apart?", answer: "Yes, two shipments are fine if the first arrives within 30 days.", answeredAt: new Date() } });
    }
  }
  await db.rfq.updateMany({ where: { title: { startsWith: "Milling wheat 12.5%" } }, data: { oneOff: true, paymentMethod: "LC", deliveryBy: "SUPPLIER", requirements: "Protein ≥ 12.5%, moisture ≤ 14%, gluten ≥ 23%. Phytosanitary certificate." } });
  await db.rfq.updateMany({ where: { title: { startsWith: "HDPE film grade" } }, data: { paymentMethod: "DEFERRED", deliveryBy: "CARRIER" } });
  const buyer = await db.company.findFirst({ where: { name: "Nordic Build Group (demo)" } });
  const cat = await db.category.findFirst({ where: { slug: "construction" } });
  if (buyer && !(await db.rfq.count({ where: { title: { startsWith: "Portland cement CEM I 42.5" } } }))) {
    await db.rfq.create({
      data: {
        buyerId: buyer.id, categoryId: cat?.id, title: "Portland cement CEM I 42.5, 5,000 t, Saint Petersburg", quantity: 5000, unit: "t",
        destination: "Saint Petersburg", destCountry: "RU", targetPrice: 62, currency: "USD", format: "OPEN_AUCTION", status: "CLOSED", oneOff: true,
        closesAt: new Date(Date.now() - 5 * 86_400_000), createdAt: new Date(Date.now() - 20 * 86_400_000), verifiedOnly: false,
      },
    });
  }
  return true;
}

type L = { en: string; ru: string };
const DEMO_POSTS: { slug: string; kind: "BLOG" | "NEWS"; emoji: string; days: number; title: L; excerpt: L; body: L }[] = [
  {
    slug: "how-to-promote-goods", kind: "BLOG", emoji: "📣", days: 2,
    title: { en: "How to promote goods on YMY: promotions and novelties", ru: "Как продвигать товары на YMY: акции и новинки" },
    excerpt: { en: "Promotions, volume discounts and novelties bring buyers to the supplier page. Here is how to set them up.", ru: "Акции, скидки за объём и новинки приводят покупателей на страницу поставщика. Рассказываем, как их настроить." },
    body: {
      en: "A promotion is a percentage discount on a product for a period. Set it in the product card: the price with the discount appears in the catalog, on the Promotions page and in the cart.\n\nVolume discounts work for the whole order from your company. Fill them in under Account → Terms of work: for example, 2% from 50,000 USD and 4% from 200,000 USD. The cart applies the discount automatically.\n\nNew products get to the Novelties page for 30 days. Add a clear description, specifications and certificates: buyers compare offers from different countries, and a complete card wins.",
      ru: "Акция — это скидка в процентах на товар на срок. Её задают в карточке товара: цена со скидкой появляется в каталоге, на странице «Акции» и в корзине.\n\nСкидки за объём действуют на весь заказ у вашей компании. Заполните их в кабинете, в разделе «Условия работы»: например, 2% от 50 000 USD и 4% от 200 000 USD. Корзина применит скидку сама.\n\nНовые товары 30 дней показываются на странице «Новинки». Добавьте понятное описание, характеристики и сертификаты: покупатели сравнивают предложения из разных стран, и выигрывает полная карточка.",
    },
  },
  {
    slug: "supplier-integration-guide", kind: "BLOG", emoji: "🔌", days: 5,
    title: { en: "Connecting your catalog: API, feeds and 1C", ru: "Подключение каталога: API, фиды и 1С" },
    excerpt: { en: "Stock and prices can update themselves. Three ways to connect your accounting system to YMY.", ru: "Остатки и цены могут обновляться сами. Три способа связать вашу учётную систему с YMY." },
    body: {
      en: "The simplest way is a YML or CSV feed: give the link to a file your system already exports, and the platform reads prices and stock from it.\n\nThe second way is the open REST API. Create a key in Account → Integrations and send stock and prices from your ERP. The description of all methods is on the Developers page.\n\nThe third way is webhooks: the platform notifies your system about new orders, bids and deal status changes, so managers work in their usual CRM.",
      ru: "Самый простой способ — фид YML или CSV: дайте ссылку на файл, который ваша система уже выгружает, и площадка будет читать из него цены и остатки.\n\nВторой способ — открытый REST API. Создайте ключ в кабинете, в разделе «Интеграции», и передавайте остатки и цены из вашей ERP. Описание всех методов — на странице для разработчиков.\n\nТретий способ — вебхуки: площадка сообщает вашей системе о новых заказах, ставках и смене статуса сделки, и менеджеры работают в привычной CRM.",
    },
  },
  {
    slug: "how-to-choose-a-reliable-supplier", kind: "BLOG", emoji: "🔍", days: 9,
    title: { en: "How to choose a reliable supplier: 5 tips", ru: "Как выбрать надёжного поставщика: 5 советов" },
    excerpt: { en: "Verification badge, completed deals, terms of work and a sample before a big order.", ru: "Отметка «Проверен», завершённые сделки, условия работы и образец перед большим заказом." },
    body: {
      en: "1. Look for the Verified badge: the company has passed the document check.\n\n2. Check the number of completed deals and the rating: on YMY they are built only from finished deals.\n\n3. Read the terms of work: minimum order, payment methods, delivery schedule and returns.\n\n4. Request a sample, a viewing or a test batch from the product card before a large order.\n\n5. Pay through a safe deal or a letter of credit: the money reaches the supplier after acceptance.",
      ru: "1. Ищите отметку «Проверен»: компания прошла проверку документов.\n\n2. Смотрите число завершённых сделок и рейтинг: на YMY они строятся только по завершённым сделкам.\n\n3. Читайте условия работы: минимальный заказ, способы оплаты, график доставки и возвраты.\n\n4. Перед крупным заказом запросите образец, просмотр или пробную партию прямо из карточки товара.\n\n5. Платите через безопасную сделку или аккредитив: деньги дойдут до поставщика после приёмки.",
    },
  },
  {
    slug: "auction-in-the-old-format", kind: "NEWS", emoji: "🔥", days: 0,
    title: { en: "The auction now has hot lots, positions and questions to the customer", ru: "В аукционе появились горящие лоты, позиции и вопросы заказчику" },
    excerpt: { en: "Lots can be marked hot or one-off, split into positions and get a price step.", ru: "Лоты можно отмечать горящими или разовыми, делить на позиции и задавать шаг цены." },
    body: {
      en: "The auction table shows positions, the customer and region, the start and current price and the days left. Tabs collect hot lots, your lots, favorites, one-off contracts and the archive.\n\nSuppliers can ask the customer a question right on the lot page; the answer is visible to all participants.",
      ru: "В таблице аукциона видны позиции, заказчик и регион, начальная и текущая цена и сколько дней осталось. Вкладки собирают горящие лоты, ваши лоты, избранное, разовые контракты и архив.\n\nПоставщики могут задать заказчику вопрос прямо на странице лота, ответ видят все участники.",
    },
  },
  {
    slug: "ten-languages", kind: "NEWS", emoji: "🌍", days: 7,
    title: { en: "YMY speaks 10 languages", ru: "YMY говорит на 10 языках" },
    excerpt: { en: "English, Russian, Chinese, German, Spanish, Italian, French, Turkish, Arabic and Portuguese.", ru: "Английский, русский, китайский, немецкий, испанский, итальянский, французский, турецкий, арабский и португальский." },
    body: {
      en: "The interface of the platform is available in 10 languages. Prices can be shown in the buyer's currency, and every product and lot keeps its original currency.",
      ru: "Интерфейс площадки доступен на 10 языках. Цены можно смотреть в валюте покупателя, а каждый товар и лот хранит свою исходную валюту.",
    },
  },
];

/**
 * Demo blog posts and news, and the Q&A items copied from the built-in questions in every language.
 * Runs once: only if there are no posts and no Q&A items yet.
 */
export async function applyDemoContent(db: PrismaClient, faq?: Record<string, { q: string; a: string }[]>) {
  if ((await db.post.count()) || (await db.faqItem.count())) return false;
  for (const p of DEMO_POSTS) {
    await db.post.create({ data: { slug: p.slug, kind: p.kind, emoji: p.emoji, title: p.title, excerpt: p.excerpt, body: p.body, published: true, publishedAt: new Date(Date.now() - p.days * 86_400_000) } });
  }
  if (faq?.en) {
    for (let i = 0; i < faq.en.length; i++) {
      const question: Record<string, string> = {}, answer: Record<string, string> = {};
      for (const [lang, items] of Object.entries(faq)) if (items[i]) { question[lang] = items[i].q; answer[lang] = items[i].a; }
      await db.faqItem.create({ data: { question, answer, sort: i } });
    }
  }
  return true;
}

/** The built-in Q&A of every dictionary, for applyDemoContent. */
export async function dictionaryFaq() {
  const { readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const out: Record<string, { q: string; a: string }[]> = {};
  for (const lang of ["en", "ru", "zh", "de", "es", "it", "fr", "tr", "ar", "pt"]) {
    const d = JSON.parse(await readFile(join(process.cwd(), "src/dictionaries", `${lang}.json`), "utf8"));
    if (Array.isArray(d.site?.faqItems)) out[lang] = d.site.faqItems;
  }
  return out;
}
