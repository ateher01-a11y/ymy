"use server";

import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { countryCodes } from "@/lib/countries";
import { db } from "@/lib/db";
import { questionsFor } from "@/lib/export-market";
import { hasLocale } from "@/lib/i18n";
import { countryName } from "@/lib/money";
import { notifyInquiry } from "@/lib/support";
import ru from "@/dictionaries/ru.json";

export type ExportLeadState = { ok?: boolean; error?: boolean };

const schema = z.object({
  name: z.string().trim().min(2).max(120),
  company: z.string().trim().max(200),
  email: z.email().max(200),
  phone: z.string().trim().max(40),
  country: z.string().refine((c) => c === "" || countryCodes.includes(c)),
  dest: z.string().refine((c) => countryCodes.includes(c)),
  product: z.string().trim().min(2).max(500),
  calc: z.string().trim().max(500),
});

/** Request from the "Export by country" pages: saved with the site requests, sent to the operator's Telegram and e-mail. */
export async function sendExportLead(_prev: ExportLeadState, fd: FormData): Promise<ExportLeadState> {
  // Bots fill the hidden field; pretend success.
  if (String(fd.get("website") ?? "")) return { ok: true };
  const f = (k: string) => String(fd.get(k) ?? "");
  const d = schema.safeParse({ name: f("name"), company: f("company"), email: f("email").trim(), phone: f("phone"), country: f("country"), dest: f("dest"), product: f("product"), calc: f("calc") });
  if (!d.success) return { error: true };
  // The operator reads Russian, whatever language the visitor uses.
  const q = ru.bx.export.questions;
  const answers = { yes: ru.bx.export.yes, no: ru.bx.export.no, unsure: ru.bx.export.unsure };
  const list = questionsFor(d.data.dest).map((id) => `${q[id].ask} ${answers[f(`q_${id}`) as keyof typeof answers] ?? "—"}`);
  const message = [`Экспорт: ${countryName(d.data.dest, "ru")}. Товар: ${d.data.product}`, ...(d.data.calc ? [`Расчёт: ${d.data.calc}`] : []), "", ...list].join("\n").slice(0, 4000);
  const user = await getCurrentUser();
  const { name, company, email, phone, country } = d.data;
  const lang = f("lang");
  const lead = await db.inquiry.create({
    data: { kind: "SUPPLIER", name, company: company || null, email, phone: phone || null, country: country || null, message, lang: hasLocale(lang) ? lang : "en", userId: user?.id },
  });
  await notifyInquiry(lead);
  return { ok: true };
}
