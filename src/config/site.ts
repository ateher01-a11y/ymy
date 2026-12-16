// Brand is configuration, not code: a regional version (e.g. for Russia) can run
// the same codebase under another name and domain.
export const site = {
  brand: process.env.NEXT_PUBLIC_BRAND ?? "YMY",
  tagline: {
    en: "Global B2B marketplace for industry, trade and logistics",
    ru: "Глобальный B2B-маркетплейс промышленности, торговли и логистики",
  },
  defaultCurrency: "USD",
  currencies: ["USD", "EUR", "CNY", "TRY", "AED", "INR", "RUB"],
} as const;
