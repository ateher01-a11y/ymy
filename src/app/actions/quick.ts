"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { ensureOwnerKey, getCart } from "@/lib/cart";
import { db } from "@/lib/db";
import { hasLocale } from "@/lib/i18n";
import { parseQuick, xlsxToText } from "@/lib/quick-order";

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

/** Quick order: pasted lines or an uploaded CSV / XLSX of "article; quantity" go into the cart in one step. */
export async function quickOrder(fd: FormData) {
  const lang = langOf(fd);
  let text = String(fd.get("lines") ?? "");
  const file = fd.get("file");
  if (file && typeof file === "object" && "arrayBuffer" in file && file.size > 0 && file.size < 5_000_000) {
    const buf = Buffer.from(await file.arrayBuffer());
    text += "\n" + (buf.subarray(0, 2).toString() === "PK" ? xlsxToText(buf) : buf.toString("utf8"));
  }
  const lines = parseQuick(text);
  const found: { productId: string; qty: number }[] = [];
  const missing: string[] = [];
  for (const l of lines) {
    const p = await db.product.findFirst({ where: { published: true, OR: [{ slug: l.ref }, { sku: l.ref }, { id: l.ref }] }, select: { id: true }, orderBy: { updatedAt: "desc" } });
    if (p) found.push({ productId: p.id, qty: l.qty });
    else missing.push(l.ref);
  }
  await addLines(found);
  const q = new URLSearchParams({ added: String(found.length) });
  if (missing.length) q.set("missing", missing.slice(0, 30).join(" "));
  redirect(`/${lang}/cart/quick?${q}`);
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
