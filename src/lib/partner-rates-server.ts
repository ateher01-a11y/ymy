import "server-only";
import { countryCodes } from "@/lib/countries";
import { db } from "@/lib/db";
import { CITIES, cityName } from "@/lib/geo";

/** Countries, currencies and cities that a partner's price can name. */
export async function knownPlaces() {
  const currencies = (await db.currencyRate.findMany({ select: { quote: true } })).map((r) => r.quote);
  return {
    countries: countryCodes,
    currencies: [...new Set(["USD", ...currencies])],
    city: (country: string, name: string) => CITIES.find((c) => c.country === country && (c.id === name || [cityName(c, "ru"), cityName(c, "en")].some((n) => n.toLowerCase() === name.toLowerCase())))?.id ?? null,
  };
}
