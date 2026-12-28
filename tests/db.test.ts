import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { gated } from "@/lib/agent/actions";
import { placeBid } from "@/lib/bids";
import { releaseStock } from "@/lib/deal-stock";
import { applyPaymentEvent } from "@/lib/payments/events";
import { resetSearchWords } from "@/lib/search";
import { findItems, itemsToDrafts } from "@/lib/producer-items";
import { refreshDemoDates } from "@/lib/demo-dates";
import { grantStaff } from "@/lib/staff";
import { forgive, tooMany } from "@/lib/throttle";
import { loadProducerItems } from "../prisma/producer-items";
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

test("producers' goods: found by words and price, put away when hidden, become drafts when the company joins", async () => {
  const id = uid();
  const p = await db.producer.create({ data: { slug: `maker-${id}`, name: `Maker ${id}`, country: "DE", domain: `${id}.example`, industries: ["machinery"], source: `test:${id}`, emails: [], letterKey: uid() } });
  const group = await db.category.create({ data: { slug: `machines-${id}`, name: { en: "Machines" } } });
  const cat = await db.category.create({ data: { slug: `pumps-${id}`, parentId: group.id, name: { en: "Pumps", ru: `Насосы${id}` } } });
  const row = (n: number, price: number | null, currency: string | null) => ({ producer: p.slug, cat: cat.slug, name: `Pump ${id} model ${n}`, lang: "en", brand: null, sku: `S${n}`, attrs: [{ key: "Power", value: `${n} kW` }], price, currency, unit: null, url: `https://${id}.example/${n}`, at: "2026-12-24", rank: n });
  const rows = [row(1, 90, "EUR"), row(2, 300, "USD"), row(3, null, null)];
  // The loader clears goods that left the file, so it runs on a database made for tests only.
  assert.equal((await loadProducerItems(db as never, rows)).items, 3);
  const rates = { USD: 1, EUR: 0.9 };
  resetSearchWords();
  const find = (f: object) => findItems({ lang: "en", q: `pump ${id}`, rates, ...f });
  assert.equal((await find({})).total, 3);
  assert.deepEqual((await find({ priceMax: 150, currency: "USD" })).items.map((i) => i.price), [90]);
  assert.deepEqual((await find({ sort: "expensive" })).items.map((i) => i.price), [300, 90, null]);
  assert.equal((await find({ q: `насосы${id} model` })).total, 3, "a word in another language finds the kind of goods");
  await db.producerItem.updateMany({ where: { producerId: p.id, rank: 2 }, data: { hidden: true } });
  assert.equal((await find({})).total, 2);
  await loadProducerItems(db as never, rows);
  assert.equal((await find({})).total, 2, "a new load does not bring a hidden item back");
  const owner = await company();
  await db.$transaction((tx) => itemsToDrafts(tx as never, p.id, owner.id, p.country));
  const drafts = await db.product.findMany({ where: { companyId: owner.id }, include: { priceTiers: true } });
  assert.equal(drafts.length, 2);
  assert.ok(drafts.every((d) => !d.published));
  assert.equal(drafts.flatMap((d) => d.priceTiers).length, 1);
  await db.producer.update({ where: { id: p.id }, data: { companyId: owner.id } });
  assert.equal((await find({})).total, 0);
});

test("search: a request always gets goods, and says when they are only close", async () => {
  const id = uid();
  const word = `zorvex${id.replace(/\d/g, "q")}`;
  const p = await db.producer.create({ data: { slug: `sm-${id}`, name: `Smelter ${id}`, country: "DE", domain: `s${id}.example`, industries: ["metals"], source: `test:s${id}`, emails: [], letterKey: uid() } });
  const group = await db.category.create({ data: { slug: `grp-${id}`, name: { en: `${word} goods` } } });
  const sold = await db.category.create({ data: { slug: `sold-${id}`, parentId: group.id, name: { en: "Ingots", ru: "Болванки" } } });
  await db.category.create({ data: { slug: `none-${id}`, parentId: group.id, name: { en: "Kwyjibo", ru: "Квижибо" } } });
  await db.producerItem.create({ data: { key: id, slug: `ingot-${id}`, producerId: p.id, categoryId: sold.id, name: "Barrenblock", lang: "de", attributes: [], sourceUrl: `https://s${id}.example/1`, seenAt: new Date(), search: "barrenblock" } });
  resetSearchWords();
  const find = (q: string, f: object = {}) => findItems({ lang: "ru", q, ...f });
  const mine = async (q: string, f: object = {}) => { const r = await find(q, f); return [r.match, r.items.some((i) => i.slug === `ingot-${id}`)]; };
  assert.deepEqual(await mine("barrenblock"), ["exact", true]);
  assert.deepEqual(await mine("barenblok"), ["exact", true], "misspelt");
  assert.deepEqual(await mine("болванка"), ["exact", true], "the kind's name in another language and form");
  assert.deepEqual(await mine(word), ["exact", true], "the name of the group covers the goods inside");
  assert.deepEqual(await mine("квижибо"), ["similar", true], "nobody sells it: goods next to it");
  assert.deepEqual(await mine("barrenblock", { origin: "FR" }), ["wider", true], "not from that country");
  assert.equal((await find("ъъъщщщыыы")).match, "any");
  assert.ok((await find("ъъъщщщыыы")).total > 0);
});

test("examples: expired lots and trips of demo companies move forward, real ones and those with real bids stay", async () => {
  const past = new Date(Date.now() - 3 * 86_400_000);
  const [demo, demoCarrier, real, seller] = await Promise.all([company("BUYER", { demo: true }), company("CARRIER", { demo: true }), company("BUYER"), company()]);
  const [mine, theirs, touched] = await Promise.all([rfq(demo.id, { closesAt: past }), rfq(real.id, { closesAt: past }), rfq(demo.id, { closesAt: past })]);
  await db.bid.create({ data: { rfqId: touched.id, supplierId: seller.id, unitPrice: 1, currency: "USD", incoterm: "DAP", leadTimeDays: 1, paymentTerms: "x", originCountry: "DE" } as never });
  const trip = await db.logisticsOffer.create({ data: { carrierId: demoCarrier.id, mode: "SEA", origin: "Mersin", originCountry: "TR", destination: "Hamburg", destCountry: "DE", departsAt: past, auctionEndsAt: new Date(past.getTime() - 86_400_000), transitDays: 5, capacity: 10, capacityUnit: "TEU", price: 100, currency: "USD" } });
  await refreshDemoDates(db);
  const closes = async (id: string) => (await db.rfq.findUniqueOrThrow({ where: { id } })).closesAt.getTime();
  assert.equal(await closes(mine.id), past.getTime() + 14 * 86_400_000);
  assert.equal(await closes(theirs.id), past.getTime());
  assert.equal(await closes(touched.id), past.getTime());
  const t = await db.logisticsOffer.findUniqueOrThrow({ where: { id: trip.id } });
  assert.ok(t.auctionEndsAt!.getTime() > Date.now() + 86_400_000);
  assert.equal(t.departsAt!.getTime() - t.auctionEndsAt!.getTime(), 86_400_000);
});
