/**
 * Registry of open sources by country (src/data/open-sources.json → OpenSource): official sites, tariffs, public price lists.
 * Every page is opened about once a month, politely: a few a day per site, robots.txt is obeyed. For a page with files the
 * list of files is compared, so a new edition of a tariff is noticed; otherwise the text of the page.
 */
import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import SEED from "@/data/open-sources.json";
import { AGENT } from "@/lib/open-tariffs/net";
import { decode, filePages, htmlLines, pageLinks, textDiff } from "@/lib/ai/text";

/** Country, level, topics, name, address, access, state at the first check, [kind, note]. */
type Seed = [string, string, string[], string, string, string, string, string?, string?];
const SEEDED = new Date("2026-12-22T09:00:00Z");
const PER_HOST = 25, PARALLEL = 8, MAX_BYTES = 3_000_000;

/** Puts new sources of the list into the database and renames known ones; results of checks stay. */
export async function syncSources(db: PrismaClient) {
  const have = new Map((await db.openSource.findMany({ select: { url: true, country: true, level: true, topics: true, name: true, access: true, kind: true, note: true } })).map((s) => [s.url, s]));
  const add = [];
  let changed = 0;
  for (const [country, level, topics, name, url, access, status, kind = "WATCH", note = null] of SEED as unknown as Seed[]) {
    const meta = { country, level, topics, name, access, kind, note };
    const old = have.get(url);
    if (!old) { add.push({ url, ...meta, status, checkedAt: SEEDED }); continue; }
    if (JSON.stringify({ ...old, url: undefined }) === JSON.stringify(meta)) continue;
    await db.openSource.update({ where: { url }, data: meta });
    changed++;
  }
  if (add.length) await db.openSource.createMany({ data: add, skipDuplicates: true });
  return { added: add.length, changed };
}

/** Rules of robots.txt for us: allowed unless the longest matching rule for "*" (or our name) forbids the path. */
export function robotsAllow(txt: string, path: string, agent = AGENT.split("/")[0]) {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const line of txt.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), v = m[2].trim();
    if (key === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      groups[groups.length - 1].agents.push(v.toLowerCase());
      open = true;
    } else {
      open = false;
      if (v) groups[groups.length - 1]?.rules.push({ allow: key === "allow", path: v });
    }
  }
  const own = groups.filter((g) => g.agents.includes(agent.toLowerCase()));
  const rules = (own.length ? own : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  const hit = rules.filter((r) => new RegExp(`^${r.path.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\$(?!$)/g, "\\$")}`).test(path)).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow))[0];
  return hit?.allow ?? true;
}

