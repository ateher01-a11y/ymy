/**
 * Whole official tariffs read from the publications of the countries themselves, without intermediary databases. Every feed
 * finds the newest edition on the official page, and loads it only when the edition has changed. All HS codes are kept in
 * TariffMeasure, not only those of today's products.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { createHash } from "node:crypto";
import type { Leaf } from "../tariff-live";
import { rateText, type Rate } from "../tariff-rate";
import { BR_PAGE, US_PAGE, caPage, loadBr, loadCa, loadUs } from "./america";
import { EAEU_PAGE, loadEaeu } from "./eaeu";
import type { FeedResult, Net } from "./net";
import { AU_PAGE, JP_PAGE, NO_PAGE, TR_PAGE, loadAu, loadJp, loadNo, loadTr } from "./world";

/** days: how often the page is looked at. */
export const FEEDS: Record<string, { page: string; days: number; load: (net: Net, previous?: string | null, loaded?: boolean) => Promise<FeedResult> }> = {
  EAEU: { page: EAEU_PAGE, days: 7, load: loadEaeu },
  US: { page: US_PAGE, days: 7, load: loadUs },
  TR: { page: TR_PAGE, days: 7, load: loadTr },
  JP: { page: JP_PAGE, days: 7, load: loadJp },
  CA: { page: caPage(new Date().getUTCFullYear()), days: 7, load: loadCa },
  BR: { page: BR_PAGE, days: 7, load: loadBr },
  NO: { page: NO_PAGE, days: 7, load: loadNo },
  AU: { page: AU_PAGE, days: 30, load: (net) => loadAu(net) }, // 97 pages without a common edition number
};

/** A tariff has at least this many lines and chapters; a shorter answer means that the source has changed its format. */
const MIN_LINES = 4000, MIN_CHAPTERS = 90;
export function checkLeaves(leaves: Leaf[], before: number) {
  const ch = new Set(leaves.map((l) => l.code.slice(0, 2))).size;
  if (leaves.length < MIN_LINES || ch < MIN_CHAPTERS || leaves.length < before * 0.6) throw new Error(`only ${leaves.length} lines in ${ch} chapters: the old tariff is kept`);
}

const general = (l: Leaf) => l.m.find((m) => m.k === "mfn" && !m.i && m.o.includes("*"))?.r;
export type RateChange = { code: string; before: Rate; now: Rate };
/** General rates that differ from those in use. A great share means a new layout of the source (another column is read) more often than a reform. */
export function compareLeaves(old: Leaf[], now: Leaf[]): { common: number; changes: RateChange[]; share: number } {
  const had = new Map(old.map((l) => [l.code, general(l)]));
  let common = 0;
  const changes: RateChange[] = [];
  for (const l of now) {
    const a = had.get(l.code), b = general(l);
    if (!a || !b) continue;
    common++;
    if (rateText(a) !== rateText(b)) changes.push({ code: l.code, before: a, now: b });
  }
  return { common, changes, share: common ? changes.length / common : 0 };
}
const MAX_SHARE = 0.15, MIN_COMMON = 500;
/** The same measures give the same mark on any day: the operator approves an edition by it. */
export const editionMark = (leaves: Leaf[]) => createHash("sha256").update(leaves.map((l) => `${l.code}:${JSON.stringify(l.m)}`).sort().join("\n")).digest("hex").slice(0, 16);

/** Rates besides the general one: own rates of a member of a union ("mfn KZ"), preferences by origin ("pref VN"), trade defence. */
export type SpecialChange = { family: string; before: number; now: number; changed: number };
const TOTAL = new Set(["antidumping", "countervailing", "additional"]);
function families(leaves: Leaf[]) {
  const out = new Map<string, Map<string, string>>();
  const put = (family: string, code: string, r: string) => { const f = out.get(family) ?? new Map<string, string>(); f.set(code, `${f.get(code) ?? ""}${r};`); out.set(family, f); };
  for (const l of leaves) for (const m of l.m) {
    if (m.k === "mfn") for (const i of m.i ?? []) put(`mfn ${i}`, l.code, rateText(m.r));
    else if (m.k === "pref") for (const o of m.o) put(`pref ${o}`, l.code, rateText(m.r));
    else if (TOTAL.has(m.k)) put(m.k, l.code, `${m.o.join(" ")} ${rateText(m.r)}${m.part ? " part" : ""}`);
  }
  return out;
}
export function compareSpecial(old: Leaf[], now: Leaf[]): SpecialChange[] {
  const a = families(old), b = families(now);
  return [...new Set([...a.keys(), ...b.keys()])].map((family) => {
    const x = a.get(family) ?? new Map<string, string>(), y = b.get(family) ?? new Map<string, string>();
    return { family, before: x.size, now: y.size, changed: [...y].filter(([c, r]) => x.has(c) && x.get(c) !== r).length };
  }).filter((f) => f.changed || f.before !== f.now);
}
/**
 * A list read wrongly shows itself by rates that vanish, by many other own rates of a member, or by a trade defence duty that spreads
 * over the tariff. Yearly steps of preferences are usual and are let through; a list that appears for the first time too.
 */
export function brokenSpecial(f: SpecialChange): boolean {
  if (f.before < 20) return false;
  if (f.now < f.before * 0.6) return true;
  if (f.family.startsWith("mfn ")) return f.before >= MIN_COMMON && f.changed > f.before * MAX_SHARE;
  return TOTAL.has(f.family) && f.now > f.before * 2 && f.now - f.before > 100;
}

