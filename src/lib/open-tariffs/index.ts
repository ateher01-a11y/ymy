/**
 * Whole official tariffs read from the publications of the countries themselves, without intermediary databases. Every feed
 * finds the newest edition on the official page, and loads it only when the edition has changed. All HS codes are kept in
 * TariffMeasure, not only those of today's products.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import type { Leaf } from "../tariff-live";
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

export async function loadFeed(db: PrismaClient, territory: string, net: Net = { fetch }) {
  const old = await db.tariffFeed.findUnique({ where: { territory } });
  try {
    const r = await FEEDS[territory].load(net, old?.status === "OK" ? old.version : null, !!old?.lines);
    if (!r.leaves) {
      await db.tariffFeed.update({ where: { territory }, data: { checkedAt: new Date() } });
      await db.tariffMeasure.updateMany({ where: { territory, source: "OPEN" }, data: { fetchedAt: new Date() } });
      return { territory, lines: old?.lines ?? 0, same: true };
    }
    checkLeaves(r.leaves, old?.lines ?? 0);
    await save(db, territory, r.leaves);
    const data = { status: "OK", version: r.version.slice(0, 200), lines: r.leaves.length, unread: r.leaves.filter((l) => l.m.some((m) => m.k === "mfn" && m.r.unread)).length + (r.bad?.length ?? 0), error: r.note ?? null, checkedAt: new Date(), loadedAt: new Date() };
    await db.tariffFeed.upsert({ where: { territory }, create: { territory, ...data }, update: data });
    return { territory, lines: data.lines };
  } catch (e) {
    // What was loaded before stays in use.
    const data = { status: "ERROR", error: String((e as Error).message ?? e).slice(0, 300), checkedAt: new Date() };
    await db.tariffFeed.upsert({ where: { territory }, create: { territory, ...data }, update: data });
    return { territory, lines: old?.lines ?? 0, error: data.error };
  }
}

/** Feeds never loaded, failed yesterday or due by their period: the oldest first, one after another within the time given. */
export async function loadDueFeeds(db: PrismaClient, budgetMs = 200_000, net?: Net) {
  const until = Date.now() + budgetMs;
  const have = new Map((await db.tariffFeed.findMany()).map((f) => [f.territory, f]));
  const age = (t: string) => Date.now() - (have.get(t)?.checkedAt.getTime() ?? 0);
  const due = Object.keys(FEEDS).filter((t) => age(t) > (have.get(t)?.status === "OK" ? FEEDS[t].days : 0.8) * 864e5).sort((a, b) => age(b) - age(a));
  const out: Awaited<ReturnType<typeof loadFeed>>[] = [];
  for (const t of due) {
    if (Date.now() > until) break;
    out.push(await loadFeed(db, t, net));
  }
  return out;
}
