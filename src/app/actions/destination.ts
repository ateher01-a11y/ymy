"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { DEST_COOKIE } from "@/lib/delivery";
import { cityById } from "@/lib/geo";
import { hasLocale } from "@/lib/i18n";

/** Saves the buyer's delivery city (or clears it for "worldwide") and returns to the same page. */
export async function setDestination(fd: FormData) {
  const id = String(fd.get("city") ?? "");
  const jar = await cookies();
  if (cityById(id)) jar.set(DEST_COOKIE, id, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  else jar.delete(DEST_COOKIE);
  const lang = hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en";
  let back = `/${lang}`;
  const ref = (await headers()).get("referer");
  if (ref) {
    try {
      const u = new URL(ref);
      // Same page, without a catalog "to" override so the new choice shows.
      u.searchParams.delete("to");
      if (u.pathname.startsWith("/") && !u.pathname.startsWith("//")) back = u.pathname + (u.search || "");
    } catch {}
  }
  redirect(back);
}
