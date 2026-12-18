import { getRateCard } from "@/lib/rate-card";
import { SCENARIOS } from "@/lib/rates";

/** Test rate card (roubles): base rates, active market scenario and the rates in effect. Test data, no key needed. */
export async function GET() {
  const { base, scenario, card, updatedAt } = await getRateCard();
  return Response.json({ test: true, currency: "RUB", scenario, scenarios: SCENARIOS, base, effective: card, updatedAt });
}