export type Edition = { version: string; mark: string; leaves: Leaf[]; first: boolean; changes: RateChange[]; special: SpecialChange[]; common: number; held: string | null };
/** Watchers of the loaders (src/lib/ai): the network with a record of what was read, a check before saving, a report of a failure. */
export type FeedHooks = {
  net: (territory: string, net: Net) => Net;
  /** Returns why the edition must wait for the operator, or null. */
  check: (territory: string, e: Edition) => Promise<string | null>;
  failed: (territory: string, error: string, first: boolean) => Promise<void>;
};
const HELD = "waits for approval: ";
export const isHeld = (error: string | null | undefined) => !!error?.startsWith(HELD);

async function save(db: PrismaClient, territory: string, leaves: Leaf[]) {
  // The operator's own file wins over the publication.
  const own = new Set((await db.tariffMeasure.findMany({ where: { territory, source: "CSV" }, select: { hs: true } })).map((r) => r.hs));
  const by = new Map<string, Leaf[]>();
  for (const l of leaves) {
    const hs = l.code.slice(0, 6);
    if (!own.has(hs)) by.set(hs, [...(by.get(hs) ?? []), l]);
  }
  const rows = [...by].map(([hs, ls]) => ({ territory, hs, source: "OPEN", status: "OK", leaves: ls as unknown as Prisma.InputJsonValue }));
  await db.$transaction([
    db.tariffMeasure.deleteMany({ where: { territory, source: { not: "CSV" } } }),
    ...Array.from({ length: Math.ceil(rows.length / 400) }, (_, i) => db.tariffMeasure.createMany({ data: rows.slice(i * 400, i * 400 + 400) })),
  ]);
}

/** `accept`: the mark of an edition that the operator has approved. */
export async function loadFeed(db: PrismaClient, territory: string, net: Net = { fetch }, hooks?: FeedHooks, accept?: string) {
  const old = await db.tariffFeed.findUnique({ where: { territory } });
  try {
    const r = await FEEDS[territory].load(hooks?.net(territory, net) ?? net, old?.status === "OK" ? old.version : null, !!old?.lines);
    if (!r.leaves) {
      await db.tariffFeed.update({ where: { territory }, data: { checkedAt: new Date() } });
      await db.tariffMeasure.updateMany({ where: { territory, source: "OPEN" }, data: { fetchedAt: new Date() } });
      return { territory, lines: old?.lines ?? 0, same: true };
    }
    checkLeaves(r.leaves, old?.lines ?? 0);
    const inUse = (await db.tariffMeasure.findMany({ where: { territory, source: "OPEN" }, select: { leaves: true } })).flatMap((x) => x.leaves as unknown as Leaf[]);
    const diff = compareLeaves(inUse, r.leaves), mark = editionMark(r.leaves);
    if (accept !== mark) {
      let held = diff.common >= MIN_COMMON && diff.share > MAX_SHARE ? `${diff.changes.length} of ${diff.common} general rates have changed` : null;
      const special = compareSpecial(inUse, r.leaves), broken = special.filter(brokenSpecial);
      if (broken.length) held = [held, ...broken.map((f) => `${f.family}: ${f.before} codes before, ${f.now} now, ${f.changed} with another rate`)].filter(Boolean).join("; ");
      if (hooks && (!inUse.length || diff.changes.length || special.length)) held = (await hooks.check(territory, { version: r.version, mark, leaves: r.leaves, first: !inUse.length, changes: diff.changes, special, common: diff.common, held })) ?? held;
      if (held) throw new Error(`${HELD}${held}`);
    }
    await save(db, territory, r.leaves);
    const data = { status: "OK", version: r.version.slice(0, 200), lines: r.leaves.length, unread: r.leaves.filter((l) => l.m.some((m) => m.k === "mfn" && m.r.unread)).length + (r.bad?.length ?? 0), error: r.note ?? null, checkedAt: new Date(), loadedAt: new Date() };
    await db.tariffFeed.upsert({ where: { territory }, create: { territory, ...data }, update: data });
    return { territory, lines: data.lines };
  } catch (e) {
    // What was loaded before stays in use.
    const data = { status: "ERROR", error: String((e as Error).message ?? e).slice(0, 300), checkedAt: new Date() };
    await db.tariffFeed.upsert({ where: { territory }, create: { territory, ...data }, update: data });
    if (!isHeld(data.error)) await hooks?.failed(territory, data.error, old?.status !== "ERROR").catch(() => undefined);
    return { territory, lines: old?.lines ?? 0, error: data.error };
  }
}

/** Feeds never loaded, failed yesterday or due by their period: the oldest first, one after another within the time given. */
export async function loadDueFeeds(db: PrismaClient, budgetMs = 200_000, net?: Net, hooks?: FeedHooks) {
  const until = Date.now() + budgetMs;
  const have = new Map((await db.tariffFeed.findMany()).map((f) => [f.territory, f]));
  const age = (t: string) => Date.now() - (have.get(t)?.checkedAt.getTime() ?? 0);
  const due = Object.keys(FEEDS).filter((t) => age(t) > (have.get(t)?.status === "OK" ? FEEDS[t].days : 0.8) * 864e5).sort((a, b) => age(b) - age(a));
  const out: Awaited<ReturnType<typeof loadFeed>>[] = [];
  for (const t of due) {
    if (Date.now() > until) break;
    out.push(await loadFeed(db, t, net, hooks));
  }
  return out;
}
