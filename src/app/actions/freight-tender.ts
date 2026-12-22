"use server";

import { Prisma } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { costsEditable } from "@/lib/deal";
import { db } from "@/lib/db";
import { cityById } from "@/lib/geo";
import { convert } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { CARRIER_TYPES } from "@/lib/roles";
import { emit } from "@/lib/webhooks";

const MODES = ["SEA", "RAIL", "AIR", "ROAD", "MULTIMODAL"] as const;

async function me(lang: string) {
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  if (!user || !company) redirect(`/${lang}/login`);
  return { user, company };
}

const tenderIn = z.object({
  origin: z.string().trim().min(2).max(120),
  destination: z.string().trim().min(2).max(120),
  originCountry: z.string().regex(/^[A-Z]{2}$/),
  destCountry: z.string().regex(/^[A-Z]{2}$/),
  cargo: z.string().trim().min(2).max(300),
  weightT: z.coerce.number().positive().max(1e7).optional(),
  volumeM3: z.coerce.number().positive().max(1e7).optional(),
  containers: z.coerce.number().int().positive().max(10000).optional(),
  mode: z.enum(MODES).optional(),
  readyDate: z.coerce.date().optional(),
  days: z.coerce.number().int().min(1).max(30),
  currency: z.string().regex(/^[A-Z]{3,4}$/),
  maxPrice: z.coerce.number().positive().optional(),
  note: z.string().max(2000).optional(),
});

const opt = (v: FormDataEntryValue | null) => (v == null || String(v).trim() === "" ? undefined : String(v));

/**
 * Opens a competition: carriers and any company with transport offer their total price for the job.
 * Started from a deal (cargo, route and currency come from it) or on its own.
 */
export async function createFreightTender(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const { user, company } = await me(lang);
  // City ids from the portal's list give the country; free text needs the country picked.
  const oCity = cityById(opt(fd.get("origin")));
  const dCity = cityById(opt(fd.get("destination")));
  const v = tenderIn.safeParse({
    origin: oCity?.en ?? opt(fd.get("origin")), destination: dCity?.en ?? opt(fd.get("destination")),
    originCountry: oCity?.country ?? opt(fd.get("originCountry")), destCountry: dCity?.country ?? opt(fd.get("destCountry")),
    cargo: opt(fd.get("cargo")), weightT: opt(fd.get("weightT")), volumeM3: opt(fd.get("volumeM3")), containers: opt(fd.get("containers")),
    mode: opt(fd.get("mode")), readyDate: opt(fd.get("readyDate")), days: opt(fd.get("days")) ?? "3", currency: opt(fd.get("currency")) ?? "USD",
    maxPrice: opt(fd.get("maxPrice")), note: opt(fd.get("note")),
  });
  const back = String(fd.get("back") ?? `/${lang}/freight/tenders/new`);
  if (!v.success) redirect(`${back}${back.includes("?") ? "&" : "?"}err=freight`);
  let dealId: string | null = null;
  const dId = opt(fd.get("dealId"));
  if (dId) {
    const d = await db.deal.findUnique({ where: { id: dId } });
    if (d && !d.approval && (d.buyerId === company.id || d.sellerId === company.id)) dealId = d.id;
  }
  const x = v.data;
  const tender = await db.freightTender.create({
    data: {
      companyId: company.id, dealId, origin: x.origin, destination: x.destination, originCountry: x.originCountry, destCountry: x.destCountry,
      cargo: x.cargo, weightT: x.weightT ?? null, volumeM3: x.volumeM3 ?? null, containers: x.containers ?? null, mode: x.mode ?? null,
      readyDate: x.readyDate ?? null, deadline: new Date(Date.now() + x.days * 86_400_000), currency: x.currency, maxPrice: x.maxPrice ?? null, note: x.note ?? null,
    },
  });
  if (dealId) await db.dealEvent.create({ data: { dealId, userId: user.id, note: `freightTender|${x.origin} → ${x.destination}` } });
  // Invite carriers that already run these lanes (any of the two countries), else every carrier.
  const lane = await db.company.findMany({
    where: { id: { not: company.id }, blocked: false, type: { in: CARRIER_TYPES as never }, logisticsOffers: { some: { OR: [{ originCountry: { in: [x.originCountry, x.destCountry] } }, { destCountry: { in: [x.originCountry, x.destCountry] } }] } } },
    select: { id: true }, take: 300,
  });
  const invite = lane.length ? lane : await db.company.findMany({ where: { id: { not: company.id }, blocked: false, type: { in: CARRIER_TYPES as never } }, select: { id: true }, take: 300 });
  if (invite.length) await emit(invite.map((c) => c.id), "freight.tender", { tenderId: tender.id, route: `${x.origin} → ${x.destination}` });
  redirect(`/${lang}/freight/tenders/${tender.id}`);
}

const bidIn = z.object({ price: z.coerce.number().positive().max(1e12), currency: z.string().regex(/^[A-Z]{3,4}$/), transitDays: z.coerce.number().int().min(0).max(365), mode: z.enum(MODES), validDays: z.coerce.number().int().min(1).max(60), note: z.string().max(1000).optional() });

