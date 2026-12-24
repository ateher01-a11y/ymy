"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import { dbAll as db } from "@/lib/db";
import { hasLocale } from "@/lib/i18n";
import { notifyInquiry } from "@/lib/support";
import { siteBase } from "@/lib/agent/offers";
import { clientIp, tooMany } from "@/lib/throttle";
import { ITEM_REQUEST_STATUSES } from "@/config/producer-items";

export type AskState = { ok?: boolean; email?: string; error?: "invalid" | "limit"; fields?: Record<string, string> };

const text = (max: number) => z.string().trim().max(max).optional();
const schema = z.object({
  slug: z.string().min(1).max(200),
  name: z.string().trim().min(2).max(120),
  email: z.email().trim().toLowerCase().max(200),
  company: text(200),
  phone: text(40),
  quantity: text(100),
  city: text(120),
  message: text(2000),
});

/** "Photos and a quotation, please" about goods of a company that has not joined: goes to the operator, who passes it on. */
export async function askForItem(_prev: AskState, fd: FormData): Promise<AskState> {
  const l = String(fd.get("lang") ?? "en");
  const lang = hasLocale(l) ? l : "en";
  // Hidden field: only robots fill it in.
  if (fd.get("website")) return { ok: true };
  const raw = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string").map(([k, v]) => [k, String(v)]));
  const parsed = schema.safeParse(raw);
  const wants = fd.getAll("wants").map(String).filter((w) => w === "PHOTO" || w === "QUOTE");
  if (!parsed.success || !wants.length) return { error: "invalid", fields: raw };
  const d = parsed.data;
  const item = await db.producerItem.findFirst({ where: { slug: d.slug, hidden: false, producer: { hidden: false } }, include: { producer: { select: { id: true, name: true, country: true } } } });
  if (!item) return { error: "invalid", fields: raw };
  const ip = clientIp(await headers());
  if (await tooMany([{ key: ["item-ask", d.email], max: 20, minutes: 60 }, ...(ip ? [{ key: ["item-ask-ip", ip], max: 30, minutes: 60 }] : [])])) return { error: "limit", fields: raw };
  const row = await db.itemRequest.create({
    data: {
      itemId: item.id, producerId: item.producerId, itemName: item.name, wants, name: d.name, email: d.email, company: d.company || null, phone: d.phone || null,
      quantity: d.quantity || null, city: d.city || null, message: d.message || null, lang,
    },
  });
  await notifyInquiry({
    id: row.id, kind: "ITEM", name: d.name, company: d.company, email: d.email, phone: d.phone, lang, tab: "producers",
    message: [
      `${item.name}\n${item.producer.name} (${item.producer.country})`,
      `Просит: ${wants.map((w) => (w === "PHOTO" ? "фото" : "КП")).join(" и ")}`,
      d.quantity && `Объём: ${d.quantity}`, d.city && `Куда: ${d.city}`, d.message, `${siteBase()}/${lang}/goods/${item.slug}`,
    ].filter(Boolean).join("\n"),
  });
  return { ok: true, email: d.email };
}

/** Operator: where the request stands. */
export async function setItemRequestStatus(fd: FormData) {
  const lang = String(fd.get("lang") ?? "ru");
  await requireAdmin(hasLocale(lang) ? lang : "ru");
  const status = String(fd.get("status"));
  if (!(ITEM_REQUEST_STATUSES as readonly string[]).includes(status)) return;
  await db.itemRequest.updateMany({ where: { id: String(fd.get("id")) }, data: { status } });
  revalidatePath(`/${lang}/admin`);
}

/** Operator: takes one item off the site (it stays off after the next collection). */
export async function hideItem(fd: FormData) {
  const lang = String(fd.get("lang") ?? "ru");
  await requireAdmin(hasLocale(lang) ? lang : "ru");
  await db.producerItem.updateMany({ where: { id: String(fd.get("id")) }, data: { hidden: true } });
  revalidatePath(`/${lang}/admin`);
}
