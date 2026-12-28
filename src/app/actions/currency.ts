"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { DISPLAY_CURRENCIES, FX_COOKIE } from "@/lib/fx";
import { hasLocale } from "@/lib/i18n";

/** Saves the buyer's display currency and returns to the same page. */
export async function setCurrency(fd: FormData) {
  const cur = String(fd.get("cur") ?? "");
  const jar = await cookies();
  if ((DISPLAY_CURRENCIES as readonly string[]).includes(cur)) jar.set(FX_COOKIE, cur, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  let back = `/${lang}`;
  const ref = (await headers()).get("referer");
  if (ref) {
    try {
      const u = new URL(ref);
      if (u.pathname.startsWith("/") && !u.pathname.startsWith("//")) back = u.pathname + (u.search || "");
    } catch {}
  }
  redirect(back);
}
