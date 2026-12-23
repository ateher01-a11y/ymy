"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin } from "@/lib/admin";
import { hasLocale, type Locale } from "@/lib/i18n";
import { DEFAULT_RATES, RATE_MODES, SCENARIO_IDS, effectiveRates, normalizeCard } from "@/lib/rates";
import { RATES_TAG, getRateCard } from "@/lib/rate-card";
import { MARKET_TAG } from "@/lib/goods";
import { deleteTestTrips, generateTestTrips } from "@/lib/test-trips";

const langOf = (fd: FormData): Locale => (hasLocale(String(fd.get("lang"))) ? (String(fd.get("lang")) as Locale) : "en");
const back = (lang: Locale, msg: string) => {
  revalidatePath(`/${lang}`, "layout");
  updateTag(RATES_TAG); // the reference table on /freight is a cached read
  updateTag(MARKET_TAG); // test trips show in the cached lists of /logistics and /schedules
  redirect(`/${lang}/admin?tab=rates&done=${msg}`);
};

/** Saves the test rate card and the market scenario (fields named MODE.key, HANDLING.key, CONTAINER.key). */
export async function saveRateCard(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const raw: Record<string, Record<string, number>> = {};
  for (const [k, v] of fd.entries()) {
    const [group, key] = k.split(".");
    if (!key || ![...RATE_MODES, "HANDLING", "CONTAINER"].includes(group)) continue;
    const n = Number(String(v).replace(",", "."));
    if (String(v).trim() !== "" && Number.isFinite(n)) (raw[group] ??= {})[key] = n;
  }
  const scenario = SCENARIO_IDS.includes(String(fd.get("scenario"))) ? String(fd.get("scenario")) : "normal";
  const rates = fd.get("reset") ? DEFAULT_RATES : normalizeCard(raw);
  await db.freightRateCard.upsert({ where: { id: "default" }, create: { id: "default", scenario, rates }, update: { scenario, rates } });
  back(lang, fd.get("reset") ? "reset" : "saved");
}

/** Only switches the market scenario (quick buttons). */
export async function setScenario(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const scenario = SCENARIO_IDS.includes(String(fd.get("scenario"))) ? String(fd.get("scenario")) : "normal";
  const row = await db.freightRateCard.findUnique({ where: { id: "default" } });
  await db.freightRateCard.upsert({ where: { id: "default" }, create: { id: "default", scenario, rates: DEFAULT_RATES }, update: { scenario, rates: row?.rates ?? DEFAULT_RATES } });
  back(lang, "saved");
}

export async function createTestTrips(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const count = Math.min(500, Math.max(10, Number(fd.get("count")) || 100));
  const { base, scenario } = await getRateCard();
  const n = await generateTestTrips(count, effectiveRates(base, scenario));
  back(lang, `trips${n}`);
}

export async function removeTestTrips(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  await deleteTestTrips();
  back(lang, "tripsDeleted");
}

/** Admin → Statistics: load export statistics from the UN Comtrade API now. */
export async function refreshTradeStats(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const { headingsToLoad, refreshComtrade } = await import("@/lib/comtrade");
  const { STAT_HS } = await import("@/lib/export-stats");
  const r = await refreshComtrade(db, await headingsToLoad(db, STAT_HS));
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin?tab=stats&done=${r.ok ? `ok${r.headings}-${r.rows}` : r.error === "http" ? `http${r.status}` : r.error}`);
}

/** Admin → Currencies: pull forex and crypto exchange rates now. */
export async function refreshRates(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const [{ refreshFx }, { refreshCrypto }] = await Promise.all([import("@/lib/fx-refresh"), import("@/lib/crypto-rates")]);
  const [r, c] = await Promise.all([refreshFx(db), refreshCrypto(db)]);
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin?tab=currencies&done=${r.ok ? `ok${r.updated}` : "fail"}&crypto=${encodeURIComponent(c.ok ? `ok:${c.updated}:${c.source}` : "fail")}`);
}

/** Admin → Currencies: conversion and transfer cost per currency, percent (fields spread.<CODE>). */
export async function saveSpreads(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  for (const [k, v] of fd.entries()) {
    if (!k.startsWith("spread.")) continue;
    const n = Number(String(v).replace(",", "."));
    if (!Number.isFinite(n) || n < 0 || n > 50) continue;
    await db.currencyRate.updateMany({ where: { quote: k.slice(7) }, data: { spreadPct: n } });
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin?tab=currencies&done=saved`);
}

/** Admin → Statistics: load the official EU and UK tariffs for the products' HS codes now. */
export async function loadMeasures(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const { loadDueMeasures } = await import("@/lib/tariff-live");
  const r = await loadDueMeasures(db, 240_000);
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin?tab=stats&measures=${encodeURIComponent(Object.entries(r).map(([t, x]) => `${t}: ${x.ok}${x.left ? ` (−${x.left})` : ""}${x.error ? ` ${x.error}` : ""}`).join("; "))}`);
}

/** Admin → Statistics: check the official tariffs that are due and a part of the source registry now. */
export async function checkOpenSources(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const { loadDueFeeds } = await import("@/lib/open-tariffs");
  const { checkSources, syncSources } = await import("@/lib/open-sources");
  const { feedHooks, sourceChanged } = await import("@/lib/ai");
  await syncSources(db);
  const feeds = await loadDueFeeds(db, 120_000, undefined, await feedHooks());
  const s = await checkSources(db, 60_000, { onChange: sourceChanged });
  revalidatePath(`/${lang}`, "layout");
  const list = [...feeds.map((f) => `${f.territory}: ${f.lines}${"error" in f ? ` (${f.error})` : ""}`), `+${s.checked}`];
  redirect(`/${lang}/admin?tab=stats&sources=${encodeURIComponent(list.join("; ").slice(0, 500))}#open-sources`);
}

/** Admin → Statistics: the EAEU tariff from a CSV exported from Alta, TKS or another base. Replaces the previous file. */
export async function uploadEaeuTariff(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const f = fd.get("file");
  const { parseTariffCsv, saveTariffCsv } = await import("@/lib/tariff-live");
  let msg = "empty";
  if (f instanceof File && f.size > 0 && f.size < 900_000) {
    const { leaves, errors } = parseTariffCsv(await f.text());
    // A file with many unreadable lines is probably in another format: keep the old tariff.
    if (leaves.length && errors.length <= leaves.length / 10) {
      await saveTariffCsv(db, "EAEU", leaves);
      msg = `EAEU: ${leaves.length}${errors.length ? `, −${errors.length} (${errors.slice(0, 3).join(" | ")})` : ""}`;
    } else if (errors.length) msg = `error: ${errors.slice(0, 5).join(" | ")}`;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin?tab=stats&measures=${encodeURIComponent(msg.slice(0, 500))}`);
}

/** Admin → Statistics: load import tariffs for the next 8 customs territories now. */
export async function loadTariffs(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const { loadDueTariffs } = await import("@/lib/wits");
  const r = await loadDueTariffs(db, Infinity, {}, 240_000);
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin?tab=stats&tariffs=${encodeURIComponent(r.map((x) => `${x.territory}:${x.status}`).join(",") || "none")}`);
}

/** Admin → Statistics: load world commodity prices (World Bank Pink Sheet) now. */
export async function refreshWorldPrices(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const { refreshPinkSheet } = await import("@/lib/pink-sheet");
  const r = await refreshPinkSheet(db);
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin?tab=stats&world=${encodeURIComponent(r.ok ? `ok:${r.series}:${r.lastMonth}` : `err:${r.error}`)}`);
}
