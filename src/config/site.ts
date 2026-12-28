// Brand is configuration, not code: a regional version (e.g. for Russia) can run
// the same codebase under another name and domain.
export const site = {
  brand: process.env.NEXT_PUBLIC_BRAND ?? "YMY",
  tagline: {
    en: "Global B2B marketplace for industry, trade and logistics",
    ru: "Глобальный B2B-маркетплейс промышленности, торговли и логистики",
    zh: "面向工业、贸易和物流的全球B2B市场",
    de: "Globaler B2B-Marktplatz für Industrie, Handel und Logistik",
    es: "Marketplace B2B global para la industria, el comercio y la logística",
    it: "Marketplace B2B globale per industria, commercio e logistica",
    fr: "Place de marché B2B mondiale pour l'industrie, le commerce et la logistique",
    tr: "Sanayi, ticaret ve lojistik için küresel B2B pazar yeri",
    ar: "سوق B2B عالمي للصناعة والتجارة واللوجستيات",
    pt: "Marketplace B2B global para indústria, comércio e logística",
  } as Record<string, string>,
  defaultCurrency: "USD",
  // Prices, lots and bids; USDT and USDC are stablecoins (1 coin ≈ 1 USD), rates from a crypto exchange.
  currencies: ["USD", "EUR", "CNY", "TRY", "AED", "INR", "RUB", "USDT", "USDC"],
} as const;
