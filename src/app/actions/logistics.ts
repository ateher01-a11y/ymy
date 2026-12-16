"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma, TransportMode } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { countryCodes } from "@/lib/countries";
import { hasLocale } from "@/lib/i18n";
import { site } from "@/config/site";

export type LogisticsFormState = {
  error?: "invalid" | "notCarrier" | "closed" | "ownOffer" | "capacity" | "belowReserve" | "auctionOver";
  issues?: string[];
  saved?: boolean;
};

import { CARRIER_TYPES } from "@/lib/roles";
import { touchCrmSafe } from "@/lib/crm";
const pos = z.coerce.number().positive();

async function companyOf(lang: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login`);
  const m = user.memberships[0];
  if (!m) redirect(`/${lang}/register`);
  return m.company;
}
const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");
const opt = (fd: FormData, k: string) => {
  const v = String(fd.get(k) ?? "").trim();
  return v === "" ? undefined : v;
};

const offerSchema = z.object({
  mode: z.enum(TransportMode),
  origin: z.string().trim().min(2).max(120),
  originCountry: z.string().refine((c) => countryCodes.includes(c)),
  destination: z.string().trim().min(2).max(120),
  destCountry: z.string().refine((c) => countryCodes.includes(c)),
  via: z.array(z.string().trim().min(1).max(80)).max(10),
  departsAt: z.coerce.date().optional(),
  transitDays: z.coerce.number().int().min(0).max(365),
  capacity: pos,
  capacityUnit: z.enum(["TEU", "FEU", "t", "m3", "pallet", "kg", "wagon", "truck"]),
  price: pos,
  currency: z.string().refine((c) => (site.currencies as readonly string[]).includes(c)),
  hot: z.boolean(),
  auctionDays: z.coerce.number().int().min(1).max(30).optional(),
});

/** Carriers, terminals (ports, rail stations, airports) and platforms publish routes and free space. */
export async function createOffer(_prev: LogisticsFormState, fd: FormData): Promise<LogisticsFormState> {
  const lang = langOf(fd);
  const company = await companyOf(lang);
  if (!CARRIER_TYPES.includes(company.type)) return { error: "notCarrier" };
  const parsed = offerSchema.safeParse({
    mode: fd.get("mode"),
    origin: fd.get("origin"),
    originCountry: fd.get("originCountry"),
    destination: fd.get("destination"),
    destCountry: fd.get("destCountry"),
    via: String(fd.get("via") ?? "").split(",").map((v) => v.trim()).filter(Boolean),
    departsAt: opt(fd, "departsAt"),
    transitDays: fd.get("transitDays"),
    capacity: fd.get("capacity"),
    capacityUnit: fd.get("capacityUnit"),
    price: fd.get("price"),
    currency: fd.get("currency"),
    hot: fd.get("hot") === "on",
    auctionDays: fd.get("auction") === "on" ? (opt(fd, "auctionDays") ?? "3") : undefined,
  });
  if (!parsed.success) return { error: "invalid", issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const d = parsed.data;
  const offer = await db.logisticsOffer.create({
    data: {
      carrierId: company.id,
      mode: d.mode,
      origin: d.origin,
      originCountry: d.originCountry,
      destination: d.destination,
      destCountry: d.destCountry,
      via: d.via,
      departsAt: d.departsAt,
      transitDays: d.transitDays,
      capacity: new Prisma.Decimal(d.capacity),
      capacityUnit: d.capacityUnit,
      price: new Prisma.Decimal(d.price),
      currency: d.currency,
      hot: d.hot,
      auctionEndsAt: d.auctionDays ? new Date(Date.now() + d.auctionDays * 86_400_000) : null,
    },
  });
  redirect(`/${lang}/logistics/${offer.id}`);
}

/** A shipper books space at the listed price, or bids for it when the offer is an auction. */
export async function requestSpace(_prev: LogisticsFormState, fd: FormData): Promise<LogisticsFormState> {
  const lang = langOf(fd);
  const company = await companyOf(lang);
  const offer = await db.logisticsOffer.findUnique({ where: { id: String(fd.get("offerId")) } });
  if (!offer || !offer.active) return { error: "closed" };
  if (offer.carrierId === company.id) return { error: "ownOffer" };
  const parsed = z
    .object({ quantity: pos, price: pos.optional(), cargo: z.string().trim().min(2).max(300), dealId: z.string().optional() })
    .safeParse({ quantity: fd.get("quantity"), price: opt(fd, "price"), cargo: fd.get("cargo"), dealId: opt(fd, "dealId") });
  if (!parsed.success) return { error: "invalid", issues: parsed.error.issues.map((i) => i.path.join(".")) };
  const d = parsed.data;
  if (d.quantity > Number(offer.capacity)) return { error: "capacity" };
  const auction = !!offer.auctionEndsAt;
  if (auction && offer.auctionEndsAt! < new Date()) return { error: "auctionOver" };
  const price = auction ? (d.price ?? Number(offer.price)) : Number(offer.price);
  if (auction && price < Number(offer.price)) return { error: "belowReserve" };
  // Only link deals the shipper is part of.
  const deal = d.dealId ? await db.deal.findFirst({ where: { id: d.dealId, OR: [{ buyerId: company.id }, { sellerId: company.id }] } }) : null;
  await db.spaceBooking.create({
    data: { offerId: offer.id, shipperId: company.id, quantity: new Prisma.Decimal(d.quantity), price: new Prisma.Decimal(price), cargo: d.cargo, dealId: deal?.id },
  });
  await touchCrmSafe(offer.carrierId, company.id, "booking", "LEAD", `bookingRequest|${offer.origin} → ${offer.destination}`);
  await touchCrmSafe(company.id, offer.carrierId, "booking", "PROPOSAL", `bookingSent|${offer.origin} → ${offer.destination}`);
  revalidatePath(`/${lang}/logistics/${offer.id}`);
  return { saved: true };
}

/** The carrier confirms or declines a request; confirming takes the space off the offer. */
export async function decideBooking(fd: FormData) {
  const lang = langOf(fd);
  const company = await companyOf(lang);
  const booking = await db.spaceBooking.findUnique({ where: { id: String(fd.get("bookingId")) }, include: { offer: true } });
  const back = `/${lang}/logistics/${booking?.offerId ?? ""}`;
  if (!booking || booking.offer.carrierId !== company.id || booking.status !== "REQUESTED") redirect(back);
  if (fd.get("decision") === "confirm") {
    const left = Number(booking.offer.capacity) - Number(booking.quantity);
    if (left < 0) redirect(back);
    await db.$transaction([
      db.spaceBooking.update({ where: { id: booking.id }, data: { status: "CONFIRMED" } }),
      db.logisticsOffer.update({ where: { id: booking.offerId }, data: { capacity: new Prisma.Decimal(left), active: left > 0 } }),
    ]);
    await touchCrmSafe(company.id, booking.shipperId, "booking", "CUSTOMER", `bookingConfirmed|${booking.offer.origin} → ${booking.offer.destination}`, true);
  } else {
    await db.spaceBooking.update({ where: { id: booking.id }, data: { status: "DECLINED" } });
  }
  redirect(back);
}

export async function toggleOffer(fd: FormData) {
  const lang = langOf(fd);
  const company = await companyOf(lang);
  const id = String(fd.get("offerId"));
  const offer = await db.logisticsOffer.findFirst({ where: { id, carrierId: company.id } });
  if (offer) await db.logisticsOffer.update({ where: { id }, data: { active: !offer.active } });
  redirect(`/${lang}/logistics/${id}`);
}
