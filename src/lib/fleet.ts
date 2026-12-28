/**
 * Demo fleet for the home-page vessel map: invented ships on real shipping lanes.
 * Positions are computed from the clock (same on server and every browser), sped up so the motion is visible.
 * Live AIS can replace this later (see vesselPositions in the API route); the shape stays the same.
 */

export type ShipType = "container" | "tanker" | "bulk" | "roro" | "lng" | "general";
export type LatLon = [number, number];

export type Route = { id: string; from: string; to: string; fromRu: string; toRu: string; path: LatLon[] };

const R = (id: string, from: string, fromRu: string, to: string, toRu: string, path: LatLon[]): Route => ({ id, from, to, fromRu, toRu, path });

const BALTIC_OUT: LatLon[] = [[59.9, 26], [59.5, 22], [57.5, 19.5], [55.5, 15], [55.6, 12.7], [56.5, 11.7], [57.9, 10.8], [57.3, 7.5]];
const NORTHSEA_GIB: LatLon[] = [[54.5, 3.5], [51.0, 1.5], [50.0, -2.5], [48.5, -6], [45, -9.5], [43, -10], [37, -9.6], [36.0, -5.6]];
const MED_EAST: LatLon[] = [[37.5, 1], [38.0, 9.5], [37.3, 11.8], [36.0, 15.5], [35.5, 22], [36.5, 25.5]];
const AEGEAN_BOSPORUS: LatLon[] = [[39.5, 25.8], [40.2, 26.4], [40.8, 28.5], [41.1, 29.05]];
const BLACK_SEA_IN: LatLon[] = [[41.4, 29.2], [42.5, 32], [43.6, 35.5]];
const SUEZ_ASIA: LatLon[] = [[29.9, 32.6], [27.5, 34], [20, 38.5], [15, 42], [12.6, 43.3], [12.5, 52], [10, 70], [6, 82], [6, 95], [3, 100.5], [1.2, 104]];
const ASIA_NORTH: LatLon[] = [[3, 105], [8, 107], [15, 112], [21, 115.5], [24, 120], [28, 123]];
const ROTTERDAM_GIB: LatLon[] = [[51.9, 4.0], ...NORTHSEA_GIB.slice(1)];
const rev = (p: LatLon[]) => [...p].reverse();

export const ROUTES: Route[] = [
  R("spb-ist", "St. Petersburg", "Санкт-Петербург", "Istanbul", "Стамбул", [[59.93, 30.2], ...BALTIC_OUT, ...NORTHSEA_GIB, ...MED_EAST, ...AEGEAN_BOSPORUS]),
  R("nvr-mer", "Novorossiysk", "Новороссийск", "Mersin", "Мерсин", [[44.7, 37.8], ...rev(BLACK_SEA_IN), ...rev(AEGEAN_BOSPORUS), [36.5, 26.5], [35.8, 30], [36.75, 34.65]]),
  R("sha-rtm", "Shanghai", "Шанхай", "Rotterdam", "Роттердам", [[31.2, 122.0], ...rev(ASIA_NORTH), ...rev(SUEZ_ASIA), [31.5, 32.3], [33.5, 27], [35.5, 20], ...rev(MED_EAST).slice(2), [36.0, -5.6], ...rev(ROTTERDAM_GIB).slice(1)]),
  R("ssz-rtm", "Santos", "Сантус", "Rotterdam", "Роттердам", [[-24.0, -46.3], [-23, -41], [-13, -37], [-5, -34.5], [0, -30], [15, -25], [28, -17], [37, -11], [43, -10], [48.5, -6], [50, -2.5], [51, 1.5], [51.9, 4.0]]),
  R("lax-pus", "Los Angeles", "Лос-Анджелес", "Busan", "Пусан", [[33.7, -118.3], [35, -130], [40, -150], [42, -170], [41, 175], [37, 155], [34.5, 140], [33.5, 133], [34.3, 129.5], [35.1, 129.0]]),
  R("nyc-rtm", "New York", "Нью-Йорк", "Rotterdam", "Роттердам", [[40.5, -73.8], [40, -69], [42, -50], [47, -30], [49.5, -10], [50, -2.5], [51, 1.5], [51.9, 4.0]]),
  R("jea-bom", "Jebel Ali", "Джебель-Али", "Mumbai", "Мумбаи", [[25.0, 55.0], [26.3, 56.4], [24, 59], [20, 65], [18.9, 72.8]]),
  R("mmk-vvo", "Murmansk", "Мурманск", "Vladivostok", "Владивосток", [[69.0, 33.1], [70.5, 40], [70.8, 57.5], [72.5, 65], [75.5, 80], [77.6, 104], [76, 115], [74, 130], [73, 150], [70.5, 170], [66, -170], [62, -175], [55, 165], [50, 157], [46.5, 150.5], [45.8, 142.5], [43.1, 131.9]]),
  R("dur-sin", "Durban", "Дурбан", "Singapore", "Сингапур", [[-29.9, 31.1], [-31, 35], [-25, 50], [-10, 70], [-5, 95], [-6, 105.8], [-5, 107], [-1, 106], [1.2, 104]]),
  R("hou-los", "Houston", "Хьюстон", "Lagos", "Лагос", [[29.3, -94.8], [26, -90], [24, -83], [24.3, -81], [27, -79.7], [32, -75], [25, -55], [15, -35], [6, -15], [4, 3], [6.4, 3.4]]),
  R("nvr-jed", "Novorossiysk", "Новороссийск", "Jeddah", "Джидда", [[44.7, 37.8], ...rev(BLACK_SEA_IN), ...rev(AEGEAN_BOSPORUS), [36.5, 26.5], [33.5, 30], [31.3, 32.3], [29.9, 32.6], [27.5, 34], [21.5, 39.1]]),
  R("ulu-ham", "Ust-Luga", "Усть-Луга", "Hamburg", "Гамбург", [[59.7, 28.4], ...BALTIC_OUT.slice(0, 7), [57, 8], [55, 7.5], [53.9, 8.5], [53.55, 9.95]]),
  R("sin-syd", "Singapore", "Сингапур", "Sydney", "Сидней", [[1.2, 104], [-2, 107], [-6, 112], [-8.5, 115.8], [-15, 115], [-30, 113], [-35.5, 116], [-38, 130], [-39.5, 146], [-37, 150.5], [-33.9, 151.2]]),
  R("sha-lax", "Shanghai", "Шанхай", "Vancouver", "Ванкувер", [[31.2, 122.0], [33, 128], [35, 140], [42, 160], [48, 180], [50, -150], [49, -128], [48.4, -123.5], [49.3, -123.1]]),
];

