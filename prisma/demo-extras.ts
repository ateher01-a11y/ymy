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
