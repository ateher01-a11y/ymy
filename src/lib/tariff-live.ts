/**
 * Current import tariffs from official sources, by HS code of the portal's products:
 * - EU:  https://www.trade-tariff.service.gov.uk/xi/api/v2 (the EU tariff as applied in Northern Ireland), free, no key;
 * - GB:  the same service, /api/v2;
 * - US:  https://hts.usitc.gov/reststop/search, free, no key (some hosting networks get 403: then WITS is used);
 * - EAEU, US, CA, BR, TR, NO, JP, AU: whole tariffs from their official publications, see open-tariffs/;
 * - EAEU: also a CSV uploaded in Admin → Statistics, it wins over the publication.
 * Stored in TariffMeasure, refreshed weekly. TARIFF_API_URL and HTS_API_URL can point to a mock.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { parseRate, type Rate } from "./tariff-rate";
import { COLUMN_2, RUSSIA_RATES } from "./us-tariffs";

export type MeasureKind = "mfn" | "pref" | "antidumping" | "countervailing" | "additional" | "overQuota" | "quota" | "ban";
/** o: origins (ISO codes, "*" for every country), x: origins left out, i: only for these importing members of a union, r: rate,
 * part: only for a part of the goods under the code. */
export type Measure = { k: MeasureKind; o: string[]; x?: string[]; i?: string[]; r: Rate; part?: true };
/** One national tariff line under the HS code; notes: chapter 99 references (US). */
export type Leaf = { code: string; m: Measure[]; notes?: string[] };

const MAX_LEAVES = 12;
const WEEK = 7 * 864e5;
const KIND: Record<string, MeasureKind> = {
  "103": "mfn", "105": "mfn", "142": "pref", "145": "pref", "106": "pref",
  "551": "antidumping", "552": "antidumping", "553": "countervailing", "554": "countervailing",
  "695": "additional", "696": "overQuota", "277": "ban", "122": "quota", "143": "quota",
};

type Node = { id: string; type: string; attributes: Record<string, unknown>; relationships?: Record<string, { data?: { id: string; type: string } | { id: string; type: string }[] | null }> };
type Groups = Map<string, string[]>;

/** Country groups of the tariff: "2005" → [IN, ID, …]. */
export function parseGroups(json: { data: Node[] }): Groups {
  return new Map(json.data.map((g) => {
    const kids = g.relationships?.children_geographical_areas?.data;
    return [g.id, Array.isArray(kids) ? kids.map((k) => k.id) : []] as const;
  }));
}

/** Measures of one commodity of the EU / UK tariff. */
export function parseCommodity(code: string, json: { included?: Node[] }, groups: Groups): Leaf | null {
  const inc = json.included ?? [];
  const byId = new Map(inc.map((x) => [`${x.type}/${x.id}`, x]));
  const one = (m: Node, rel: string) => {
    const d = m.relationships?.[rel]?.data;
    return d && !Array.isArray(d) ? d : null;
  };
  const found = new Map<string, { k: MeasureKind; o: string[]; x: string[]; r: Rate; residual: boolean }>();
  for (const m of inc) {
    if (m.type !== "measure" || !m.attributes.import) continue;
    const k = KIND[one(m, "measure_type")?.id ?? ""];
    const area = one(m, "geographical_area")?.id;
    if (!k || !area) continue;
    const expr = one(m, "duty_expression");
    const text = String(byId.get(`duty_expression/${expr?.id}`)?.attributes.base ?? "");
    const r = k === "ban" ? { pct: 0 } : parseRate(text);
    if (!r) continue; // "see the conditions": no rate of its own
    const ex = m.relationships?.excluded_countries?.data;
    const x = Array.isArray(ex) ? ex.map((e) => e.id) : [];
    const o = area === "1011" ? ["*"] : groups.get(area)?.length ? groups.get(area)! : [area];
    // Trade defence is set by producer (additional codes): keep the rate of "all other companies", the highest otherwise.
    const add = one(m, "additional_code");
    const addCode = String(byId.get(`additional_code/${add?.id}`)?.attributes.code ?? "");
    const residual = addCode.endsWith("999");
    const key = `${k}|${area}`;
    const old = found.get(key);
    if (old && k !== "mfn" && k !== "quota" && (old.residual || (!residual && size(old.r) >= size(r)))) continue;
    if (old && (k === "mfn" || k === "quota") && size(old.r) >= size(r)) continue;
    found.set(key, { k, o, x, r, residual });
  }
  if (!found.size) return null;
  // Preferences of many countries usually share a rate: one record per rate.
  const out: Measure[] = [];
  const pref = new Map<string, Measure>();
  for (const f of found.values()) {
    if (f.k !== "pref") { out.push({ k: f.k, o: f.o, ...(f.x.length ? { x: f.x } : {}), r: f.r }); continue; }
    const key = JSON.stringify(f.r);
    const g = pref.get(key) ?? { k: "pref" as const, o: [], r: f.r };
    g.o = [...new Set([...g.o, ...f.o.filter((c) => !f.x.includes(c))])];
    pref.set(key, g);
  }
  return { code, m: [...out, ...pref.values()] };
}
const size = (r: Rate) => r.pct + (r.sp ? (r.sp.amount / r.sp.of) * (r.sp.per === "kg" ? 100 : 1) : 0);

