import type { Leaf, Measure } from "../tariff-live";
import type { Rate } from "../tariff-rate";

/** What a feed returns. leaves null: the source has not changed since `version`. bad: lines that could not be read. */
export type FeedResult = { version: string; leaves: Leaf[] | null; bad?: string[]; note?: string };
export type Net = { fetch: typeof fetch };

/** Our own name in requests: sources can see who reads them and ask us to stop. */
export const AGENT = "ymy-tariff-reader/1.0";

/** Three attempts, also after 404: some sites answer it now and then for pages that exist. */
async function attempts<T>(net: Net, url: string, read: (res: Response) => T | Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await net.fetch(url, { cache: "no-store", headers: { "user-agent": AGENT }, signal: AbortSignal.timeout(90_000) });
      if (res.ok) return await read(res);
      if (attempt >= 2 || (res.status < 500 && ![404, 429].includes(res.status))) throw new Error(`HTTP ${res.status}`, { cause: "final" });
    } catch (e) {
      if (attempt >= 2 || (e as Error).cause === "final") throw new Error(`${(e as Error).message} ${url}`);
    }
    await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
  }
}
export const get = (net: Net, url: string) => attempts(net, url, (res) => res);
/** The whole body, read again when the connection breaks in the middle. */
export const getBytes = (net: Net, url: string) => attempts(net, url, async (res) => new Uint8Array(await res.arrayBuffer()));
export const getText = (net: Net, url: string) => attempts(net, url, (res) => res.text());

/** Preferences: one record per rate, without those that are no better than the general rate. */
export function prefs(list: { o: string[]; r: Rate | null }[], general: Rate): Measure[] {
  const by = new Map<string, Measure>();
  if (!general.pct && !general.sp && !general.unread) return [];
  const plain = !general.sp && !general.unread;
  for (const { o, r } of list) {
    if (!r || !o.length || (plain && !r.sp && r.pct >= general.pct) || JSON.stringify(r) === JSON.stringify(general)) continue;
    const key = JSON.stringify(r);
    const m = by.get(key) ?? { k: "pref" as const, o: [], r };
    m.o = [...new Set([...m.o, ...o])];
    by.set(key, m);
  }
  return [...by.values()];
}

/** UN list of the least developed countries, without those that left it by the end of 2026 (some importers keep them longer). */
export const LDC = "AF AO BJ BF BI KH CF TD KM CD DJ ER ET GM GN GW HT KI LS LR MG MW ML MR MZ MM NE RW SN SL SB SO SS SD TL TG TV UG TZ YE ZM".split(" ");
export const CPTPP = "AU BN CA CL GB JP MX MY NZ PE SG VN".split(" ");
export const ASEAN = "BN ID KH LA MM MY PH SG TH VN".split(" ");
export const EFTA = ["CH", "IS", "LI", "NO"];

/** Excel keeps dates as days since 1900. */
export function cellDate(v: string | undefined): string | null {
  const t = (v ?? "").trim();
  if (/^\d{5}(\.\d+)?$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 864e5).toISOString().slice(0, 10);
  const m = /^(\d\d)\/(\d\d)\/(\d{4})$/.exec(t);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}
export const pct = (v: string | undefined): Rate | null => {
  const n = Number((v ?? "").trim().replace(",", "."));
  return (v ?? "").trim() !== "" && Number.isFinite(n) ? { pct: Math.round(n * 100) / 100 } : null;
};
export const digits = (s: string | undefined) => (s ?? "").replace(/\D/g, "");
export const cellText = (html: string) => html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&").replace(/[\u200b\ufeff]/g, "").replace(/\u00a0/g, " ").trim();