/** A carrier (or any company with transport) offers or lowers its price. One active offer per company. */
export async function bidFreight(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const { company } = await me(lang);
  const id = String(fd.get("tenderId") ?? "");
  const t = await db.freightTender.findUnique({ where: { id } });
  if (!t) redirect(`/${lang}/freight/tenders`);
  if (t.companyId === company.id || t.status !== "OPEN" || t.deadline < new Date()) redirect(`/${lang}/freight/tenders/${id}?err=closed`);
  const v = bidIn.safeParse({ price: fd.get("price"), currency: fd.get("currency") ?? t.currency, transitDays: fd.get("transitDays"), mode: fd.get("mode"), validDays: fd.get("validDays") ?? 7, note: opt(fd.get("note")) });
  if (!v.success) redirect(`/${lang}/freight/tenders/${id}?err=bid#bid`);
  if (t.maxPrice != null) {
    const rates = await getRates();
    if (convert(v.data.price, v.data.currency, t.currency, rates) > Number(t.maxPrice) + 0.005) redirect(`/${lang}/freight/tenders/${id}?err=max#bid`);
  }
  await db.freightBid.upsert({
    where: { tenderId_carrierId: { tenderId: id, carrierId: company.id } },
    create: { tenderId: id, carrierId: company.id, ...v.data, note: v.data.note ?? null },
    update: { ...v.data, note: v.data.note ?? null, status: "ACTIVE" },
  });
  await emit([t.companyId], "freight.bid", { tenderId: id, carrier: company.name });
  revalidatePath(`/${lang}/freight/tenders/${id}`);
  redirect(`/${lang}/freight/tenders/${id}?ok=bid#bids`);
}

export async function withdrawFreightBid(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const { company } = await me(lang);
  const id = String(fd.get("tenderId") ?? "");
  await db.freightBid.updateMany({ where: { tenderId: id, carrierId: company.id, status: "ACTIVE", tender: { status: "OPEN" } }, data: { status: "WITHDRAWN" } });
  revalidatePath(`/${lang}/freight/tenders/${id}`);
}

/**
 * The shipper picks the winner (not necessarily the cheapest: transit time and rating count too). With a deal attached,
 * the price becomes the deal's freight: directly while terms are open, as a proposal to the other side after that.
 */
export async function awardFreight(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const { user, company } = await me(lang);
  const bid = await db.freightBid.findUnique({ where: { id: String(fd.get("bidId") ?? "") }, include: { tender: { include: { deal: true } }, carrier: true } });
  if (!bid || bid.tender.companyId !== company.id || bid.tender.status !== "OPEN" || bid.status !== "ACTIVE") redirect(`/${lang}/freight/tenders`);
  const t = bid.tender;
  await db.$transaction([
    db.freightTender.update({ where: { id: t.id }, data: { status: "AWARDED", awardedBidId: bid.id } }),
    db.freightBid.update({ where: { id: bid.id }, data: { status: "WON" } }),
    db.freightBid.updateMany({ where: { tenderId: t.id, id: { not: bid.id }, status: "ACTIVE" }, data: { status: "LOST" } }),
  ]);
  const d = t.deal;
  if (d) {
    const rates = await getRates();
    const price = Number(bid.price);
    const same = bid.currency === d.currency;
    const freight = same ? price : Math.round(convert(price, bid.currency, d.currency, rates) * 100) / 100;
    const fx = same ? Prisma.DbNull : { amount: price, currency: bid.currency, rate: Math.round((rates[bid.currency] / rates[d.currency]) * 1e6) / 1e6, at: new Date().toISOString() };
    if (costsEditable(d.status)) {
      await db.deal.update({ where: { id: d.id }, data: { freight, freightFx: fx } });
    } else if (!["CLOSED", "CANCELLED"].includes(d.status)) {
      await db.dealChange.create({ data: { dealId: d.id, companyId: company.id, freight, duties: d.duties, insurance: d.insurance, bankFees: d.bankFees, otherCosts: d.otherCosts, freightFx: fx } });
    }
    await db.dealEvent.create({ data: { dealId: d.id, userId: user.id, note: `freightAwarded|${bid.carrier.name} · ${price} ${bid.currency}` } });
    await emit([d.buyerId, d.sellerId].filter((x) => x !== company.id), "deal.status_changed", { dealId: d.id, status: d.status });
  }
  await emit([bid.carrierId], "freight.awarded", { tenderId: t.id });
  const lost = await db.freightBid.findMany({ where: { tenderId: t.id, status: "LOST" }, select: { carrierId: true } });
  if (lost.length) await emit(lost.map((l) => l.carrierId), "freight.bid", { tenderId: t.id, status: "closed" });
  revalidatePath(`/${lang}/freight/tenders/${t.id}`);
  redirect(`/${lang}/freight/tenders/${t.id}?ok=award`);
}

export async function cancelFreightTender(fd: FormData) {
  const lang = String(fd.get("lang") ?? "en");
  const { company } = await me(lang);
  const id = String(fd.get("tenderId") ?? "");
  await db.freightTender.updateMany({ where: { id, companyId: company.id, status: "OPEN" }, data: { status: "CANCELLED" } });
  revalidatePath(`/${lang}/freight/tenders/${id}`);
}