type HtsRow = { htsno?: string; general?: string; special?: string; other?: string; footnotes?: { value?: string }[] | null };
const PROGRAMS: Record<string, string[]> = { S: ["CA", "MX"], "S+": ["CA", "MX"], P: ["CR", "DO", "SV", "GT", "HN", "NI"], "P+": ["CR", "DO", "SV", "GT", "HN", "NI"] };

/** Tariff lines of the US Harmonized Tariff Schedule under an HS code. */
export function parseHts(hs: string, rows: HtsRow[]): Leaf[] {
  const out: Leaf[] = [];
  const digits = (s?: string) => (s ?? "").replace(/\D/g, "");
  for (const row of rows) {
    const code = digits(row.htsno);
    if (!code.startsWith(hs) || !row.general?.trim()) continue;
    const mfn = parseRate(row.general);
    if (!mfn) continue;
    // Footnotes sit on the 10-digit rows too: take those of every row under this line.
    const notes = [...new Set(rows.filter((q) => digits(q.htsno).startsWith(code)).flatMap((q) => (q.footnotes ?? []).flatMap((f) => f.value?.match(/9903\.\d\d\.\d\d/g) ?? [])))];
    const m: Measure[] = [{ k: "mfn", o: ["*"], x: COLUMN_2, r: mfn }];
    // Many Russian goods pay a flat rate instead of column 2, by the footnote of the line.
    const russia = notes.map((n) => RUSSIA_RATES[n]).find((pct) => pct != null);
    const col2 = parseRate(row.other);
    if (col2) m.push({ k: "mfn", o: russia == null ? COLUMN_2 : COLUMN_2.filter((c) => c !== "RU"), r: col2 });
    if (russia != null) m.push({ k: "mfn", o: ["RU"], r: { pct: russia } });
    for (const s of (row.special ?? "").matchAll(/([^()]+)\(([^)]*)\)/g)) {
      const r = parseRate(s[1].trim());
      const o = s[2].split(",").map((c) => c.trim()).flatMap((c) => PROGRAMS[c] ?? (/^[A-Z]{2}$/.test(c) ? [c] : []));
      if (r && o.length) m.push({ k: "pref", o, r });
    }
    out.push({ code, m, notes });
  }
  return out;
}

/**
 * Operator's CSV for a territory: code; rate; kind; origins. Kind is empty (general duty) or one of MeasureKind; origins are
 * ISO codes separated by spaces, empty = every country. "8703238981;15%", "7304110008;20%;antidumping;CN UA".
 */
export function parseTariffCsv(text: string): { leaves: Leaf[]; errors: string[] } {
  const by = new Map<string, Leaf>();
  const errors: string[] = [];
  const kinds: string[] = ["mfn", "pref", "antidumping", "countervailing", "additional", "overQuota", "quota", "ban"];
  text.replace(/^\uFEFF/, "").split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const [c = "", rate = "", kind = "", origins = ""] = line.split(/[;\t]/).map((x) => x.trim().replace(/^"|"$/g, ""));
    const code = c.replace(/\D/g, "");
    if (!code && i === 0) return; // header
    const k = kind || "mfn";
    const r = k === "ban" ? { pct: 0 } : parseRate(/^[\d.,]+$/.test(rate) ? `${rate}%` : rate);
    const o = origins ? origins.toUpperCase().split(/[\s,]+/).filter(Boolean) : ["*"];
    if (code.length < 6 || code.length > 10 || !r || !kinds.includes(k) || o.some((x) => x !== "*" && !/^[A-Z]{2}$/.test(x))) { errors.push(`${i + 1}: ${line.slice(0, 80)}`); return; }
    const leaf = by.get(code) ?? { code, m: [] };
    leaf.m.push({ k: k as MeasureKind, o, r });
    by.set(code, leaf);
  });
  return { leaves: [...by.values()], errors };
}

