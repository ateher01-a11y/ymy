import { CITIES, type City } from "@/lib/geo";

export const TRACKING = ["booked", "picked_up", "departed", "in_transit", "transshipment", "customs", "arrived", "delivered", "delayed"] as const;
export type TrackingStatus = (typeof TRACKING)[number];
export const TRACK_MODES = ["SEA", "RAIL", "AIR", "ROAD"] as const;

/** ISO 6346 container number: owner code (3 letters + U/J/Z), 6 digits and a check digit. */
export function isContainer(ref: string) {
  return /^[A-Z]{3}[UJZ]\d{7}$/.test(ref);
}

export function containerCheckOk(ref: string) {
  if (!isContainer(ref)) return false;
  const val = (ch: string) => {
    if (/\d/.test(ch)) return Number(ch);
    // Letter values skip multiples of 11: A=10, B=12 … K=21, L=23 …
    let v = 10;
    for (let c = 65; c < ch.charCodeAt(0); c++) { v++; if (v % 11 === 0) v++; }
    return v;
  };
  const sum = [...ref.slice(0, 10)].reduce((s, ch, i) => s + val(ch) * 2 ** i, 0);
  return (sum % 11) % 10 === Number(ref[10]);
}

type Line = { name: string; url: string };
const LINES: [string[], Line][] = [
  [["MSKU", "MAEU", "MRKU", "MRSU", "MCAU", "MSAU"], { name: "Maersk", url: "https://www.maersk.com/tracking/{ref}" }],
  [["MSCU", "MEDU", "MSDU", "MSMU"], { name: "MSC", url: "https://www.msc.com/en/track-a-shipment?trackingNumber={ref}" }],
  [["CMAU", "CGMU", "APZU", "APHU"], { name: "CMA CGM", url: "https://www.cma-cgm.com/ebusiness/tracking/search?SearchBy=Container&Reference={ref}" }],
  [["HLCU", "HLXU", "HAMU", "UACU"], { name: "Hapag-Lloyd", url: "https://www.hapag-lloyd.com/en/online-business/track/track-by-container-solution.html?container={ref}" }],
  [["COSU", "CBHU", "CSNU", "CCLU", "OOLU"], { name: "COSCO / OOCL", url: "https://elines.coscoshipping.com/ebusiness/cargoTracking?trackingType=CONTAINER&number={ref}" }],
  [["EGLV", "EGHU", "EMCU", "EISU"], { name: "Evergreen", url: "https://ct.shipmentlink.com/servlet/TDB1_CargoTracking.do" }],
  [["ONEU", "ONEY", "NYKU", "MOLU", "KKFU"], { name: "ONE", url: "https://ecomm.one-line.com/one-ecom/manage-shipment/cargo-tracking?ctrack-field={ref}" }],
  [["ZIMU", "ZCSU"], { name: "ZIM", url: "https://www.zim.com/tools/track-a-shipment?consnumber={ref}" }],
  [["YMLU", "YMMU"], { name: "Yang Ming", url: "https://www.yangming.com/e-service/Track_Trace/track_trace_cargo_tracking.aspx" }],
  [["HDMU", "HMMU"], { name: "HMM", url: "https://www.hmm21.com/e-service/general/trackNTrace/TrackNTrace.do" }],
  [["FESU", "FSCU"], { name: "FESCO", url: "https://www.fesco.ru/en/clients/tracking/" }],
  [["SKLU", "SKHU"], { name: "Sinokor", url: "https://ebiz.sinokor.co.kr/Tracking" }],
];

const AIRLINES: Record<string, string> = { "555": "Aeroflot", "235": "Turkish Cargo", "176": "Emirates SkyCargo", "157": "Qatar Airways Cargo", "784": "China Southern", "999": "Air China Cargo", "172": "Cargolux", "020": "Lufthansa Cargo", "057": "Air France KLM", "074": "KLM", "160": "Cathay Cargo", "618": "Singapore Airlines", "988": "Asiana", "180": "Korean Air", "131": "JAL", "205": "ANA", "406": "UPS", "023": "FedEx", "615": "DHL" };

export type RefKind = { kind: "container"; checkOk: boolean; line: Line | null } | { kind: "awb"; airline: string | null } | { kind: "wagon" } | { kind: "other" };

/** What a reference looks like and where its carrier tracks it, when the platform has no events for it. */
export function classifyRef(raw: string): RefKind {
  const ref = normRef(raw);
  if (isContainer(ref)) {
    const line = LINES.find(([codes]) => codes.includes(ref.slice(0, 4)))?.[1] ?? null;
    return { kind: "container", checkOk: containerCheckOk(ref), line };
  }
  const awb = ref.replace(/-/g, "");
  if (/^\d{11}$/.test(awb)) return { kind: "awb", airline: AIRLINES[awb.slice(0, 3)] ?? null };
  if (/^\d{8}$/.test(ref)) return { kind: "wagon" };
  return { kind: "other" };
}

export const normRef = (raw: string) => raw.trim().toUpperCase().replace(/\s+/g, "").slice(0, 40);

/** Coordinates of a place named in a tracking event, by the portal's city and port list (English or Russian). */
export function placeOf(location: string | null | undefined): City | null {
  if (!location) return null;
  const l = location.toLowerCase();
  return CITIES.find((c) => l.includes(c.en.toLowerCase()) || l.includes(c.ru.toLowerCase())) ?? null;
}

/** OpenStreetMap embed around the points (no key needed). */
export function osmEmbed(points: { lat: number; lon: number }[]) {
  if (!points.length) return null;
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const pad = 3;
  const bbox = [Math.min(...lons) - pad, Math.min(...lats) - pad, Math.max(...lons) + pad, Math.max(...lats) + pad].map((v) => v.toFixed(3)).join(",");
  const last = points[points.length - 1];
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${last.lat},${last.lon}`;
}
