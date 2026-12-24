"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { SETTINGS_TAG, setSetting } from "@/lib/settings";
import { resetDemoMode } from "@/lib/db";
import { revalidatePath, updateTag } from "next/cache";
import { CATALOG_TAG } from "@/lib/goods";
import { BANK_SERVICES } from "@/lib/trade-costs";
import { hasLocale } from "@/lib/i18n";
import { COST_DEFAULTS } from "@/lib/landed-cost";

const num = (v: FormDataEntryValue | null) => {
  const n = Number(String(v ?? "").replace(",", ".").trim());
  return String(v ?? "").trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
};

/** Admin: platform commission rate and bank tariff overrides. */
export async function saveFinanceSettings(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  await requireAdmin(lang);
  const rate = num(fd.get("commissionRate"));
  if (rate != null && rate <= 50) await setSetting("commissionRate", String(rate));
  updateTag(SETTINGS_TAG); // pricing and legal pages show the rate from a cached read
  const over: Record<string, { pct?: number; minUsd?: number; maxUsd?: number; flatUsd?: number }> = {};
  for (const id of Object.keys(BANK_SERVICES)) {
    const o: Record<string, number> = {};
    for (const k of ["pct", "minUsd", "maxUsd", "flatUsd"]) {
      const v = num(fd.get(`${id}_${k}`));
      if (v != null) o[k] = v;
    }
    over[id] = o;
  }
  await setSetting("bankServices", JSON.stringify(over));
  redirect(`/${lang}/admin?tab=finance&done=1`);
}

/** Admin: parameters of the full cost sheet (customs, certificates, inspection, port, special cargo, money). */
export async function saveTradeCosts(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  await requireAdmin(lang);
  const over: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(COST_DEFAULTS)) {
    if (typeof v !== "number") continue;
    const n = num(fd.get(`tc_${k}`));
    if (n != null && n !== v) over[k] = n;
  }
  const money: Record<string, number> = {};
  for (const [cur, v] of Object.entries(COST_DEFAULTS.moneyPct)) {
    const n = num(fd.get(`money_${cur}`));
    if (n != null && n !== v && n <= 200) money[cur] = n;
  }
  if (Object.keys(money).length) over.moneyPct = money;
  await setSetting("tradeCosts", JSON.stringify(over));
  redirect(`/${lang}/admin?tab=finance&done=1`);
}

/** Admin: prices shown for the plans on /pricing (free text per plan, e.g. "9 900 ₽ / month"). */
export async function savePlanPrices(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  await requireAdmin(lang);
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("plan:")) { const s = String(v).trim().slice(0, 60); if (s) out[k.slice(5)] = s; }
  await setSetting("planPrices", JSON.stringify(out));
  updateTag(SETTINGS_TAG);
  redirect(`/${lang}/pricing?saved=1`);
}

/** Admin: show or hide the invented demo companies and everything they publish. */
export async function setDemoMode(fd: FormData) {
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  await requireAdmin(lang);
  await setSetting("demoMode", fd.get("mode") === "hide" ? "hide" : "show");
  resetDemoMode();
  updateTag(CATALOG_TAG); // cached catalog and reference reads were made with the old setting
  revalidatePath("/", "layout");
  redirect(`/${lang}/admin?tab=overview&done=demo`);
}
