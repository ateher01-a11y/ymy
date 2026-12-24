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
  // The product page's calculator sends the quantity and terms together with the city.
  const self = String(fd.get("self") ?? "");
  if (/^\/[a-z]{2}\/products\/[\w%.~-]+$/.test(self)) {
    const q = new URLSearchParams();
    if (Number(fd.get("qty")) > 0) {
      q.set("qty", String(fd.get("qty")));
      if (fd.get("qu")) q.set("qu", String(fd.get("qu")));
    }
    if (fd.get("pay")) q.set("pay", String(fd.get("pay")));
    if (fd.get("insp") === "1") q.set("insp", "1");
    back = `${self}${q.size ? `?${q}` : ""}`;
  }
  redirect(back);
}
