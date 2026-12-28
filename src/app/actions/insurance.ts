"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { costsEditable } from "@/lib/deal";
import { db } from "@/lib/db";
import { INSURER_CONNECTED } from "@/config/payments";
import { sandboxFor } from "@/lib/payments/providers";
import { getRates } from "@/lib/queries";
import { insuranceFor } from "@/lib/trade-costs";

/** Insurer shown on policies; a real insurer's API key turns sandbox policies into real ones once connected. */
const insurerName = async () => process.env.INSURER_NAME || "YMY Cargo Cover (sandbox)";

/**
 * One-click cargo cover for the deal's shipment (all risks, ICC A, 110% of goods + freight). In negotiation the
 * premium goes into the deal's insurance cost; later it is paid to the insurer separately.
 */
export async function insureCargo(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  if (!user || !company) redirect(`/${lang}/login`);
  const dealId = String(fd.get("dealId") ?? "");
  const d = await db.deal.findUnique({ where: { id: dealId }, include: { buyer: true, seller: true, bookings: { include: { offer: true } }, policies: true, tracking: { orderBy: { createdAt: "desc" }, take: 1 } } });
  if (!d || (d.buyerId !== company.id && d.sellerId !== company.id)) redirect(`/${lang}/account/deals`);
  if (d.approval) redirect(`/${lang}/deals/${dealId}?err=approval`);
  // No insurer behind it yet: a real deal gets the estimate only, never a policy that covers nothing.
  if (!INSURER_CONNECTED && !sandboxFor(d)) redirect(`/${lang}/deals/${dealId}#insurance`);
  if (["CLOSED", "CANCELLED"].includes(d.status) || d.policies.some((p) => p.status === "ISSUED")) redirect(`/${lang}/deals/${dealId}#insurance`);
  const rates = await getRates();
  const mode = String(fd.get("mode") ?? "") || d.bookings[0]?.offer.mode || d.tracking[0]?.mode || "MULTIMODAL";
  const q = insuranceFor({ goods: Number(d.goodsTotal), freight: Number(d.freight ?? 0), currency: d.currency, mode, incoterm: d.incoterm, rates });
  const route = d.bookings[0] ? `${d.bookings[0].offer.origin} → ${d.bookings[0].offer.destination}` : null;
  const number = `INS-${new Date().toISOString().slice(2, 7).replace("-", "")}-${d.id.slice(-5).toUpperCase()}${Math.floor(Math.random() * 90 + 10)}`;
  const sandbox = !INSURER_CONNECTED;
  await db.insurancePolicy.create({
    data: { dealId, companyId: company.id, number, insurer: await insurerName(), sumInsured: q.insured, premium: q.premium, ratePct: q.ratePct, currency: d.currency, mode, route, sandbox },
  });
  if (costsEditable(d.status)) await db.deal.update({ where: { id: dealId }, data: { insurance: q.premium } });
  await db.dealEvent.create({ data: { dealId, userId: user.id, note: `insured|${number} · ${q.premium} ${d.currency}` } });
  revalidatePath(`/${lang}/deals/${dealId}`);
  redirect(`/${lang}/deals/${dealId}#insurance`);
}
