"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ensureOwnerKey, getCart } from "@/lib/cart";
import { db } from "@/lib/db";
import { hasLocale, t, type Locale } from "@/lib/i18n";
import { lotFor } from "@/lib/lot";
import { formatMoney } from "@/lib/money";
import { parseQuick, QUICK_MAX, xlsxToText, type QuickIssue } from "@/lib/quick-order";

const langOf = (fd: FormData) => (hasLocale(String(fd.get("lang"))) ? String(fd.get("lang")) : "en");

async function addLines(lines: { productId: string; qty: number }[]) {
  const key = await ensureOwnerKey();
  for (const l of lines) {
    const p = await db.product.findUnique({ where: { id: l.productId }, select: { id: true, moq: true, published: true } });
    if (!p?.published) continue;
    const quantity = Math.max(l.qty, Number(p.moq));
    await db.cartItem.upsert({ where: { ownerKey_productId: { ownerKey: key, productId: p.id } }, create: { ownerKey: key, productId: p.id, quantity }, update: { quantity } });
  }
  revalidatePath("/", "layout");
}

export type QuickOption = { id: string; name: string; seller: string; unit: string; qty: number; moq: number; raised: boolean; price: string; inCart: number | null };
export type QuickRow = { line: number; ref: string; asked: number | null; status: "ok" | "choose" | "duplicate" | "missing" | "fraction" | QuickIssue; options: QuickOption[] };
export type QuickState = { rows?: QuickRow[]; empty?: boolean };

const WHOLE = new Set(["pcs", "set"]);

/** First step of the quick order: reads the list and shows what each line means. The cart is not touched. */
export async function previewQuick(_prev: QuickState, fd: FormData): Promise<QuickState> {
  const lang = langOf(fd) as Locale;
  let text = String(fd.get("lines") ?? "");
  const file = fd.get("file");
  if (file && typeof file === "object" && "arrayBuffer" in file && file.size > 0 && file.size < 5_000_000) {
    const buf = Buffer.from(await file.arrayBuffer());
    text += "\n" + (buf.subarray(0, 2).toString() === "PK" ? xlsxToText(buf) : buf.toString("utf8"));
  }
  const lines = parseQuick(text);
  if (!lines.length) return { empty: true };
  const refs = [...new Set(lines.filter((l) => l.qty != null).map((l) => l.ref))];
  const products = await db.product.findMany({
    where: { published: true, company: { blocked: false }, OR: [{ slug: { in: refs } }, { sku: { in: refs } }, { id: { in: refs } }] },
    include: { company: { select: { name: true } }, priceTiers: true },
    orderBy: { updatedAt: "desc" },
  });
  const cart = new Map((await getCart()).map((c) => [c.productId, Number(c.quantity)]));
  const rows: QuickRow[] = lines.map((l) => {
    const base = { line: l.line, ref: l.ref, asked: l.qty, options: [] as QuickOption[] };
    if (l.qty == null) return { ...base, status: l.issue ?? "noQty" };
    // The product's own address names one product; a seller's article may belong to several sellers.
    const exact = products.find((p) => p.slug === l.ref || p.id === l.ref);
    const found = exact ? [exact] : products.filter((p) => p.sku === l.ref);
    if (!found.length) return { ...base, status: "missing" };
    if (!Number.isInteger(l.qty) && found.every((p) => WHOLE.has(p.unit))) return { ...base, status: "fraction" };
    const options = found.filter((p) => Number.isInteger(l.qty!) || !WHOLE.has(p.unit)).map((p) => {
      const lot = lotFor(p, { qty: l.qty!, unit: "auto" });
      return {
        id: p.id, name: t(p.name, lang), seller: p.company.name, unit: p.unit, qty: lot?.qty ?? Math.max(l.qty!, Number(p.moq)), moq: Number(p.moq), raised: l.qty! < Number(p.moq),
        price: lot ? formatMoney(lot.unitPrice, p.currency, lang) : "", inCart: cart.get(p.id) ?? null,
      };
    });
    return { ...base, status: options.length > 1 ? "choose" : "ok", options };
  });
  // The same product twice: the cart holds one line per product, so the last one counts and the earlier are marked.
  const seen = new Set<string>();
  for (const r of [...rows].reverse()) {
    if (r.status !== "ok") continue;
    if (seen.has(r.options[0].id)) r.status = "duplicate";
    seen.add(r.options[0].id);
  }
  return { rows };
}

/** Second step: the lines the buyer left selected go into the cart ("pick" = "productId|quantity"). */
export async function addQuick(fd: FormData) {
  const lang = langOf(fd);
  const lines = [...fd.entries()].filter(([k, v]) => k.startsWith("pick_") && v).map(([, v]) => String(v).split("|")).map(([productId, q]) => ({ productId, qty: Number(q) })).filter((l) => l.qty > 0).slice(0, QUICK_MAX);
  await addLines(lines);
  redirect(lines.length ? `/${lang}/cart` : `/${lang}/cart/quick`);
}

/** Saves the current cart as a named purchase list for repeat buying. */
export async function savePurchaseList(fd: FormData) {
  const lang = langOf(fd);
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  if (!company) redirect(`/${lang}/login?next=/${lang}/cart/quick`);
  const lines = await getCart();
  if (!lines.length) redirect(`/${lang}/cart/quick?err=empty`);
  const name = String(fd.get("name") ?? "").trim().slice(0, 80) || new Date().toISOString().slice(0, 10);
  await db.purchaseList.create({ data: { companyId: company.id, name, items: lines.map((l) => ({ productId: l.productId, quantity: Number(l.quantity) })) } });
  redirect(`/${lang}/cart/quick?saved=1#lists`);
}

export async function loadPurchaseList(fd: FormData) {
  const lang = langOf(fd);
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  const list = company ? await db.purchaseList.findFirst({ where: { id: String(fd.get("listId") ?? ""), companyId: company.id } }) : null;
  if (!list) redirect(`/${lang}/cart/quick`);
  await addLines((list.items as { productId: string; quantity: number }[]).map((i) => ({ productId: i.productId, qty: i.quantity })));
  redirect(`/${lang}/cart`);
}

export async function deletePurchaseList(fd: FormData) {
  const lang = langOf(fd);
  const user = await getCurrentUser();
  const company = user?.memberships[0]?.company;
  if (company) await db.purchaseList.deleteMany({ where: { id: String(fd.get("listId") ?? ""), companyId: company.id } });
  redirect(`/${lang}/cart/quick#lists`);
}
