"use server";

import { redirect } from "next/navigation";
import { revalidatePath, updateTag } from "next/cache";
import { MARKET_TAG } from "@/lib/goods";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { hasLocale } from "@/lib/i18n";

export type LogisticsFormState = {
  error?: "invalid" | "notCarrier" | "closed" | "ownOffer" | "capacity" | "belowReserve" | "auctionOver";
  issues?: string[];
  saved?: boolean;
};

import { CARRIER_TYPES } from "@/lib/roles";
import { touchCrmSafe } from "@/lib/crm";
import { departed } from "@/lib/trips";
import { emit } from "@/lib/webhooks";
import { offerSchema } from "@/lib/api/schemas";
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
  if (departed({ departsAt: d.departsAt ?? null })) return { error: "invalid", issues: ["departsAt"] };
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
  updateTag(MARKET_TAG); // the public list is a cached read
  redirect(`/${lang}/logistics/${offer.id}`);
}

/** A shipper books space at the listed price, or bids for it when the offer is an auction. */
export async function requestSpace(_prev: LogisticsFormState, fd: FormData): Promise<LogisticsFormState> {
  const lang = langOf(fd);
  const company = await companyOf(lang);
  const offer = await db.logisticsOffer.findUnique({ where: { id: String(fd.get("offerId")) } });
  if (!offer || !offer.active || departed(offer)) return { error: "closed" };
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
  const deal = d.dealId ? await db.deal.findFirst({ where: { id: d.dealId, approval: null, OR: [{ buyerId: company.id }, { sellerId: company.id }] } }) : null;
  const booking = await db.spaceBooking.create({
    data: { offerId: offer.id, shipperId: company.id, quantity: new Prisma.Decimal(d.quantity), price: new Prisma.Decimal(price), cargo: d.cargo, dealId: deal?.id },
  });
  await touchCrmSafe(offer.carrierId, company.id, "booking", "LEAD", `bookingRequest|${offer.origin} → ${offer.destination}`);
  await touchCrmSafe(company.id, offer.carrierId, "booking", "PROPOSAL", `bookingSent|${offer.origin} → ${offer.destination}`);
  await emit([offer.carrierId], "booking.requested", { bookingId: booking.id, offerId: offer.id, quantity: d.quantity, price, cargo: d.cargo });
  revalidatePath(`/${lang}/logistics/${offer.id}`);
  return { saved: true };
}

/**
 * The carrier confirms or declines a request. Confirming takes the space off the offer in one
 * conditional update, so two confirmations at once can never sell more space than there is.
 */
export async function decideBooking(fd: FormData) {
  const lang = langOf(fd);
  const company = await companyOf(lang);
  const booking = await db.spaceBooking.findUnique({ where: { id: String(fd.get("bookingId")) }, include: { offer: true } });
  const back = `/${lang}/logistics/${booking?.offerId ?? ""}`;
  if (!booking || booking.offer.carrierId !== company.id || booking.status !== "REQUESTED") redirect(back);
  let status: "CONFIRMED" | "DECLINED" = "DECLINED";
  if (fd.get("decision") === "confirm") {
    if (departed(booking.offer)) redirect(`${back}?err=departed`);
    const ok = await db.$transaction(async (tx) => {
      const took = await tx.$executeRaw`UPDATE "LogisticsOffer" SET capacity = capacity - ${booking.quantity}, active = (capacity - ${booking.quantity}) > 0 WHERE id = ${booking.offerId} AND capacity >= ${booking.quantity}`;
      if (took !== 1) return false;
      const set = await tx.spaceBooking.updateMany({ where: { id: booking.id, status: "REQUESTED" }, data: { status: "CONFIRMED" } });
      if (set.count !== 1) throw new Error("booking changed");
      return true;
    }).catch(() => false);
    if (!ok) redirect(`${back}?err=capacity`);
    status = "CONFIRMED";
    await touchCrmSafe(company.id, booking.shipperId, "booking", "CUSTOMER", `bookingConfirmed|${booking.offer.origin} → ${booking.offer.destination}`, true);
  } else {
    await db.spaceBooking.updateMany({ where: { id: booking.id, status: "REQUESTED" }, data: { status: "DECLINED" } });
  }
  await emit([booking.shipperId], "booking.updated", { bookingId: booking.id, offerId: booking.offerId, status });
  redirect(back);
}

/**
 * The shipper withdraws a request or a confirmed booking, or the carrier cancels a confirmed one.
 * A confirmed booking gives its space back to the offer.
 */
export async function cancelBooking(fd: FormData) {
  const lang = langOf(fd);
  const company = await companyOf(lang);
  const booking = await db.spaceBooking.findUnique({ where: { id: String(fd.get("bookingId")) }, include: { offer: true } });
  const back = `/${lang}/logistics/${booking?.offerId ?? ""}`;
  if (!booking) redirect(back);
  const isShipper = booking.shipperId === company.id;
  const isCarrier = booking.offer.carrierId === company.id;
  const allowed = (isShipper && ["REQUESTED", "CONFIRMED"].includes(booking.status)) || (isCarrier && booking.status === "CONFIRMED");
  if (!allowed) redirect(back);
  await db.$transaction(async (tx) => {
    const set = await tx.spaceBooking.updateMany({ where: { id: booking.id, status: booking.status }, data: { status: "CANCELLED" } });
    if (set.count === 1 && booking.status === "CONFIRMED") {
      await tx.$executeRaw`UPDATE "LogisticsOffer" SET capacity = capacity + ${booking.quantity}, active = true WHERE id = ${booking.offerId}`;
    }
  });
  await emit([isShipper ? booking.offer.carrierId : booking.shipperId], "booking.updated", { bookingId: booking.id, offerId: booking.offerId, status: "CANCELLED" });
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
