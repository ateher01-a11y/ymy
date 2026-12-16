/**
 * Test rate card for delivery estimates while carrier APIs are not connected: roubles per tonne-km and per m³-km
 * for each transport mode, a fixed part per tonne (loading, terminals, paperwork), speed and handling days.
 * A shipment pays the larger of its weight and its volume charge (like carriers' "chargeable weight"),
 * with a minimum chargeable weight per mode. Market scenarios scale the rates of each mode.
 */

export type RateMode = "ROAD" | "RAIL" | "SEA" | "AIR";
export const RATE_MODES: RateMode[] = ["ROAD", "RAIL", "SEA", "AIR"];
export type ModeRate = { perTonKm: number; perM3Km: number; fixedPerTon: number; minTons: number; kmPerDay: number; extraDays: number };
/** Transshipment: loading and unloading at each end of a sea, rail or air leg (stevedoring, terminal handling). */
export type Handling = { portPerTon: number; portPerTeu: number; railPerTon: number; railPerTeu: number; airPerTon: number };
/** Container shipping: a 20-foot box (TEU) priced per box-km plus a fixed part per box. */
export type ContainerRate = { teuTons: number; teuM3: number; seaPerTeuKm: number; seaFixedPerTeu: number; railPerTeuKm: number; railFixedPerTeu: number; roadPerTeuKm: number; roadFixedPerTeu: number };
export type RateCard = Record<RateMode, ModeRate> & { HANDLING: Handling; CONTAINER: ContainerRate };

/** Starting values, roubles (2026 market level, rounded): a 20 t truck at ~4.5 ₽/t·km is ~90 ₽/km. */
export const DEFAULT_RATES: RateCard = {
  ROAD: { perTonKm: 4.5, perM3Km: 1.2, fixedPerTon: 600, minTons: 1, kmPerDay: 600, extraDays: 1 },
  RAIL: { perTonKm: 2.2, perM3Km: 0.8, fixedPerTon: 800, minTons: 5, kmPerDay: 450, extraDays: 4 },
  SEA: { perTonKm: 0.9, perM3Km: 0.35, fixedPerTon: 1500, minTons: 1, kmPerDay: 550, extraDays: 4 },
  AIR: { perTonKm: 45, perM3Km: 7.5, fixedPerTon: 6000, minTons: 0.05, kmPerDay: 6000, extraDays: 2 },
  // Per end of a leg: a sea leg pays at the port of loading and at the port of discharge.
  HANDLING: { portPerTon: 650, portPerTeu: 15000, railPerTon: 300, railPerTeu: 6000, airPerTon: 8000 },
  // TEU: ~20 t / 33 m³ of cargo. Sea ~5 ₽ per box-km (China → St Petersburg ≈ 140 000 ₽ per TEU), rail ~30, truck ~100.
  CONTAINER: { teuTons: 20, teuM3: 33, seaPerTeuKm: 5, seaFixedPerTeu: 20000, railPerTeuKm: 30, railFixedPerTeu: 20000, roadPerTeuKm: 100, roadFixedPerTeu: 5000 },
};

/** Market scenarios: multipliers of each mode's rates, to see how prices and the catalog order react. */
export const SCENARIOS: Record<string, Partial<Record<RateMode | "HANDLING", number>>> = {
  normal: {},
  truckShortage: { ROAD: 1.4 },
  highSeason: { ROAD: 1.2, RAIL: 1.15, SEA: 1.3, HANDLING: 1.2 },
  cheapSea: { SEA: 0.6 },
  fuelUp: { ROAD: 1.15, RAIL: 1.08, SEA: 1.12, AIR: 1.25 },
  railDiscount: { RAIL: 0.75 },
  portCongestion: { HANDLING: 1.8, SEA: 1.1 },
};
export const SCENARIO_IDS = Object.keys(SCENARIOS);

/** Road and rail follow roads and tracks, longer than a straight line. */
export const ROUTE_FACTOR: Record<RateMode, number> = { ROAD: 1.25, RAIL: 1.3, SEA: 1, AIR: 1.1 };

export function effectiveRates(base: RateCard, scenario: string): RateCard {
  const k = SCENARIOS[scenario] ?? {};
  const out = { ...base } as RateCard;
  for (const m of RATE_MODES) {
    const f = k[m] ?? 1;
    out[m] = { ...base[m], perTonKm: base[m].perTonKm * f, perM3Km: base[m].perM3Km * f, fixedPerTon: base[m].fixedPerTon * f };
  }
  const c = base.CONTAINER, s = k.SEA ?? 1, r = k.RAIL ?? 1, d = k.ROAD ?? 1;
  out.CONTAINER = { ...c, seaPerTeuKm: c.seaPerTeuKm * s, seaFixedPerTeu: c.seaFixedPerTeu * s, railPerTeuKm: c.railPerTeuKm * r, railFixedPerTeu: c.railFixedPerTeu * r, roadPerTeuKm: c.roadPerTeuKm * d, roadFixedPerTeu: c.roadFixedPerTeu * d };
  const h = k.HANDLING ?? 1;
  out.HANDLING = Object.fromEntries(Object.entries(base.HANDLING).map(([key, v]) => [key, v * h])) as Handling;
  return out;
}

