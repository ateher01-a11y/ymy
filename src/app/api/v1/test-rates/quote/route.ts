import { cityById, distanceKm, landLinked } from "@/lib/geo";
import { seaKm } from "@/lib/sea";
import { RATE_MODES, ROUTE_FACTOR, legCost, modeFits, type RateMode } from "@/lib/rates";
import { getRateCard } from "@/lib/rate-card";

/**
 * Test rate API, a stand-in for carriers' rate APIs: price of one leg between two cities of the city list for each
 * transport mode (or ?mode=), by the test rate card. GET ?from=moscow&to=kazan&weight_t=20&volume_m3=60[&mode=ROAD].
 */
export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams;
  const from = cityById(sp.get("from"));
  const to = cityById(sp.get("to"));
  const tons = Number(sp.get("weight_t") ?? 1);
  const m3 = sp.get("volume_m3") ? Number(sp.get("volume_m3")) : undefined;
  if (!from || !to || from.id === to.id || !(tons > 0) || tons > 100000 || (m3 != null && !(m3 >= 0))) {
    return Response.json({ error: "invalid", hint: "from, to: city ids as in the region picker (moscow, spb, shanghai…); weight_t > 0" }, { status: 400 });
  }
  const want = sp.get("mode")?.toUpperCase();
  const modes = RATE_MODES.filter((m) => !want || m === want);
  const { card, scenario } = await getRateCard();
  const direct = distanceKm(from, to);
  const quotes = modes.flatMap((mode: RateMode) => {
    const km = mode === "SEA" ? (from.port && to.port ? seaKm(from, to) : null) : (mode === "AIR" || landLinked(from, to)) ? direct * ROUTE_FACTOR[mode] : null;
    if (km == null || !modeFits(mode, tons, card)) return []; // no route, or the lot is too big for the mode (e.g. 50 000 t by truck)
    const c = legCost(mode, tons, m3, Math.round(km), card);
    return [{
      mode, distance_km: Math.round(km), price_rub: c.rub, basis: c.basis, rate: c.rate,
      rate_unit: c.basis === "container" ? "RUB/TEU·km" : c.basis === "volume" ? "RUB/m3·km" : "RUB/t·km",
      chargeable: c.chargeable, teus: c.teus ?? null, bulk: !!c.bulk, fixed_rub: c.fixedRub, handling_rub: c.handlingRub, transit_days: c.days,
      per_ton_rub: Math.round(c.rub / tons), per_ton_km_rub: Math.round((c.rub / tons / km) * 100) / 100,
    }];
  });
  return Response.json({ test: true, scenario, from: from.id, to: to.id, weight_t: tons, volume_m3: m3 ?? null, quotes });
}
