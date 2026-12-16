import { createHmac } from "node:crypto";
import http from "node:http";
import { writeFileSync } from "node:fs";
import { base, launch, register, text, waitText } from "./lib.mjs";
const out = process.argv[2];
const ok = (label, cond) => console.log(cond ? "PASS" : "FAIL", label);

// Local webhook receiver
const got = [];
const server = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => { got.push({ path: req.url, event: req.headers["x-ymy-event"], sig: req.headers["x-ymy-signature"], body }); res.end("ok"); });
}).listen(4555);
const verify = (h, secret) => h.sig === "sha256=" + createHmac("sha256", secret).update(h.body).digest("hex");
const waitHook = async (path, event, ms = 8000) => {
  const t = Date.now();
  while (Date.now() - t < ms) { const h = got.find((x) => x.path === path && x.event === event); if (h) return h; await new Promise((r) => setTimeout(r, 200)); }
  return null;
};

const browser = await launch();
async function setup(page, hookPath) {
  await page.goto(`${base}/ru/account/integrations`, { waitUntil: "networkidle0" });
  await page.type("input[name=name]", "1С");
  await page.click("form:has(input[name=write]) button");
  await page.waitForSelector("[data-testid=new-key] input");
  const key = await page.$eval("[data-testid=new-key] input", (e) => e.value);
  await page.type("input[name=url]", `http://127.0.0.1:4555${hookPath}`);
  await page.click("form:has(input[name=events]) button");
  await waitText(page, "Вебхук добавлен");
  await page.reload({ waitUntil: "networkidle0" });
  const secret = await page.$eval("code.select-all", (e) => e.textContent);
  return { key, secret };
}
const api = (key, path, init = {}) =>
  fetch(`${base}/api/v1${path}`, { ...init, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json", ...(init.headers ?? {}) } });

const s = await register(browser, { company: "Демо API Поставщик", type: "SUPPLIER", country: "TR" });
const sup = await setup(s.page, "/supplier");
ok("key format", /^ymy_/.test(sup.key));
ok("no key → 401", (await api(null, "/me")).status === 401);
ok("bad key → 401", (await api("ymy_wrong", "/me")).status === 401);
const me = await (await api(sup.key, "/me")).json();
ok("me returns company + scopes", me.data.company.name === "Демо API Поставщик" && me.data.scopes.includes("write"));

// read-only key
await s.page.type("form:has(input[name=write]) input[name=name]", "BI");
await s.page.click("input[name=write]");
await s.page.click("form:has(input[name=write]) button");
await s.page.waitForFunction(() => document.querySelector("[data-testid=new-key] input")?.value.startsWith("ymy_"));
await new Promise((r) => setTimeout(r, 500));
const roKey = await s.page.$eval("[data-testid=new-key] input", (e) => e.value);
ok("read-only key cannot write → 403", (await api(roKey, "/stock", { method: "POST", body: JSON.stringify({ items: [{ sku: "X" }] }) })).status === 403);

// products upsert by SKU
const prod = { sku: "PIPE-219", name: { ru: "Труба стальная 219×8", en: "Steel pipe 219x8" }, category: "metals", origin: "TR", unit: "t", currency: "USD", moq: 20, incoterms: ["FOB", "CIF"], priceTiers: [{ minQty: 20, price: 850 }, { minQty: 100, price: 820 }], stock: 500 };
const r1 = await api(sup.key, "/products", { method: "POST", body: JSON.stringify(prod) });
const p1 = await r1.json();
ok("product created 201", r1.status === 201 && p1.data.sku === "PIPE-219");
const r2 = await api(sup.key, "/products", { method: "POST", body: JSON.stringify({ ...prod, leadTimeDays: 25 }) });
ok("same SKU → update 200", r2.status === 200 && (await r2.json()).data.id === p1.data.id);
const bad = await api(sup.key, "/products", { method: "POST", body: JSON.stringify({ sku: "X" }) });
ok("invalid product → 422", bad.status === 422);

// stock batch
const st = await (await api(sup.key, "/stock", { method: "POST", body: JSON.stringify({ items: [
  { sku: "PIPE-219", stock: 1250, price: 812.5 },
  { sku: "VALVE-50", name: "Задвижка DN50", category: "machinery", origin: "TR", price: 95, currency: "USD", stock: 300, unit: "pcs", moq: 10 },
  { sku: "", stock: 1 },
] }) })).json();
ok(`stock batch updated=1 created=1 errors=1 (${st.data.updated}/${st.data.created}/${st.data.errors.length})`, st.data.updated === 1 && st.data.created === 1 && st.data.errors.length === 1);
const one = await (await api(sup.key, "/products/PIPE-219")).json();
ok("stock and base price applied", one.data.stock === 1250 && one.data.priceTiers[0].price === 812.5);
await s.page.goto(`${base}/ru/products/${p1.data.slug}`, { waitUntil: "networkidle0" });
const stockTxt = await s.page.$eval("[data-testid=stock]", (e) => e.textContent);
ok(`product page shows stock (${stockTxt.trim()})`, /1\s?250/.test(stockTxt));
await s.page.screenshot({ path: `${out}/step10_product_stock.png` });

// CSV upload through the page, YML through the API
writeFileSync("/tmp/price.csv", "sku;price;currency;stock\nPIPE-219;799,90;USD;1100\nVALVE-50;;;0\nNOPE-1;10;USD;5\n");
await s.page.goto(`${base}/ru/account/integrations`, { waitUntil: "networkidle0" });
const file = await s.page.$("input[name=file]");
await file.uploadFile("/tmp/price.csv");
await s.page.click("form:has(input[name=file]) button");
await s.page.waitForSelector("[data-testid=import-result]", { timeout: 20000 });
const imp = await s.page.$eval("[data-testid=import-result]", (e) => e.textContent);
ok(`CSV import via page: ${imp}`, imp.includes("обновлено 2") && imp.includes("ошибок 1"));
const yml = `<?xml version="1.0"?><yml_catalog><shop><offers><offer id="1"><vendorCode>VALVE-50</vendorCode><price>90</price><currencyId>USD</currencyId><count>42</count></offer></offers></shop></yml_catalog>`;
const ry = await api(sup.key, "/imports", { method: "POST", body: yml, headers: { "content-type": "application/xml" } });
const ryj = await ry.json();
ok("YML import via API", ry.status === 201 && ryj.data.updated === 1);
const v = await (await api(sup.key, "/products/VALVE-50")).json();
ok("YML stock applied (42)", v.data.stock === 42);
const log = await (await api(sup.key, "/imports")).json();
ok(`import log has 3 runs (${log.data.length})`, log.data.length === 3);

// Buyer: tender through the API, supplier bids through the API, webhooks fire
const b = await register(browser, { company: "Демо API Покупатель", type: "BUYER", country: "RU" });
const buy = await setup(b.page, "/buyer");
const rr = await api(buy.key, "/rfqs", { method: "POST", body: JSON.stringify({ title: "Трубы стальные 219 мм, 300 т", category: "metals", quantity: 300, unit: "t", destination: "Санкт-Петербург", destCountry: "RU", currency: "USD", incoterms: ["CIF"], verifiedOnly: false }) });
const rfq = (await rr.json()).data;
ok("tender created via API", rr.status === 201 && rfq.status === "OPEN");
const open = await (await api(sup.key, "/rfqs?category=metals")).json();
ok("supplier sees the tender in open list", open.data.some((x) => x.id === rfq.id));
const bidRes = await api(sup.key, `/rfqs/${rfq.id}/bids`, { method: "POST", body: JSON.stringify({ unitPrice: 805, currency: "USD", incoterm: "CIF", leadTimeDays: 30, paymentTerms: "30% аванс, 70% по B/L", originCountry: "TR", deliveryOptions: [{ mode: "SEA", price: 0, days: 12, via: "Mersin" }] }) });
ok("bid via API 201", bidRes.status === 201);
ok("buyer can't bid on own tender → 403/409", [403, 409].includes((await api(buy.key, `/rfqs/${rfq.id}/bids`, { method: "POST", body: "{}" })).status));
const hb = await waitHook("/buyer", "bid.received");
ok("buyer got bid.received with valid signature", hb && verify(hb, buy.secret));
const detail = await (await api(buy.key, `/rfqs/${rfq.id}`)).json();
ok("buyer sees bid with landed price", detail.data.bids[0]?.landedPerUnit === 805);

// award on the site → deal webhooks
await b.page.goto(`${base}/ru/rfq/${rfq.id}`, { waitUntil: "networkidle0" });
await b.page.click("form button.bg-emerald-700");
await b.page.waitForFunction(() => location.pathname.includes("/deals/"), { timeout: 20000 });
const dealId = b.page.url().split("/deals/")[1];
const ha = await waitHook("/supplier", "bid.awarded");
ok("supplier got bid.awarded", ha && verify(ha, sup.secret) && JSON.parse(ha.body).data.dealId === dealId);
ok("both got deal.status_changed", !!(await waitHook("/supplier", "deal.status_changed")) && !!(await waitHook("/buyer", "deal.status_changed")));

// tracking
const tr = await api(sup.key, `/deals/${dealId}/tracking`, { method: "POST", body: JSON.stringify({ status: "departed", location: "Mersin", container: "MSKU1234567", eta: "2027-01-20" }) });
ok("tracking 201", tr.status === 201);
const ht = await waitHook("/buyer", "tracking.updated");
ok("buyer got tracking.updated", ht && JSON.parse(ht.body).data.container === "MSKU1234567");
const outsider = await register(browser, { company: "Демо Посторонний", type: "BUYER", country: "DE" });
const out1 = await setup(outsider.page, "/outsider");
ok("outsider can't see the deal → 404", (await api(out1.key, `/deals/${dealId}`)).status === 404);
const dd = await (await api(buy.key, `/deals/${dealId}`)).json();
ok("deal events include tracking", dd.data.events.some((e) => e.type === "tracking"));
const deals = await (await api(sup.key, "/deals")).json();
ok("supplier deals list", deals.data.some((x) => x.id === dealId));
await b.page.reload({ waitUntil: "networkidle0" });
ok("deal page shows cargo status", (await text(b.page)).includes("Статус груза: departed · Mersin"));

// ping and delivery log
await s.page.goto(`${base}/ru/account/integrations`, { waitUntil: "networkidle0" });
await Promise.all([s.page.waitForNavigation({ waitUntil: "networkidle0" }), s.page.click("form:has(input[name=endpointId]) button.text-blue-700")]);
ok("ping delivered", !!(await waitHook("/supplier", "ping")));
const pageTxt = await text(s.page);
ok("delivery log shows delivered", pageTxt.includes("доставлено 200"));
await s.page.screenshot({ path: `${out}/step10_integrations.png`, fullPage: true });

// carrier publishes a route via API
const c = await register(browser, { company: "Демо API Перевозчик", type: "CARRIER", country: "RU" });
const car = await setup(c.page, "/carrier");
const ro = await api(car.key, "/logistics/offers", { method: "POST", body: JSON.stringify({ mode: "SEA", origin: "Санкт-Петербург", originCountry: "RU", destination: "Мерсин", destCountry: "TR", via: ["Пирей"], transitDays: 14, capacity: 40, capacityUnit: "TEU", price: 1450, currency: "USD", hot: true }) });
ok("carrier route via API 201", ro.status === 201);
ok("supplier can't publish routes → 403", (await api(sup.key, "/logistics/offers", { method: "POST", body: "{}" })).status === 403);
const routes = await (await api(sup.key, "/logistics/offers?from=RU&to=TR&hot=1")).json();
ok("route found by filters", routes.data.some((x) => x.carrier.name === "Демо API Перевозчик"));

// revoke
await s.page.goto(`${base}/ru/account/integrations`, { waitUntil: "networkidle0" });
await Promise.all([s.page.waitForNavigation({ waitUntil: "networkidle0" }), s.page.click("form:has(input[name=keyId]) button")]);
const stillOk = [(await api(sup.key, "/me")).status, (await api(roKey, "/me")).status];
ok(`one key revoked → 401 for it (${stillOk})`, stillOk.includes(401));

const spec = await (await fetch(`${base}/api/v1/openapi.json`)).json();
ok(`openapi has ${Object.keys(spec.paths).length} paths and ${Object.keys(spec.webhooks).length} webhooks`, Object.keys(spec.paths).length >= 14);
await s.page.goto(`${base}/ru/developers`, { waitUntil: "networkidle0" });
await s.page.screenshot({ path: `${out}/step10_developers.png`, fullPage: true });
await s.page.goto(`${base}/zh/developers`, { waitUntil: "networkidle0" });
ok("developers page in Chinese", (await text(s.page)).includes("开发者 API"));
await browser.close();
server.close();