export type Ship = { name: string; type: ShipType; flag: string; knots: number; route: string; phase: number; cargo: { en: string; ru: string }; port: string };

const S = (name: string, type: ShipType, flag: string, knots: number, route: string, phase: number, cargoEn: string, cargoRu: string, port: string): Ship =>
  ({ name, type, flag, knots, route, phase, cargo: { en: cargoEn, ru: cargoRu }, port });

/** Invented ship names (any match with a real vessel is accidental). */
export const SHIPS: Ship[] = [
  S("NEVA STAR", "container", "RU", 16, "spb-ist", 0.12, "Containers, 1 100 TEU", "Контейнеры, 1 100 TEU", "SAINT-PETERSBURG"),
  S("BOSPHORUS LINE", "container", "TR", 15, "spb-ist", 0.61, "Containers, 900 TEU", "Контейнеры, 900 TEU", "ISTANBUL"),
  S("KRONSHTADT", "general", "RU", 13, "spb-ist", 0.37, "Steel coils", "Стальной рулон", "SAINT-PETERSBURG"),
  S("KUBAN GRAIN", "bulk", "RU", 13, "nvr-mer", 0.2, "Wheat, 32 000 t", "Пшеница, 32 000 т", "NOVOROSSIYSK"),
  S("ANATOLIA", "tanker", "TR", 14, "nvr-mer", 0.72, "Diesel fuel, 40 000 t", "Дизельное топливо, 40 000 т", "MERSIN"),
  S("ORIENT BRIDGE", "container", "CN", 20, "sha-rtm", 0.05, "Containers, 14 000 TEU", "Контейнеры, 14 000 TEU", "SHANGHAI"),
  S("YANGTZE PEARL", "container", "CN", 19, "sha-rtm", 0.43, "Containers, 11 000 TEU", "Контейнеры, 11 000 TEU", "SHANGHAI"),
  S("MAAS TRADER", "container", "NL", 19, "sha-rtm", 0.78, "Containers, 9 000 TEU", "Контейнеры, 9 000 TEU", "ROTTERDAM"),
  S("SANTOS HARVEST", "bulk", "BR", 14, "ssz-rtm", 0.3, "Soybeans, 60 000 t", "Соя, 60 000 т", "SANTOS"),
  S("PACIFIC DAWN", "roro", "KR", 18, "lax-pus", 0.25, "Cars, 5 200 units", "Автомобили, 5 200 шт", "BUSAN"),
  S("HUDSON BAY", "lng", "US", 17, "nyc-rtm", 0.55, "LNG, 170 000 m³", "СПГ, 170 000 м³", "NEW YORK"),
  S("GULF FALCON", "tanker", "AE", 14, "jea-bom", 0.4, "Crude oil, 100 000 t", "Нефть, 100 000 т", "DUBAI"),
  S("ARKTIKA SEVER", "lng", "RU", 15, "mmk-vvo", 0.3, "LNG, 172 000 m³", "СПГ, 172 000 м³", "MURMANSK"),
  S("ZULU CAPE", "bulk", "ZA", 13, "dur-sin", 0.6, "Coal, 75 000 t", "Уголь, 75 000 т", "DURBAN"),
  S("LONE STAR", "tanker", "US", 14, "hou-los", 0.15, "Gasoline, 50 000 t", "Бензин, 50 000 т", "HOUSTON"),
  S("TAMAN", "bulk", "RU", 13, "nvr-jed", 0.5, "Barley, 45 000 t", "Ячмень, 45 000 т", "NOVOROSSIYSK"),
  S("LUGA EXPRESS", "container", "RU", 17, "ulu-ham", 0.35, "Containers, 1 400 TEU", "Контейнеры, 1 400 TEU", "UST-LUGA"),
  S("SOUTHERN CROSS", "general", "SG", 15, "sin-syd", 0.45, "Machinery, project cargo", "Оборудование, проектный груз", "SINGAPORE"),
  S("JADE HORIZON", "container", "CN", 21, "sha-lax", 0.68, "Containers, 8 500 TEU", "Контейнеры, 8 500 TEU", "SHANGHAI"),
];

