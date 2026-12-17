"use server";

import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { setSetting } from "@/lib/settings";
import { BANK_SERVICES } from "@/lib/trade-costs";
import { hasLocale } from "@/lib/i18n";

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