/** Merge a stored card over the defaults, ignoring anything that is not a positive number. */
export function normalizeCard(raw: unknown): RateCard {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown>>;
  const out = {} as RateCard;
  const pos = (v: unknown, d: number) => (typeof v === "number" && v >= 0 && Number.isFinite(v) ? v : d);
  for (const g of ["HANDLING", "CONTAINER"] as const) {
    const r = src[g] ?? {};
    out[g] = Object.fromEntries(Object.entries(DEFAULT_RATES[g]).map(([key, d]) => [key, pos(r[key], d)])) as never;
  }
  out.CONTAINER.teuTons = Math.max(1, out.CONTAINER.teuTons);
  out.CONTAINER.teuM3 = Math.max(1, out.CONTAINER.teuM3);
  for (const m of RATE_MODES) {
    const d = DEFAULT_RATES[m];
    const r = src[m] ?? {};
    const num = (k: keyof ModeRate) => (typeof r[k] === "number" && (r[k] as number) >= 0 && Number.isFinite(r[k]) ? (r[k] as number) : d[k]);
    out[m] = { perTonKm: num("perTonKm"), perM3Km: num("perM3Km"), fixedPerTon: num("fixedPerTon"), minTons: num("minTons"), kmPerDay: Math.max(1, num("kmPerDay")), extraDays: num("extraDays") };
  }
  return out;
}

export type LegCost = {
  rub: number; // total of the leg: fixed + distance + handling
  basis: "weight" | "volume" | "container";
  rate: number; // ₽ per t·km, m³·km or TEU·km, as the basis says
  chargeable: number; // tonnes, m³ or TEU
  fixedRub: number;
  handlingRub: number; // transshipment at both ends (0 for road)
  teus?: number;
  days: number;
};

/** Containers for a lot: by weight or by volume, whichever needs more boxes. */
export function teusFor(tons: number, m3: number | undefined, card: RateCard) {
  return Math.max(1, Math.ceil(Math.max(tons / card.CONTAINER.teuTons, (m3 ?? 0) / card.CONTAINER.teuM3) - 1e-9));
}

/** Loading plus unloading of a leg: ports for sea, terminals for rail, airports for air; road goes door to door. */
export function handlingCost(mode: RateMode, tons: number, teus: number | undefined, card: RateCard) {
  const h = card.HANDLING;
  if (mode === "ROAD") return 0;
  if (mode === "AIR") return 2 * h.airPerTon * tons;
  if (teus) return 2 * teus * (mode === "SEA" ? h.portPerTeu : h.railPerTeu);
  return 2 * tons * (mode === "SEA" ? h.portPerTon : h.railPerTon);
}

/**
 * Cost of one leg in roubles. General cargo: fixed part per chargeable tonne + distance × the larger of
 * (tonnes × ₽/t·km) and (m³ × ₽/m³·km), plus loading/unloading per tonne. Container: boxes × (fixed + distance ×
 * ₽/TEU·km) plus terminal handling per box. The cheaper of the two is taken (air has no containers).
 * `km` is the route distance already.
 */
export function legCost(mode: RateMode, tons: number, m3: number | undefined, km: number, card: RateCard): LegCost {
  const r = card[mode];
  const t = Math.max(tons, r.minTons);
  const byWeight = t * r.perTonKm;
  const byVolume = (m3 ?? 0) * r.perM3Km;
  const basis = byVolume > byWeight ? "volume" : "weight";
  const fixedRub = r.fixedPerTon * t;
  const handlingRub = handlingCost(mode, t, undefined, card);
  const days = Math.ceil(km / r.kmPerDay) + r.extraDays;
  const general: LegCost = { rub: Math.round(fixedRub + km * Math.max(byWeight, byVolume) + handlingRub), basis, rate: basis === "volume" ? r.perM3Km : r.perTonKm, chargeable: basis === "volume" ? m3 ?? 0 : t, fixedRub: Math.round(fixedRub), handlingRub: Math.round(handlingRub), days };
  if (mode === "AIR") return general;
  const c = card.CONTAINER;
  const teus = teusFor(tons, m3, card);
  const [perKm, fixed] = mode === "SEA" ? [c.seaPerTeuKm, c.seaFixedPerTeu] : mode === "RAIL" ? [c.railPerTeuKm, c.railFixedPerTeu] : [c.roadPerTeuKm, c.roadFixedPerTeu];
  const cHandling = handlingCost(mode, t, teus, card);
  const boxRub = teus * (fixed + km * perKm) + cHandling;
  if (boxRub >= general.rub) return general;
  return { rub: Math.round(boxRub), basis: "container", rate: perKm, chargeable: teus, fixedRub: Math.round(teus * fixed), handlingRub: Math.round(cHandling), teus, days: days + (mode === "ROAD" ? 0 : 1) };
}