export async function saveTariffCsv(db: PrismaClient, territory: string, leaves: Leaf[]) {
  const by = new Map<string, Leaf[]>();
  for (const l of leaves) by.set(l.code.slice(0, 6), [...(by.get(l.code.slice(0, 6)) ?? []), l]);
  await db.$transaction([
    db.tariffMeasure.deleteMany({ where: { territory, OR: [{ source: "CSV" }, { hs: { in: [...by.keys()] } }] } }),
    db.tariffMeasure.createMany({ data: [...by].map(([hs, ls]) => ({ territory, hs, source: "CSV", status: "OK", leaves: ls as unknown as Prisma.InputJsonValue })) }),
    // Codes that are not in the new file come back from the official publication at its next check.
    db.tariffFeed.updateMany({ where: { territory }, data: { version: null, checkedAt: new Date(0) } }),
  ]);
  return by.size;
}

// ---------- Loading ----------

type Opts = { fetchImpl?: typeof fetch; tariffBase?: string; htsBase?: string };
class NotFound extends Error {}

async function getJson(url: string, f: typeof fetch) {
  for (let attempt = 0; ; attempt++) {
    const res = await f(url, { cache: "no-store", headers: { accept: "application/json" }, signal: AbortSignal.timeout(30000) });
    if (res.status === 404) throw new NotFound(url);
    if (res.ok) return res.json();
    // 429: the service asks to slow down; wait as long as it says (up to 30 s) and try again.
    const slow = res.status === 429;
    if (attempt >= (slow ? 4 : 1) || (!slow && res.status < 500)) throw new Error(`${res.status} ${url}`);
    const asked = Number(res.headers.get("retry-after")) * 1000;
    await new Promise((r) => setTimeout(r, slow ? Math.min(asked || 5000 * (attempt + 1), 30_000) : 1500));
  }
}

/** Declarable codes under an HS heading or subheading: one per HS6 first, then the rest, MAX_LEAVES at most. */
export function pickLeaves(hs: string, heading: { data: Node; included?: Node[] }): string[] {
  const all = (heading.included ?? []).filter((x) => x.type === "commodity" && x.attributes.leaf && String(x.attributes.goods_nomenclature_item_id).startsWith(hs)).map((x) => String(x.attributes.goods_nomenclature_item_id));
  if (!all.length) return heading.data.attributes.declarable ? [hs.slice(0, 4).padEnd(10, "0")] : [];
  const seen = new Set<string>();
  const first = all.filter((c) => !seen.has(c.slice(0, 6)) && seen.add(c.slice(0, 6)));
  return [...new Set([...first, ...all])].slice(0, MAX_LEAVES);
}

/** Territories whose official tariff is read: by code from the Trade Tariff API, or whole (open-tariffs). */
export const OFFICIAL = ["EU", "GB", "EAEU", "US", "CA", "BR", "TR", "NO", "JP", "AU"];
export const LIVE_TERRITORIES = ["EU", "GB", "US"] as const;

export async function fetchLeaves(territory: string, hs: string, groups: Groups, opts: Opts = {}): Promise<Leaf[]> {
  const f = opts.fetchImpl ?? fetch;
  if (territory === "US") {
    const base = (opts.htsBase ?? process.env.HTS_API_URL ?? "https://hts.usitc.gov").replace(/\/$/, "");
    const key = hs.length > 4 ? `${hs.slice(0, 4)}.${hs.slice(4, 6)}` : hs;
    return parseHts(hs, (await getJson(`${base}/reststop/search?keyword=${key}`, f)) as HtsRow[]).slice(0, 60);
  }
  const base = tariffBase(territory, opts);
  const codes = pickLeaves(hs, await getJson(`${base}/headings/${hs.slice(0, 4)}`, f));
  const out: Leaf[] = [];
  for (const c of codes) {
    const leaf = parseCommodity(c, await getJson(`${base}/commodities/${c}`, f), groups);
    if (leaf) out.push(leaf);
  }
  return out;
}
const tariffBase = (territory: string, opts: Opts) => `${(opts.tariffBase ?? process.env.TARIFF_API_URL ?? "https://www.trade-tariff.service.gov.uk").replace(/\/$/, "")}${territory === "EU" ? "/xi" : ""}/api/v2`;