/** What to compare between two visits: files linked from the page, or its text without markup and numbers of the day. */
export function fingerprint(body: Buffer, type: string) {
  const h = (s: string | Buffer) => createHash("sha256").update(s).digest("hex").slice(0, 32);
  if (!/html/i.test(type)) return h(body);
  const html = body.toString("utf8");
  const files = [...new Set([...html.matchAll(/href=["']([^"']+\.(?:pdf|xlsx?|zip|csv|docx?|json|xml)(?:\?[^"']*)?)["']/gi)].map((m) => m[1].split("?")[0]))].sort();
  if (files.length) return h(files.join("\n"));
  return h(html.replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, "").replace(/<[^>]+>/g, " ").replace(/\d+/g, "").replace(/\s+/g, " "));
}

const SNAP_CHARS = 30_000, SNAP_LINKS = 300;
type Snapshot = { text: string; links: string[] };
async function snapshot(body: Buffer, type: string, url: string, whole: boolean): Promise<Snapshot> {
  if (/html/i.test(type)) {
    const html = decode(body, type);
    const links = pageLinks(html, url);
    // Addresses of files stand in the text: a new file under an old title is a change too.
    return { text: [...htmlLines(html), ...links.filter((l) => l.file).map((l) => `[файл] ${l.text} ${l.url}`)].join("\n").slice(0, SNAP_CHARS), links: links.map((l) => l.url).slice(0, SNAP_LINKS) };
  }
  const pages = whole ? await filePages(body, "файл", type, 15).catch(() => []) : [];
  return { text: pages.flatMap((p) => p.lines).join("\n").slice(0, SNAP_CHARS), links: [] };
}
export type SourceChange = { url: string; name: string; country: string; topics: string[]; level: string; added: string[]; removed: string[] };
const MONEY = /\d\s*(?:%|руб|₽|\$|€|£|¥|USD|EUR|RUB|CNY|TRY|KZT)|(?:USD|EUR|RUB|CNY|\$|€|£|¥)\s*\d/i;
/** What to tell about: another text or files, or the same text with other rates or prices. The number of the day is not a change. */
export function sourceDiff(before: string, after: string, hashChanged: boolean) {
  const d = textDiff(before, after);
  return d.added.length + d.removed.length > 0 && (hashChanged || (d.added.some((l) => MONEY.test(l)) && d.removed.some((l) => MONEY.test(l)))) ? d : null;
}

type Check = { status: "OK" | "CLOSED" | "GONE" | "ERROR"; http: number | null; hash?: string; snap?: Snapshot };
async function visit(url: string, robots: Map<string, Promise<string>>, f: typeof fetch): Promise<Check> {
  const u = new URL(url);
  const headers = { "user-agent": AGENT };
  try {
    if (!robots.has(u.origin)) robots.set(u.origin, f(`${u.origin}/robots.txt`, { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) }).then((r) => (r.ok && !/html/i.test(r.headers.get("content-type") ?? "") ? r.text() : "")).catch(() => ""));
    if (!robotsAllow(await robots.get(u.origin)!, u.pathname + u.search)) return { status: "CLOSED", http: null };
    const res = await f(url, { headers, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    if (!res.ok) { await res.body?.cancel(); return { status: res.status === 404 || res.status === 410 ? "GONE" : [401, 403, 429, 451].includes(res.status) ? "CLOSED" : "ERROR", http: res.status }; }
    const parts: Uint8Array[] = [];
    let size = 0;
    if (res.body) for await (const p of res.body as unknown as AsyncIterable<Uint8Array>) { parts.push(p); size += p.length; if (size > MAX_BYTES) break; }
    const body = Buffer.concat(parts), type = res.headers.get("content-type") ?? "";
    return { status: "OK", http: res.status, hash: fingerprint(body, type), snap: await snapshot(body, type, url, size <= MAX_BYTES).catch(() => undefined) };
  } catch {
    return { status: "ERROR", http: null };
  }
}

/** The sources checked the longest ago: about 1/28 of the list a day, so all of them within a month. */
export async function checkSources(db: PrismaClient, budgetMs = 60_000, opts: { limit?: number; fetchImpl?: typeof fetch; onChange?: (c: SourceChange) => Promise<unknown> } = {}) {
  const until = Date.now() + budgetMs;
  const total = await db.openSource.count();
  const limit = opts.limit ?? Math.ceil(total / 28);
  const old = await db.openSource.findMany({ where: { access: { not: "PAID" } }, orderBy: [{ checkedAt: { sort: "asc", nulls: "first" } }, { url: "asc" }], take: limit * 8 });
  const perHost = new Map<string, number>();
  const due = old.filter((s) => { const h = new URL(s.url).host, n = perHost.get(h) ?? 0; perHost.set(h, n + 1); return n < PER_HOST; }).slice(0, limit);
  const robots = new Map<string, Promise<string>>();
  const out = { checked: 0, changed: 0, failed: 0 };
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < due.length && Date.now() < until) {
      const s = due[next++];
      const r = await visit(s.url, robots, opts.fetchImpl ?? fetch);
      const changed = !!r.hash && !!s.hash && r.hash !== s.hash;
      await db.openSource.update({ where: { url: s.url }, data: { status: r.status, http: r.http, checkedAt: new Date(), ...(r.hash ? { hash: r.hash } : {}), ...(changed ? { changedAt: new Date() } : {}) } });
      if (r.snap?.text && s.level !== "WORLD") {
        // The pages of world bases are copies of one another: no history for them. \0 is not allowed in the database.
        const snap = { text: r.snap.text.replaceAll("\0", ""), links: r.snap.links };
        const before = await db.sourceSnapshot.findUnique({ where: { url: s.url } });
        const d = before && sourceDiff(before.text, snap.text, changed);
        if (d) await opts.onChange?.({ url: s.url, name: s.name, country: s.country, topics: s.topics, level: s.level, ...d }).catch(() => null);
        await db.sourceSnapshot.upsert({ where: { url: s.url }, create: { url: s.url, ...snap }, update: { ...snap, savedAt: new Date() } });
      }
      out.checked++;
      if (changed) out.changed++;
      if (r.status !== "OK") out.failed++;
    }
  }));
  return out;
}
