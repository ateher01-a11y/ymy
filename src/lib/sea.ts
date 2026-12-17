import { distanceKm, type City } from "@/lib/geo";

/**
 * Sea distance between two ports along shipping lanes: a small graph of straits and canals
 * (Skagen, Dover, Gibraltar, Bosporus, Suez, Bab-el-Mandeb, Malacca, Panama, Cape of Good Hope...).
 * Ports are joined to the waypoints of their sea area and to other ports of the same area.
 */
type P = { lat: number; lon: number };
const W: Record<string, P> = {
  SKAGEN: { lat: 57.8, lon: 10.6 }, DOVER: { lat: 51.0, lon: 1.5 }, NORTHCAPE: { lat: 71.2, lon: 25.8 },
  GIB: { lat: 36.0, lon: -5.6 }, BOSPORUS: { lat: 41.1, lon: 29.0 }, SUEZ: { lat: 30.5, lon: 32.4 },
  BAB: { lat: 12.6, lon: 43.3 }, SRILANKA: { lat: 5.5, lon: 80.5 }, MALACCA: { lat: 1.3, lon: 103.8 },
  GOODHOPE: { lat: -35.0, lon: 20.0 }, ATLN: { lat: 38.0, lon: -40.0 }, PANAMA: { lat: 9.0, lon: -79.6 }, PACIFIC: { lat: 30.0, lon: -160.0 },
};
const LANES: [string, string][] = [
  ["SKAGEN", "DOVER"], ["SKAGEN", "NORTHCAPE"], ["DOVER", "GIB"], ["DOVER", "ATLN"], ["GIB", "ATLN"], ["GIB", "BOSPORUS"], ["GIB", "SUEZ"],
  ["BOSPORUS", "SUEZ"], ["SUEZ", "BAB"], ["BAB", "SRILANKA"], ["SRILANKA", "MALACCA"], ["GOODHOPE", "SRILANKA"], ["GOODHOPE", "GIB"],
  ["GOODHOPE", "ATLN"], ["ATLN", "PANAMA"], ["PANAMA", "PACIFIC"],
];
const AREA_WAYPOINTS: Record<string, string[]> = {
  BALTIC: ["SKAGEN"], ARCTIC: ["NORTHCAPE"], NWEU: ["SKAGEN", "DOVER"], BLACK: ["BOSPORUS"], MED: ["GIB", "SUEZ", "BOSPORUS"],
  RED: ["SUEZ", "BAB"], INDIAN: ["BAB", "SRILANKA", "GOODHOPE"], ASIA: ["MALACCA", "PACIFIC"], AMER_E: ["ATLN", "PANAMA", "GOODHOPE"],
  AMER_W: ["PANAMA", "PACIFIC"], AFRICA_W: ["GIB", "GOODHOPE", "ATLN"],
};
const AREA: Record<string, string> = {};
const put = (area: string, ids: string) => ids.split(" ").forEach((id) => (AREA[id] = area));
put("BALTIC", "spb ustluga kaliningrad helsinki riga klaipeda tallinn gdansk copenhagen");
put("ARCTIC", "murmansk arkhangelsk");
put("NWEU", "gothenburg oslo hamburg bremerhaven rotterdam antwerp lehavre london felixstowe dublin lisbon");
put("BLACK", "novorossiysk rostov taganrog odesa constanta varna batumi poti istanbul");
put("MED", "izmir mersin iskenderun piraeus genoa trieste marseille valencia barcelona algeciras alexandria portsaid haifa tangier algiers");
put("RED", "jeddah");
put("INDIAN", "dubai abudhabi jebelali dammam doha kuwait sohar bandarabbas mumbai nhavasheva mundra surat chennai kolkata karachi chittagong colombo mombasa djibouti durban");
put("ASIA", "vladivostok nakhodka vostochny shanghai ningbo guangzhou shenzhen tianjin qingdao dalian xiamen hongkong kaohsiung tokyo yokohama osaka busan incheon hcmc haiphong bangkok laemchabang singapore portklang jakarta surabaya manila sydney melbourne auckland");
put("AMER_E", "newyork savannah houston veracruz cartagena santos paranagua buenosaires montevideo");
put("AMER_W", "losangeles vancouver manzanillo callao valparaiso panama");
put("AFRICA_W", "lagos tema luanda casablanca");
put("CASPIAN", "astrakhan makhachkala aktau baku turkmenbashi");

export const seaArea = (port: City) => AREA[port.id] ?? null;
const COAST = 1.15;

/** Shipping-lane distance in km, or null when the ports are not joined by sea (e.g. Caspian to ocean). */
export function seaKm(a: City, b: City): number | null {
  const za = AREA[a.id], zb = AREA[b.id];
  if (!za || !zb) return null;
  if (za === "CASPIAN" || zb === "CASPIAN") return za === zb ? distanceKm(a, b) * COAST : null;
  const nodes: Record<string, P> = { ...W, A: a, B: b };
  const edges = new Map<string, [string, number][]>();
  const link = (x: string, y: string) => {
    const d = distanceKm(nodes[x], nodes[y]) * COAST;
    edges.set(x, [...(edges.get(x) ?? []), [y, d]]);
    edges.set(y, [...(edges.get(y) ?? []), [x, d]]);
  };
  LANES.forEach(([x, y]) => link(x, y));
  AREA_WAYPOINTS[za].forEach((w) => link("A", w));
  AREA_WAYPOINTS[zb].forEach((w) => link("B", w));
  if (za === zb || (za === "ASIA" && zb === "AMER_W") || (za === "AMER_W" && zb === "ASIA")) link("A", "B");
  // Dijkstra over a dozen nodes.
  const dist: Record<string, number> = { A: 0 };
  const done = new Set<string>();
  while (true) {
    let u: string | null = null;
    for (const [k, v] of Object.entries(dist)) if (!done.has(k) && (u === null || v < dist[u])) u = k;
    if (u === null) return null;
    if (u === "B") return Math.round(dist.B);
    done.add(u);
    for (const [v, d] of edges.get(u) ?? []) if (dist[u] + d < (dist[v] ?? Infinity)) dist[v] = dist[u] + d;
  }
}