/** HS key of a product code: the international part, 6 digits (4 when that is all we have). */
export const hsKey = (hs: string | null | undefined) => {
  const h = (hs ?? "").replace(/\D/g, "");
  return h.length >= 6 ? h.slice(0, 6) : h.length >= 4 ? h.slice(0, 4) : null;
};

/** Loads measures that are missing or older than a week for the HS codes of the products on the portal. */
export async function loadDueMeasures(db: PrismaClient, budgetMs = 240_000, opts: Opts = {}) {
  const until = Date.now() + budgetMs;
  const rows = await db.product.findMany({ where: { hsCode: { not: null } }, select: { hsCode: true }, distinct: ["hsCode"] });
  const keys = [...new Set(rows.map((r) => hsKey(r.hsCode)).filter((x): x is string => !!x))].sort();
  const have = new Map((await db.tariffMeasure.findMany({ select: { territory: true, hs: true, status: true, fetchedAt: true } })).map((m) => [`${m.territory}|${m.hs}`, m]));
  const result: Record<string, { ok: number; none: number; failed: number; left: number; error?: string }> = {};
  const load = async (t: (typeof LIVE_TERRITORIES)[number]) => {
    const stat = (result[t] = { ok: 0, none: 0, failed: 0, left: 0 } as (typeof result)[string]);
    const age = (k: string) => have.get(`${t}|${k}`)?.fetchedAt.getTime() ?? 0;
    const due = keys.filter((k) => have.get(`${t}|${k}`)?.status === "ERROR" || Date.now() - age(k) > WEEK).sort((a, b) => age(a) - age(b));
    let groups: Groups = new Map();
    if (t !== "US" && due.length) {
      try { groups = parseGroups(await getJson(`${tariffBase(t, opts)}/geographical_areas`, opts.fetchImpl ?? fetch)); }
      catch (e) { stat.error = String(e); stat.left = due.length; return; }
    }
    let next = 0, inRow = 0;
    const worker = async () => {
      // Five failures in a row: the source is closed for us now, no use in asking on.
      while (next < due.length && Date.now() < until && inRow < 5) {
        const hs = due[next++];
        try {
          const leaves = await fetchLeaves(t, hs, groups, opts);
          const data = { source: t === "EU" ? "XI" : t === "GB" ? "UK" : "USITC", status: leaves.length ? "OK" : "NODATA", leaves: leaves as unknown as Prisma.InputJsonValue, fetchedAt: new Date() };
          await db.tariffMeasure.upsert({ where: { territory_hs: { territory: t, hs } }, create: { territory: t, hs, ...data }, update: data });
          if (leaves.length) stat.ok++; else stat.none++;
          inRow = 0;
        } catch (e) {
          if (e instanceof NotFound) {
            const data = { source: "XI", status: "NODATA", fetchedAt: new Date() };
            await db.tariffMeasure.upsert({ where: { territory_hs: { territory: t, hs } }, create: { territory: t, hs, ...data }, update: data });
            stat.none++;
            continue;
          }
          // Keep what was loaded before; a failed first load is retried next time.
          stat.failed++; inRow++;
          stat.error = String(e).slice(0, 200);
        }
      }
    };
    await Promise.all([worker(), worker()]);
    stat.left = due.length - stat.ok - stat.none;
  };
  // The EU and UK tariffs live on one service with one request limit: one after the other.
  // The US tariff is asked by code only until the whole of it is loaded (open-tariffs).
  const whole = await db.tariffFeed.findUnique({ where: { territory: "US" } });
  await Promise.all([load("EU").then(() => load("GB")), whole?.loadedAt ? null : load("US")]);
  return result;
}
