import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PAYMENTS_CONNECTED } from "@/config/payments";
import type { PaymentProvider, WebhookEvent } from "./types";

type Parties = { buyer: { demo: boolean }; seller: { demo: boolean } };

/**
 * Sandbox: simulated rails for demos and tests, no money moves. A simulated "paid" must never reach a real company,
 * so on a live site it works only between two demo companies; on a developer's machine, for every deal.
 */
export function sandboxFor(deal: Parties) {
  if (process.env.NODE_ENV !== "production") return process.env.PAYMENTS_SANDBOX !== "0";
  return process.env.PAYMENTS_SANDBOX === "1" && deal.buyer.demo && deal.seller.demo;
}

const ref = (prefix: string) => `${prefix}_${randomBytes(8).toString("hex")}`;

/**
 * Webhook signature: hex HMAC-SHA256 of the raw body with the provider's secret, in "x-signature".
 * Real providers sign differently; each adapter swaps this for the provider's own scheme.
 */
function verifySignature(rawBody: string, headers: Headers, secret: string | undefined) {
  if (!secret) return false;
  const got = headers.get("x-signature") ?? "";
  const want = createHmac("sha256", secret).update(rawBody).digest("hex");
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

/** { id, ref, status, amount, currency }: a message without its own id, the amount or the currency is refused. */
export function parseEvent(rawBody: string): WebhookEvent | null {
  try {
    const body = JSON.parse(rawBody) as { id?: unknown; ref?: unknown; status?: unknown; amount?: unknown; currency?: unknown };
    const map = new Map<unknown, WebhookEvent["status"]>([["paid", "CONFIRMED"], ["held", "HELD"], ["released", "RELEASED"], ["failed", "FAILED"], ["refunded", "REFUNDED"]]);
    const status = map.get(body.status);
    const text = typeof body.amount === "number" || typeof body.amount === "string" ? String(body.amount) : "";
    if (!status || typeof body.id !== "string" || !body.id || typeof body.ref !== "string" || !body.ref || typeof body.currency !== "string" || !/^\d+(\.\d+)?$/.test(text)) return null;
    return { eventId: body.id.slice(0, 200), providerRef: body.ref, status, amount: new Prisma.Decimal(text), currency: body.currency.toUpperCase() };
  } catch {
    return null;
  }
}

/** Bank transfer by invoice details; the seller confirms receipt by hand. */
const manual: PaymentProvider = {
  id: "manual",
  kind: "manual",
  currencies: "any",
  connected: true,
  async create() {
    return { providerRef: ref("man"), status: "PENDING" };
  },
};

/**
 * Escrow ("safe deal"): the buyer pays into a held account, money goes to the seller when the
 * buyer accepts the goods, or back to the buyer if a dispute ends with cancellation.
 * Only the sandbox exists: production needs a licensed partner (bank safe-deal account or escrow agent) and its adapter here.
 */
const escrow: PaymentProvider = {
  id: "escrow",
  kind: "escrow",
  currencies: ["USD", "EUR", "AED", "CNY", "TRY", "RUB", "INR"],
  connected: PAYMENTS_CONNECTED.escrow,
  async create(req) {
    const providerRef = ref("esc");
    return {
      providerRef,
      status: "PENDING",
      instructions: { account: "SANDBOX ESCROW · no real money", reference: providerRef, amount: `${req.amount.toFixed(2)} ${req.currency}` },
    };
  },
  async webhook(raw, headers) {
    return verifySignature(raw, headers, process.env.ESCROW_WEBHOOK_SECRET) ? parseEvent(raw) : null;
  },
};

/**
 * Crypto invoices (stablecoins USDT/USDC, BTC, ETH, TON) through a crypto payment gateway. Only the sandbox exists so far.
 * Any deal currency: the amount is converted into the chosen coin at the exchange rate, fixed for 30 minutes.
 * Only for counterparties and countries where this is legal; the gateway does KYC/AML.
 */
const crypto: PaymentProvider = {
  id: "crypto",
  kind: "crypto",
  currencies: "any",
  connected: PAYMENTS_CONNECTED.crypto,
  async create(req) {
    const providerRef = ref("cry");
    const q = req.crypto ?? { asset: "USDT-TRC20", coin: "USDT", network: "TRON (TRC-20)", amount: req.amount, rate: 1, source: "", validUntil: new Date(Date.now() + 30 * 60_000) };
    return {
      providerRef,
      status: "PENDING",
      instructions: {
        asset: q.coin,
        network: q.network,
        address: "SANDBOX-ADDRESS-NOT-FOR-REAL-FUNDS",
        amount: `${q.amount} ${q.coin}`,
        rate: q.coin === req.currency ? "" : `1 ${q.coin} = ${Number(q.rate.toPrecision(8))} ${req.currency}${q.source ? ` · ${q.source}` : ""}`,
        validUntil: q.validUntil.toISOString(),
        reference: providerRef,
      },
    };
  },
  async webhook(raw, headers) {
    return verifySignature(raw, headers, process.env.CRYPTO_WEBHOOK_SECRET) ? parseEvent(raw) : null;
  },
};

/**
 * Bank API (business accounts with open-banking payment initiation, e.g. a neobank).
 * Off until the adapter is written: there is no sandbox stand-in, manual transfer covers it.
 */
const bank: PaymentProvider = {
  id: "bank",
  kind: "bank",
  currencies: ["USD", "EUR", "AED"],
  connected: PAYMENTS_CONNECTED.bank,
  async create() {
    throw new Error("Bank API adapter is not connected yet");
  },
  async webhook(raw, headers) {
    return verifySignature(raw, headers, process.env.BANK_WEBHOOK_SECRET) ? parseEvent(raw) : null;
  },
};

export const providers: Record<string, PaymentProvider> = { manual, escrow, crypto, bank };

/** Rails offered for a deal: connected ones, plus simulated escrow and crypto where the sandbox is allowed. */
export function railsFor(deal: Parties & { currency: string }): { id: string; sandbox: boolean; provider: PaymentProvider }[] {
  const sandbox = sandboxFor(deal);
  return Object.values(providers)
    .filter((p) => (p.connected || (sandbox && p.id !== "bank")) && (p.currencies === "any" || p.currencies.includes(deal.currency)))
    .map((p) => ({ id: p.id, sandbox: !p.connected, provider: p }));
}
