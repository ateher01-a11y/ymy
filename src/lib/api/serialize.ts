import type { Prisma } from "@prisma/client";

const n = (v: Prisma.Decimal | null | undefined) => (v == null ? null : Number(v));

type P = Prisma.ProductGetPayload<{ include: { priceTiers: true; category: true } }>;
export const productOut = (p: P) => ({
  id: p.id,
  sku: p.sku,
  slug: p.slug,
  name: p.name,
  description: p.description,
  category: p.category.slug,
  brand: p.brand,
  origin: p.originCountry,
  unit: p.unit,
  currency: p.currency,
  moq: n(p.moq),
  leadTimeDays: p.leadTimeDays,
  incoterms: p.incoterms,
  priceTiers: p.priceTiers.map((t) => ({ minQty: n(t.minQty), price: n(t.price), incoterm: t.incoterm })),
  attributes: p.attributes,
  certificates: p.certificates,
  stock: n(p.stock),
  stockUpdatedAt: p.stockUpdatedAt,
  hsCode: p.hsCode,
  capacityMonth: n(p.capacityMonth),
  capacityMaxMonth: n(p.capacityMaxMonth),
  capacityRampDays: p.capacityRampDays,
  published: p.published,
  updatedAt: p.updatedAt,
});

type R = Prisma.RfqGetPayload<{ include: { category: true } }>;
export const rfqOut = (r: R) => ({
  id: r.id,
  title: r.title,
  description: r.description,
  category: r.category?.slug ?? null,
  quantity: n(r.quantity),
  unit: r.unit,
  destination: r.destination,
  destCountry: r.destCountry,
  targetPrice: n(r.targetPrice),
  currency: r.currency,
  format: r.format,
  incoterms: r.incoterms,
  status: r.status,
  closesAt: r.closesAt,
  verifiedOnly: r.verifiedOnly,
});

type B = Prisma.BidGetPayload<{ include: { supplier: true } }>;
export const bidOut = (b: B) => ({
  id: b.id,
  supplier: { id: b.supplier.id, name: b.supplier.name, country: b.supplier.country, verified: b.supplier.verified, rating: n(b.supplier.rating) },
  unitPrice: n(b.unitPrice),
  currency: b.currency,
  incoterm: b.incoterm,
  leadTimeDays: b.leadTimeDays,
  paymentTerms: b.paymentTerms,
  originCountry: b.originCountry,
  deliveryOptions: b.deliveryOptions,
  note: b.note,
  status: b.status,
  updatedAt: b.updatedAt,
});

type D = Prisma.DealGetPayload<{ include: { buyer: true; seller: true; payments: true } }>;
export const dealOut = (d: D) => ({
  id: d.id,
  rfqId: d.rfqId,
  status: d.status,
  buyer: { id: d.buyer.id, name: d.buyer.name },
  seller: { id: d.seller.id, name: d.seller.name },
  incoterm: d.incoterm,
  currency: d.currency,
  goodsTotal: n(d.goodsTotal),
  freight: n(d.freight),
  duties: n(d.duties),
  payments: d.payments.map((p) => ({ id: p.id, amount: n(p.amount), currency: p.currency, provider: p.provider, status: p.status, createdAt: p.createdAt })),
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

type O = Prisma.LogisticsOfferGetPayload<{ include: { carrier: true } }>;
export const offerOut = (o: O) => ({
  id: o.id,
  carrier: { id: o.carrier.id, name: o.carrier.name },
  mode: o.mode,
  origin: o.origin,
  originCountry: o.originCountry,
  destination: o.destination,
  destCountry: o.destCountry,
  via: o.via,
  departsAt: o.departsAt,
  transitDays: o.transitDays,
  capacity: n(o.capacity),
  capacityUnit: o.capacityUnit,
  price: n(o.price),
  currency: o.currency,
  hot: o.hot,
  auctionEndsAt: o.auctionEndsAt,
  active: o.active,
});
