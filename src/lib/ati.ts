/**
 * ATI.su road freight rates (paid API "price_prediction": average market rate of ATI.su members for similar loads).
 * Env: ATI_API_TOKEN (Bearer token of the company's ATI.su account with access to the method),
 * ATI_DEMO=1 to ask for ATI's fixed test answer (integration check, no model call), ATI_CAR_TYPE (body type mask,
 * from ATI's cartypes dictionary; default 1 as in ATI's example). Without a token the source is not called.
 */

const BASE = process.env.ATI_API_BASE ?? "https://api.ati.su";
const TIMEOUT_MS = 6000;
/** Countries ATI.su covers well (Russia and neighbours). */
export const ATI_COUNTRIES = new Set(["RU", "BY", "KZ", "UZ", "KG", "TJ", "TM", "AM", "AZ", "GE", "MN"]);
/** Payload of one truck, tonnes: heavier loads are quoted as several trucks. */
const TRUCK_T = 20;

export type AtiMode = "off" | "demo" | "live";
export function atiMode(): AtiMode {
  if (!process.env.ATI_API_TOKEN) return "off";
  return process.env.ATI_DEMO === "1" || process.env.ATI_DEMO === "true" ? "demo" : "live";
}

export type AtiQuote = { rub: number; trucks: number; vat: "without" | "with" | "cash"; approximated: boolean; demo: boolean };

async function call<T>(path: string, body: unknown, fetchImpl: typeof fetch): Promise<T | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), TIMEOUT_MS);
  try {
    const res = await fetchImpl(`${BASE}${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.ATI_API_TOKEN}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    if (!res.ok) {
      console.warn(`[ati] ${path} ${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (e) {
    console.warn(`[ati] ${path} failed: ${(e as Error).message}`);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ATI city ids by coordinate, kept for the life of the server process.
const cityIds = new Map<string, number | null>();

/** ATI.su city id for a point (geo dictionary "city by coordinate"). */
export async function atiCityId(p: { lat: number; lon: number }, fetchImpl: typeof fetch = fetch) {
  const key = `${p.lat.toFixed(3)},${p.lon.toFixed(3)}`;
  if (cityIds.has(key)) return cityIds.get(key)!;
  const r = await call<{ city_id?: number }>("/gw/gis-dict/v1/cities/by-coordinate", { location: { lat: p.lat, lon: p.lon } }, fetchImpl);
  const id = r?.city_id ?? null;
  if (r) cityIds.set(key, id);
  return id;
}

type Price = { price: number } | null | undefined;

/** Market road rate in roubles for a load between two points; null when the source is off or has no answer. */
export async function atiRoadQuote(
  from: { lat: number; lon: number; country: string },
  to: { lat: number; lon: number; country: string },
  load: { tonnes: number; m3?: number; km?: number },
  fetchImpl: typeof fetch = fetch,
): Promise<AtiQuote | null> {
  const mode = atiMode();
  if (mode === "off" || !ATI_COUNTRIES.has(from.country) || !ATI_COUNTRIES.has(to.country)) return null;
  const demo = mode === "demo";
  // The demo answer is fixed, so it does not need real city ids (ATI's example ids are used instead).
  const [fromId, toId] = demo ? [1, 3611] : await Promise.all([atiCityId(from, fetchImpl), atiCityId(to, fetchImpl)]);
  if (!fromId || !toId || fromId === toId) return null;
  const trucks = Math.max(1, Math.ceil(load.tonnes / TRUCK_T));
  const perTruck = load.tonnes / trucks;
  const body = {
    from_city: fromId,
    to_city: toId,
    car_type: Number(process.env.ATI_CAR_TYPE ?? 1),
    weight: Math.round(perTruck * 100) / 100,
    ...(load.m3 ? { volume: Math.round((load.m3 / trucks) * 10) / 10 } : {}),
    ...(load.km ? { distance: Math.round(load.km) } : {}),
    dogruz: perTruck >= 10 ? "ftl" : "dont-care",
    path_type: "one_way",
  };
  const r = await call<{ price_without_tax?: Price; price_with_tax?: Price; price_with_cash?: Price; is_approximated?: boolean | null }>(
    `/webapi/bazaar/v1/price_prediction_api${demo ? "?demo=true" : ""}`, body, fetchImpl,
  );
  if (!r) return null;
  // B2B deals are usually priced without VAT; fall back to the other forms of payment.
  const pick: [AtiQuote["vat"], Price][] = [["without", r.price_without_tax], ["with", r.price_with_tax], ["cash", r.price_with_cash]];
  const hit = pick.find(([, p]) => p && p.price > 0);
  if (!hit) return null;
  return { rub: hit[1]!.price * trucks, trucks, vat: hit[0], approximated: !!r.is_approximated, demo };
}
