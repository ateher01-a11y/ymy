import "server-only";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import type { Locale } from "@/lib/i18n";

/** Platform staff only; everyone else gets a 404 so the admin area is not advertised. */
export async function requireAdmin(lang: Locale | string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  if (!user.isAdmin) notFound();
  return user;
}
