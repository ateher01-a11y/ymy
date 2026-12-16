import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { countryCodes } from "@/lib/countries";
import { countryName } from "@/lib/money";
import { getCategories } from "@/lib/queries";
import { t, type Locale } from "@/lib/i18n";

export const SELLER_TYPES = ["MANUFACTURER", "SUPPLIER", "PLATFORM"] as const;

/** Signed-in user and their company; redirects guests to sign in. */
export async function requireCompany(lang: Locale) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const membership = user.memberships[0];
  if (!membership) redirect(`/${lang}/register`);
  return { user, company: membership.company, role: membership.role };
}

export function isSeller(type: string) {
  return (SELLER_TYPES as readonly string[]).includes(type);
}

/** Select options for product and tender forms, in the page language. */
export async function formOptions(lang: Locale) {
  const categories = await getCategories();
  return {
    categories: categories.map((c) => ({ id: c.id, name: `${c.icon ?? ""} ${t(c.name, lang)}`.trim() })),
    countries: countryCodes
      .map((code) => ({ code, name: countryName(code, lang) }))
      .sort((a, b) => a.name.localeCompare(b.name, lang)),
  };
}
