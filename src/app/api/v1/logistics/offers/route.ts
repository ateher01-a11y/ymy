import { Prisma, TransportMode } from "@prisma/client";
import { ApiError, authenticate, handle, invalid, page, readJson } from "@/lib/api/auth";
import { offerOut } from "@/lib/api/serialize";
import { offerSchema } from "@/lib/api/schemas";
import { db } from "@/lib/db";
import { departed, openTrips } from "@/lib/trips";
import { CARRIER_TYPES } from "@/lib/roles";

/** Routes and free space. ?mine=1 → your own; filters: mode, from, to (ISO country), hot=1. */
export const GET = handle(async (request: Request) => {
  const me = await authenticate(request, "read");
  const url = new URL(request.url);
  const { take, skip, limit, offset } = page(url);
  const sp = url.searchParams;
  const mode = sp.get("mode");
  const where: Prisma.LogisticsOfferWhereInput =
    sp.get("mine") === "1"
      ? { carrierId: me.companyId }
      : {
          ...openTrips(),
          carrier: { blocked: false },
          ...(sp.get("hot") === "1" ? { hot: true } : {}),
          ...(mode && mode in TransportMode ? { mode: mode as TransportMode } : {}),
          ...(sp.get("from") ? { originCountry: sp.get("from")! } : {}),
          ...(sp.get("to") ? { destCountry: sp.get("to")! } : {}),
        };
  const [items, total] = await Promise.all([
    db.logisticsOffer.findMany({ where, include: { carrier: true }, orderBy: [{ hot: "desc" }, { departsAt: "asc" }], take, skip }),
    db.logisticsOffer.count({ where }),
  ]);
  return Response.json({ data: items.map(offerOut), total, limit, offset });
});

/** Publish a route / sailing / train / flight with free capacity from your TMS. */
export const POST = handle(async (request: Request) => {
  const me = await authenticate(request, "write");
  const company = await db.company.findUniqueOrThrow({ where: { id: me.companyId } });
  if (!CARRIER_TYPES.includes(company.type)) throw new ApiError(403, "not_a_carrier");
  const body = await readJson(request);
  const parsed = offerSchema.safeParse({ ...body, via: body?.via ?? [], hot: body?.hot ?? false });
  if (!parsed.success) invalid(parsed.error.issues);
  const d = parsed.data;
  if (departed({ departsAt: d.departsAt ?? null })) throw new ApiError(422, "validation_failed", "departsAt: the date has passed");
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
    include: { carrier: true },
  });
  return Response.json({ data: offerOut(offer) }, { status: 201 });
});
