import { z } from "zod";
import { Incoterm, TransportMode } from "@prisma/client";
import { countryCodes } from "@/lib/countries";
import { site } from "@/config/site";

export const productIn = z.object({
  sku: z.string().trim().min(1).max(100),
  name: z.union([z.string().trim().min(2).max(200), z.record(z.string(), z.string().max(200))]),
  description: z.union([z.string().max(8000), z.record(z.string(), z.string().max(8000))]).optional(),
  category: z.string(),
  brand: z.string().max(100).optional(),
  origin: z.string().refine((c) => countryCodes.includes(c)),
  unit: z.string().min(1).max(20),
  currency: z.string().refine((c) => (site.currencies as readonly string[]).includes(c)),
  moq: z.number().positive(),
  leadTimeDays: z.number().int().min(0).max(730).optional(),
  incoterms: z.array(z.enum(Incoterm)).min(1),
  priceTiers: z.array(z.object({ minQty: z.number().positive(), price: z.number().positive() })).min(1),
  attributes: z.array(z.object({ key: z.string().max(80), value: z.string().max(200) })).optional(),
  certificates: z.array(z.string().max(80)).optional(),
  stock: z.number().min(0).optional(),
  hsCode: z.string().regex(/^\d{4,10}$/).optional(),
  capacityMonth: z.number().positive().optional(),
  capacityMaxMonth: z.number().positive().optional(),
  capacityRampDays: z.number().int().min(0).max(1000).optional(),
  published: z.boolean().optional(),
});

const pos = z.coerce.number().positive();

export const offerSchema = z.object({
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