/** Equirectangular map frame used by the land outline in src/data/world-land.ts. */
export const MAP_W = 1000;
export const MAP_H = 403;
const K = MAP_W / 360;
export const project = (lat: number, lon: number): [number, number] => [(((lon + 180) % 360) + 360) % 360 * K, (85 - lat) * K];

const toRad = (d: number) => (d * Math.PI) / 180;
function legKm(a: LatLon, b: LatLon) {
  const dLat = toRad(b[0] - a[0]);
  let dLon = b[1] - a[1];
  if (dLon > 180) dLon -= 360;
  if (dLon < -180) dLon += 360;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(toRad(dLon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export const routeKm = (r: Route) => r.path.slice(1).reduce((s, p, i) => s + legKm(r.path[i], p), 0);

/** Point and heading at share f (0..1) of the route, longitude kept continuous across the date line. */
export function pointAt(r: Route, f: number): { lat: number; lon: number; heading: number } {
  const legs = r.path.slice(1).map((p, i) => legKm(r.path[i], p));
  let d = f * legs.reduce((a, b) => a + b, 0);
  for (let i = 0; i < legs.length; i++) {
    if (d <= legs[i] || i === legs.length - 1) {
      const a = r.path[i], b = r.path[i + 1];
      let dLon = b[1] - a[1];
      if (dLon > 180) dLon -= 360;
      if (dLon < -180) dLon += 360;
      const t = legs[i] ? Math.min(1, d / legs[i]) : 0;
      const lat = a[0] + (b[0] - a[0]) * t;
      let lon = a[1] + dLon * t;
      if (lon > 180) lon -= 360;
      if (lon < -180) lon += 360;
      // heading on the flat map: 0 = east, clockwise
      const heading = (Math.atan2(-(b[0] - a[0]), dLon) * 180) / Math.PI;
      return { lat, lon, heading };
    }
    d -= legs[i];
  }
  const last = r.path[r.path.length - 1];
  return { lat: last[0], lon: last[1], heading: 0 };
}

/** One real hour passes in SPEEDUP/3600 seconds on the map (ships would look still otherwise). */
export const SPEEDUP = 3000;

export type ShipPosition = { ship: Ship; route: Route; lat: number; lon: number; heading: number; outbound: boolean; progress: number; etaHours: number };

/** Where each demo ship is at time `now` (ms): sailing the route there and back, at its own speed. */
export function fleetAt(now: number): ShipPosition[] {
  const byId = new Map(ROUTES.map((r) => [r.id, r]));
  return SHIPS.flatMap((ship) => {
    const route = byId.get(ship.route);
    if (!route) return [];
    const km = routeKm(route);
    const hours = (now / 3_600_000) * SPEEDUP;
    const voyageH = km / (ship.knots * 1.852);
    const cycle = (hours / voyageH / 2 + ship.phase) % 1; // 0..0.5 outbound, 0.5..1 back
    const outbound = cycle < 0.5;
    const progress = outbound ? cycle * 2 : (1 - cycle) * 2;
    const p = pointAt(route, progress);
    const heading = outbound ? p.heading : p.heading + 180;
    const etaHours = Math.round(voyageH * (outbound ? 1 - progress : progress));
    return [{ ship, route, lat: p.lat, lon: p.lon, heading, outbound, progress, etaHours }];
  });
}

/** Route as SVG path pieces, split where it crosses the date line. */
export function routePaths(r: Route): string[] {
  const parts: string[] = [];
  let cur = "";
  let prevX: number | null = null;
  for (const [lat, lon] of r.path) {
    const [x, y] = project(lat, lon);
    if (prevX !== null && Math.abs(x - prevX) > MAP_W / 2) {
      parts.push(cur);
      cur = "";
    }
    cur += `${cur ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`;
    prevX = x;
  }
  if (cur) parts.push(cur);
  return parts;
}
