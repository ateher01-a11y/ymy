import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { countryCodes } from "@/lib/countries";
import { countryName } from "@/lib/money";
import { goodsTree } from "@/lib/goods";
import { t, type Locale } from "@/lib/i18n";

export const SELLER_TYPES = ["MANUFACTURER", "SUPPLIER", "PLATFORM"] as const;

/** Signed-in user and their company; redirects guests to sign in. */
export async function requireCompany(lang: Locale, next?: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  const membership = user.memberships[0];
  if (!membership) redirect(`/${lang}/register`);
  return { user, company: membership.company, role: membership.role };
}

export function isSeller(type: string) {
  return (SELLER_TYPES as readonly string[]).includes(type);
}

/** Select options for product and tender forms, in the page language. */
export async function formOptions(lang: Locale) {
  const tree = await goodsTree();
  return {
    // The whole tree, for the searchable field (components/category-picker).
    categories: tree.all.map((c) => {
      const path = tree.path(c.slug);
      return { id: c.id, name: t(c.name, lang), path: path.slice(0, -1).map((x) => t(x.name, lang)).join(" › "), hs: c.hsCodes[0], unit: c.unit ?? undefined, level: path.length - 1 };
    }),
    countries: countryCodes
      .map((code) => ({ code, name: countryName(code, lang) }))
      .sort((a, b) => a.name.localeCompare(b.name, lang)),
  };
}
