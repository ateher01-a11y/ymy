/** Official company registers by country, for a manual check of a counterparty (search pages, no API keys). */
export const REGISTRIES: Record<string, { name: string; url: (q: string) => string }[]> = {
  RU: [{ name: "ЕГРЮЛ/ЕГРИП (ФНС России)", url: () => "https://egrul.nalog.ru/" }, { name: "Картотека арбитражных дел", url: () => "https://kad.arbitr.ru/" }, { name: "ФССП: исполнительные производства", url: () => "https://fssp.gov.ru/iss/ip" }],
  KZ: [{ name: "Stat.gov.kz: юридические лица", url: () => "https://stat.gov.kz/ru/juridical/by/bin/" }],
  BY: [{ name: "ЕГР Беларуси", url: () => "https://egr.gov.by/egrmobile/" }],
  UZ: [{ name: "Orginfo / my.gov.uz", url: () => "https://my.gov.uz/" }],
  AM: [{ name: "State Register of Legal Entities", url: () => "https://www.e-register.am/" }],
  GB: [{ name: "Companies House", url: (q) => `https://find-and-update.company-information.service.gov.uk/search?q=${encodeURIComponent(q)}` }],
  CN: [{ name: "National Enterprise Credit Information (gsxt.gov.cn)", url: () => "https://www.gsxt.gov.cn/" }],
  TR: [{ name: "Türkiye Ticaret Sicili Gazetesi", url: () => "https://www.ticaretsicil.gov.tr/" }],
  IN: [{ name: "MCA company master data", url: () => "https://www.mca.gov.in/" }],
  AE: [{ name: "UAE National Economic Register", url: () => "https://ner.economy.ae/" }],
  DE: [{ name: "Handelsregister", url: () => "https://www.handelsregister.de/" }],
  US: [{ name: "SEC EDGAR company search", url: (q) => `https://www.sec.gov/cgi-bin/browse-edgar?company=${encodeURIComponent(q)}` }],
};

/** Worldwide sources that work for any country. */
export const GLOBAL_CHECKS = [
  { name: "OpenCorporates", url: (q: string) => `https://opencorporates.com/companies?q=${encodeURIComponent(q)}` },
  { name: "OpenSanctions", url: (q: string) => `https://www.opensanctions.org/search/?q=${encodeURIComponent(q)}` },
  { name: "OFAC Sanctions List Search", url: () => "https://sanctionssearch.ofac.treas.gov/" },
  { name: "GLEIF LEI search", url: (q: string) => `https://search.gleif.org/#/search/simpleSearch=${encodeURIComponent(q)}` },
];

export type SanctionHit = { name: string; datasets: string[]; score: number; url: string };

/** Automatic sanctions screening through OpenSanctions when OPENSANCTIONS_API_KEY is set; otherwise null (not checked). */
export async function screenSanctions(name: string, country: string): Promise<SanctionHit[] | null> {
  const key = process.env.OPENSANCTIONS_API_KEY;
  if (!key) return null;
  try {
    const r = await fetch("https://api.opensanctions.org/match/default", {
      method: "POST",
      headers: { Authorization: `ApiKey ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ queries: { q: { schema: "Company", properties: { name: [name], country: [country.toLowerCase()] } } } }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const j = (await r.json()) as { responses?: { q?: { results?: { id: string; caption: string; datasets: string[]; score: number; match: boolean }[] } } };
    return (j.responses?.q?.results ?? []).filter((x) => x.match || x.score >= 0.7).map((x) => ({ name: x.caption, datasets: x.datasets, score: x.score, url: `https://www.opensanctions.org/entities/${x.id}/` }));
  } catch {
    return null;
  }
}
