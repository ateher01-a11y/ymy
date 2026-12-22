"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { requireAdmin } from "@/lib/admin";
import { countryCodes } from "@/lib/countries";
import { CITIES, cityName } from "@/lib/geo";
import { hasLocale, type Locale } from "@/lib/i18n";
import { PARTNER_CSV, readPartnerCsv, readPartnerRow, type PartnerRow } from "@/lib/partner-rates";

const langOf = (fd: FormData): Locale => (hasLocale(String(fd.get("lang"))) ? (String(fd.get("lang")) as Locale) : "en");
const MAX_ROWS = 2000; // per company

async function known() {
  const currencies = (await db.currencyRate.findMany({ select: { quote: true } })).map((r) => r.quote);
  return {
    countries: countryCodes,
    currencies: [...new Set(["USD", ...currencies])],
    city: (country: string, name: string) => CITIES.find((c) => c.country === country && (c.id === name || [cityName(c, "ru"), cityName(c, "en")].some((n) => n.toLowerCase() === name.toLowerCase())))?.id ?? null,
  };
}

/** Rows of the form or of the attached CSV. */
async function rowsOf(fd: FormData): Promise<{ rows: PartnerRow[]; errors: string[] }> {
  const k = await known();
  const f = fd.get("file");
  if (f instanceof File) return f.size > 0 && f.size < 500_000 ? readPartnerCsv(await f.text(), k) : { rows: [], errors: ["file"] };
  const r = readPartnerRow(Object.fromEntries(PARTNER_CSV.map((h) => [h, String(fd.get(h) ?? "")])), k);
  return typeof r === "string" ? { rows: [], errors: [r] } : { rows: [r], errors: [] };
}
const result = (r: { rows: unknown[]; errors: string[] }) => `${r.rows.length ? `ok=${r.rows.length}` : ""}${r.errors.length ? `&error=${encodeURIComponent(r.errors.slice(0, 5).join(", "))}` : ""}`;

/** The company whose prices the user may change. */
async function ownCompany(lang: Locale) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships.find((x) => ["owner", "admin"].includes(x.role));
  if (!m) redirect(`/${lang}/account/service-rates?error=rights`);
  return m.companyId;
}

/** Account: a company adds prices of its services; they wait for the operator's approval. */
export async function addPartnerRates(fd: FormData) {
  const lang = langOf(fd);
  const companyId = await ownCompany(lang);
  const r = await rowsOf(fd);
  if ((await db.partnerRate.count({ where: { companyId } })) + r.rows.length > MAX_ROWS) redirect(`/${lang}/account/service-rates?error=limit`);
  if (r.rows.length) await db.partnerRate.createMany({ data: r.rows.map((x) => ({ ...x, companyId, status: "PENDING" })) });
  revalidatePath(`/${lang}/account/service-rates`);
  redirect(`/${lang}/account/service-rates?${result(r)}`);
}

export async function deletePartnerRate(fd: FormData) {
  const lang = langOf(fd);
  const companyId = await ownCompany(lang);
  await db.partnerRate.deleteMany({ where: { id: String(fd.get("id")), companyId } });
  revalidatePath("/", "layout");
  redirect(`/${lang}/account/service-rates?removed=1`);
}

/** Admin: a partner's price list entered by the operator, approved at once. */
export async function adminAddPartnerRates(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const partnerName = String(fd.get("partnerName") ?? "").trim().slice(0, 120);
  const r = partnerName ? await rowsOf(fd) : { rows: [], errors: ["partnerName"] };
  if (r.rows.length) await db.partnerRate.createMany({ data: r.rows.map((x) => ({ ...x, partnerName, status: "APPROVED" })) });
  revalidatePath("/", "layout");
  redirect(`/${lang}/admin?tab=partners&done=${encodeURIComponent(r.errors.length ? `error:${r.errors.slice(0, 5).join(", ")}` : `ok:${r.rows.length}`)}`);
}

/** Admin: approve, reject or delete a price. */
export async function reviewPartnerRate(fd: FormData) {
  const lang = langOf(fd);
  await requireAdmin(lang);
  const id = String(fd.get("id"));
  const op = String(fd.get("op"));
  if (op === "delete") await db.partnerRate.deleteMany({ where: { id } });
  else if (op === "approve" || op === "reject") await db.partnerRate.updateMany({ where: { id }, data: { status: op === "approve" ? "APPROVED" : "REJECTED" } });
  revalidatePath("/", "layout");
  redirect(`/${lang}/admin?tab=partners`);
}
