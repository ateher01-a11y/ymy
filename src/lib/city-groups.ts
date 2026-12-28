import { CITIES, cityName, type City } from "@/lib/geo";
import { countryName } from "@/lib/money";

/** One country of the city pickers: its name and [city id, label] pairs. */
export type CityGroup = { name: string; cities: [string, string][] };

/** Cities and ports grouped by country, both in alphabetical order of the page language. */
export function cityGroups(lang: string): CityGroup[] {
  const byCountry = new Map<string, City[]>();
  for (const c of CITIES) byCountry.set(c.country, [...(byCountry.get(c.country) ?? []), c]);
  return [...byCountry.entries()]
    .map(([code, list]) => ({
      name: countryName(code, lang),
      cities: [...list].sort((a, b) => cityName(a, lang).localeCompare(cityName(b, lang), lang)).map((c): [string, string] => [c.id, cityLabel(c, lang)]),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
}

export const cityLabel = (c: City, lang: string) => `${cityName(c, lang)}${c.port ? " ⚓" : ""}`;
