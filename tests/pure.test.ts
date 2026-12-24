import { closest, conceptsOf, otherLayout, stem, toCyrillic } from "@/lib/search-words";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Prisma } from "@prisma/client";
import { needsApproval } from "@/lib/approvals";
import { lotFor } from "@/lib/lot";
import { convertKnown } from "@/lib/money";
import { canBecome } from "@/lib/payments/events";
import { sandboxFor } from "@/lib/payments/providers";
import { OFFERED_PAYMENTS, discounted, tierFor } from "@/lib/pricing";
import { publicAddress, safeOutboundUrl } from "@/lib/egress";
import { parseQty, parseQuick, QUICK_MAX } from "@/lib/quick-order";
import { clientIp } from "@/lib/throttle";
import { departed, isOpenTrip } from "@/lib/trips";

const D = (n: number) => new Prisma.Decimal(n);

test("quick order: quantities in Russian and English notation", () => {
  assert.equal(parseQty("1000"), 1000);
  assert.equal(parseQty("2,5"), 2.5);
  assert.equal(parseQty("2.5"), 2.5);
  assert.equal(parseQty("1 200"), 1200);
  assert.equal(parseQty("abc"), null);
});

test("quick order: a line with a wrong quantity or with zero is reported, never guessed", () => {
  const [a, b, c, d] = parseQuick("A-1;5\nA-2;many\nA-3;0\nA-4;1,000");
  assert.deepEqual([a.ref, a.qty, a.issue], ["A-1", 5, undefined]);
  assert.equal(b.issue, "noQty");
  assert.equal(c.issue, "zero");
  assert.equal(d.issue, "unclear");
});

test("quick order: lines over the limit are named, not dropped silently", () => {
  const lines = parseQuick(Array.from({ length: QUICK_MAX + 3 }, (_, i) => `SKU${i};1`).join("\n"));
  assert.equal(lines.length, QUICK_MAX + 3);
  assert.equal(lines.filter((l) => l.issue === "limit").length, 3);
});

test("money: an unknown rate gives no amount instead of the same number", () => {
  assert.equal(convertKnown(100, "RUB", "USD", { USD: 1 }), null);
  assert.equal(convertKnown(100, "USD", "USD", {}), 100);
});

test("approval: over the limit or with an unknown rate a manager decides", () => {
  const member = { role: "member", spendLimit: 1000, approvalLimit: null, budgetCurrency: "USD" };
  const rates = { USD: 1, EUR: 0.5 };
  assert.equal(needsApproval(member, 1000, "USD", rates), false);
  assert.equal(needsApproval(member, 1001, "USD", rates), true);
  assert.equal(needsApproval(member, 1, "TRY", rates), true);
  assert.equal(needsApproval({ ...member, role: "owner" }, 1e9, "USD", rates), false);
});

test("price: the tier follows the quantity", () => {
  const tiers = [{ minQty: D(1), price: D(100), incoterm: "FCA" }, { minQty: D(50), price: D(80), incoterm: "FCA" }];
  assert.equal(Number(tierFor(tiers, 10)?.price), 100);
  assert.equal(Number(tierFor(tiers, 50)?.price), 80);
  const p = { moq: D(1), unit: "t", priceTiers: tiers, promoPercent: null, promoUntil: null, stock: null, capacityMonth: null, capacityRampDays: null, unitWeightKg: null, attributes: null } as unknown as Parameters<typeof lotFor>[0];
  assert.equal(lotFor(p, { qty: 10, unit: "auto" })?.goods, 1000);
  assert.equal(lotFor(p, { qty: 50, unit: "t" })?.goods, 4000);
});

test("price: the order discount is taken once from the order sum", () => {
  const c = { discounts: [{ from: 1000, percent: 10 }], termsCurrency: "USD" };
  assert.equal(discounted(c, "USD", 100, 10, 1000, { USD: 1 }).total, 900);
  assert.equal(discounted(c, "USD", 100, 9, 900, { USD: 1 }).total, 900);
});

test("payments: a finished payment never goes back", () => {
  assert.equal(canBecome("PENDING", "CONFIRMED"), true);
  assert.equal(canBecome("REFUNDED", "CONFIRMED"), false);
  assert.equal(canBecome("RELEASED", "PENDING"), false);
});

test("payments: safe deal is not offered and test money is only for two demo companies", () => {
  assert.equal(OFFERED_PAYMENTS.includes("SAFE_DEAL"), false);
  const was = { ...process.env };
  Object.assign(process.env, { NODE_ENV: "production", PAYMENTS_SANDBOX: "1" });
  assert.equal(sandboxFor({ buyer: { demo: true }, seller: { demo: false } } as Parameters<typeof sandboxFor>[0]), false);
  assert.equal(sandboxFor({ buyer: { demo: true }, seller: { demo: true } } as Parameters<typeof sandboxFor>[0]), true);
  delete process.env.PAYMENTS_SANDBOX;
  assert.equal(sandboxFor({ buyer: { demo: true }, seller: { demo: true } } as Parameters<typeof sandboxFor>[0]), false);
  Object.assign(process.env, was);
});

test("trips: a ship that has left cannot be booked", () => {
  const day = 86_400_000;
  const trip = (d: number) => ({ active: true, departsAt: new Date(Date.now() + d * day), auctionEndsAt: null });
  assert.equal(isOpenTrip(trip(-2)), false);
  assert.equal(departed(trip(-2)), true);
  assert.equal(isOpenTrip(trip(2)), true);
});

test("egress: inner addresses are refused", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "169.254.169.254", "192.168.1.1", "::1", "fd00::1", "::ffff:127.0.0.1", "100.64.0.1"]) assert.equal(publicAddress(ip), false, ip);
  assert.equal(publicAddress("8.8.8.8"), true);
  assert.equal(await safeOutboundUrl("http://127.0.0.1:5432/"), false);
  assert.equal(await safeOutboundUrl("file:///etc/passwd"), false);
});

test("visitor address: what the visitor writes in x-forwarded-for is not believed", () => {
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  assert.equal(clientIp(h({ "x-real-ip": "5.5.5.5", "x-forwarded-for": "1.1.1.1" })), "5.5.5.5");
  assert.equal(clientIp(h({ "x-forwarded-for": "1.1.1.1, 5.5.5.5" })), "5.5.5.5");
});

test("search words: forms of a word meet, different words stay apart", () => {
  for (const [a, b] of [["насос", "насосы"], ["станок", "станки"], ["сталь", "стали"], ["медь", "медью"], ["pump", "pumps"], ["огурцы", "огурец"]]) assert.equal(stem(a), stem(b), `${a} ~ ${b}`);
  for (const [a, b] of [["медь", "мёд"], ["уголь", "угол"], ["рис", "риск"], ["сталь", "хрусталь"]]) assert.notEqual(stem(a), stem(b), `${a} ≠ ${b}`);
});

test("search words: misspellings, the other keyboard layout, meanings", () => {
  const known = new Map([["насос", 100], ["подшипник", 100], ["медь", 100], ["pump", 100]]);
  for (const [typo, right] of [["нассос", "насос"], ["падшипник", "подшипник"], ["насс", "насос"], ["pmup", "pump"]]) assert.equal(closest(typo, known)?.word, right);
  assert.equal(closest("трактор", known), null);
  assert.equal(otherLayout("yfcjc"), "насос");
  assert.equal(toCyrillic("nasos"), "насос");
  assert.ok(conceptsOf("металлы").some((c) => c.slugs.includes("metals")));
  assert.ok(conceptsOf("медный").some((c) => c.words.includes("copper")));
});
