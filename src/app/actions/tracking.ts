"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { normRef, placeOf, TRACK_MODES, TRACKING } from "@/lib/tracking";
import { emit } from "@/lib/webhooks";

/** A side of the deal (or its carrier) adds a cargo status by hand. Carriers' systems use POST /api/v1/deals/{id}/tracking. */
export async function addTracking(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  if (!user || !company) redirect(`/${lang}/login`);
  const dealId = String(fd.get("dealId") ?? "");
  const deal = await db.deal.findUnique({ where: { id: dealId }, include: { bookings: { include: { offer: true } }, freightTenders: { include: { awarded: true } } } });
  const carrier = !!deal && (deal.bookings.some((b) => b.status === "CONFIRMED" && b.offer.carrierId === company.id) || deal.freightTenders.some((t) => t.awarded?.carrierId === company.id));
  if (!deal || (deal.buyerId !== company.id && deal.sellerId !== company.id && !carrier)) redirect(`/${lang}/account/deals`);
  const status = String(fd.get("status") ?? "");
  if (!(TRACKING as readonly string[]).includes(status)) redirect(`/${lang}/deals/${dealId}?err=tracking#tracking`);
  const ref = normRef(String(fd.get("ref") ?? "")) || `DEAL-${deal.id.slice(-6).toUpperCase()}`;
  const mode = String(fd.get("mode") ?? "");
  const location = String(fd.get("location") ?? "").trim().slice(0, 120) || null;
  const etaRaw = String(fd.get("eta") ?? "");
  const eta = etaRaw ? new Date(etaRaw) : null;
  const place = placeOf(location);
  await db.trackingEvent.create({
    data: {
      dealId, ref, status, location,
      mode: (TRACK_MODES as readonly string[]).includes(mode) ? mode : null,
      lat: place?.lat ?? null, lon: place?.lon ?? null,
      eta: eta && !Number.isNaN(eta.getTime()) ? eta : null,
      note: String(fd.get("note") ?? "").trim().slice(0, 500) || null,
      source: carrier ? "carrier" : "manual",
    },
  });
  await db.dealEvent.create({ data: { dealId, userId: user.id, note: `tracking|${[status, location, ref].filter(Boolean).join(" · ")}` } });
  await emit([deal.buyerId, deal.sellerId].filter((x) => x !== company.id), "tracking.updated", { dealId, status, location, ref });
  revalidatePath(`/${lang}/deals/${dealId}`);
  redirect(`/${lang}/deals/${dealId}#tracking`);
}
