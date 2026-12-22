import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { gated } from "@/lib/agent/actions";
import { placeBid } from "@/lib/bids";
import { releaseStock } from "@/lib/deal-stock";
import { applyPaymentEvent } from "@/lib/payments/events";
import { grantStaff } from "@/lib/staff";
import { forgive, tooMany } from "@/lib/throttle";
import { D, apiKey, bid, company, db, product, rfq, uid } from "./helpers";

before(async () => {
  for (const [quote, perUsd] of [["USD", 1], ["EUR", 0.9]] as const) await db.currencyRate.upsert({ where: { quote }, create: { quote, perUsd }, update: { perUsd } });
});
after(() => db.$disconnect());

async function agent(limits: { maxOrderUsd?: number; dailyUsd?: number }, scopes = ["read", "order"]) {
  const [buyer, seller] = await Promise.all([company("BUYER"), company()]);
  const [p, key] = await Promise.all([product(seller.id, [[1, 100]]), apiKey(buyer.id, limits)]);
  const caller = { companyId: buyer.id, keyId: key.id, scopes, maxOrderUsd: limits.maxOrderUsd ?? null, dailyUsd: limits.dailyUsd ?? null };
  const order = (quantity: number, requestId?: string) => gated({ caller: caller as never, via: "api" }, "place_order", { product: p.slug, quantity, address: "Hamburg, port 1", requestId }) as Promise<Record<string, unknown>>;
  return { buyer, seller, p, key, order, deals: () => db.deal.count({ where: { buyerId: buyer.id } }) };
}

test("agent: ten orders at once stay inside the daily limit", async () => {
  const a = await agent({ maxOrderUsd: 1000, dailyUsd: 1000 });
  const out = await Promise.all(Array.from({ length: 10 }, (_, i) => a.order(3, `r${i}`)));
  assert.equal(out.filter((x) => x.status === "done").length, 3);
  assert.equal(await a.deals(), 3);
});

test("agent: the same request sent five times makes one order", async () => {
  const a = await agent({ maxOrderUsd: 1000 });
  const id = uid();
  await Promise.allSettled(Array.from({ length: 5 }, () => a.order(2, id)));
  assert.equal(await a.deals(), 1);
  await a.order(2, id);
  assert.equal(await a.deals(), 1);
  await assert.rejects(a.order(5, id));
});

test("agent: over the limit, or without a limit, a person decides", async () => {
  const a = await agent({ maxOrderUsd: 150 });
  assert.equal((await a.order(2)).status, "pending_approval");
  const b = await agent({});
  assert.equal((await b.order(1)).status, "pending_approval");
  assert.equal((await a.deals()) + (await b.deals()), 0);
});

test("agent: a read-only key cannot order", async () => {
  const a = await agent({ maxOrderUsd: 1000 }, ["read"]);
  await assert.rejects(a.order(1), /permission/);
  assert.equal(await a.deals(), 0);
});

test("bids: two equal bids at once, only one is taken", async () => {
  const [buyer, s1, s2, s3] = await Promise.all([company("BUYER"), company(), company(), company()]);
  const lot = await rfq(buyer.id, { targetPrice: D(100), priceStep: D(5) });
  const out = await Promise.all([s1, s2, s3].map((s) => placeBid(s.id, lot, bid(90))));
  assert.equal(out.filter((x) => x.bid).length, 1);
  assert.equal(out.filter((x) => x.error === "auctionStep").length, 2);
});

test("bids: nothing is accepted after the deadline or above the start price", async () => {
  const [buyer, s] = await Promise.all([company("BUYER"), company()]);
  const late = await rfq(buyer.id, { closesAt: new Date(Date.now() - 1000) });
  assert.equal((await placeBid(s.id, late, bid(50))).error, "closed");
  const lot = await rfq(buyer.id, { targetPrice: D(100) });
  assert.equal((await placeBid(s.id, lot, bid(101))).error, "aboveStart");
});

test("payments: a provider message counts once, with the right sum, and never backwards", async () => {
  const [buyer, seller] = await Promise.all([company("BUYER"), company()]);
  const deal = await db.deal.create({ data: { buyerId: buyer.id, sellerId: seller.id, goodsTotal: D(100), currency: "USD", incoterm: "FCA" } });
  const ref = uid();
  const pay = await db.payment.create({ data: { dealId: deal.id, amount: D(100), currency: "USD", provider: "bank", providerRef: ref } as never });
  const event = (eventId: string, status: "CONFIRMED" | "PENDING" | "REFUNDED", amount = 100) => applyPaymentEvent("bank", { eventId: ref + eventId, providerRef: ref, status, amount: D(amount), currency: "USD" });
  assert.equal((await event("1", "CONFIRMED", 1)).outcome, "mismatch");
  const twice = await Promise.all([event("2", "CONFIRMED"), event("2", "CONFIRMED")]);
  assert.deepEqual(twice.map((x) => x.outcome).sort(), ["applied", "duplicate"]);
  assert.equal((await event("3", "REFUNDED")).outcome, "applied");
  assert.equal((await event("4", "CONFIRMED")).outcome, "ignored");
  assert.equal((await db.payment.findUniqueOrThrow({ where: { id: pay.id } })).status, "REFUNDED");
});

test("stock: a refused order gives the goods back once", async () => {
  const [buyer, seller] = await Promise.all([company("BUYER"), company()]);
  const p = await product(seller.id, [[1, 100]], { stock: D(5) });
  const deal = await db.deal.create({ data: { buyerId: buyer.id, sellerId: seller.id, goodsTotal: D(100), currency: "USD", incoterm: "FCA", items: { create: { productId: p.id, name: { en: "x" }, quantity: D(3), unit: "t", price: D(100), fromStock: D(3) } } } });
  await db.$transaction((tx) => releaseStock(tx as never, deal.id));
  await db.$transaction((tx) => releaseStock(tx as never, deal.id));
  assert.equal(Number((await db.product.findUniqueOrThrow({ where: { id: p.id } })).stock), 8);
});

test("sign-in: parallel attempts do not slip under the limit", async () => {
  const key = ["test", uid()];
  const out = await Promise.all(Array.from({ length: 12 }, () => tooMany([{ key, max: 5, minutes: 15 }])));
  assert.ok(out.filter((x) => !x).length <= 5);
  assert.equal(await tooMany([{ key, max: 5, minutes: 15 }]), true);
  await forgive(key);
  assert.equal(await tooMany([{ key, max: 5, minutes: 15 }]), false);
});

test("staff: rights go only to a confirmed address, and it is recorded", async () => {
  const email = `${uid()}@example.com`;
  await db.user.create({ data: { email } });
  assert.deepEqual(await grantStaff(db as never, [email]), []);
  await db.user.update({ where: { email }, data: { emailVerifiedAt: new Date() } });
  assert.deepEqual(await grantStaff(db as never, [email]), [email]);
  assert.equal(await db.staffEvent.count({ where: { email } }), 1);
});
