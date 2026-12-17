import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { PaymentProvider, WebhookEvent } from "./types";

// Sandbox: simulated rails for demos and tests. Never moves money. On by default outside production.
export const paymentsSandbox = () => process.env.PAYMENTS_SANDBOX === "1" || (process.env.PAYMENTS_SANDBOX !== "0" && process.env.NODE_ENV !== "production");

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

function parseEvent(rawBody: string): WebhookEvent | null {
  try {
    const body = JSON.parse(rawBody) as { ref?: string; status?: string };
    const map: Record<string, WebhookEvent["status"]> = { paid: "CONFIRMED", held: "HELD", released: "RELEASED", failed: "FAILED", refunded: "REFUNDED" };
    return body.ref && body.status && map[body.status] ? { providerRef: body.ref, status: map[body.status] } : null;
  } catch {
    return null;
  }
}

/** Bank transfer by invoice details; the seller confirms receipt by hand. */
const manual: PaymentProvider = {
  id: "manual",
  kind: "manual",
  currencies: "any",
  enabled: () => true,
  sandbox: () => false,
  async create() {
    return { providerRef: ref("man"), status: "PENDING" };
  },
};

/**
 * Escrow ("safe deal"): the buyer pays into a held account, money goes to the seller when the
 * buyer accepts the goods, or back to the buyer if a dispute ends with cancellation.
 * Production needs a licensed partner (bank safe-deal account or escrow agent): ESCROW_API_KEY.
 */
const escrow: PaymentProvider = {
  id: "escrow",
  kind: "escrow",
  currencies: ["USD", "EUR", "AED", "CNY", "TRY", "RUB", "INR"],
  enabled: () => !!process.env.ESCROW_API_KEY || paymentsSandbox(),
  sandbox: () => !process.env.ESCROW_API_KEY,
  async create(req) {
    const providerRef = ref("esc");
    return {
      providerRef,
      status: "PENDING",
      instructions: { account: this.sandbox() ? "SANDBOX ESCROW · no real money" : "", reference: providerRef, amount: `${req.amount.toFixed(2)} ${req.currency}` },
    };
  },
  async webhook(raw, headers) {
    return verifySignature(raw, headers, process.env.ESCROW_WEBHOOK_SECRET) ? parseEvent(raw) : null;
  },
};

/**
 * Crypto invoices (stablecoins USDT/USDC, BTC, ETH, TON) through a crypto payment gateway: CRYPTO_GATEWAY_KEY.
 * Any deal currency: the amount is converted into the chosen coin at the exchange rate, fixed for 30 minutes.
 * Only for counterparties and countries where this is legal; the gateway does KYC/AML.
 */
const crypto: PaymentProvider = {
  id: "crypto",
  kind: "crypto",
  currencies: "any",
  enabled: () => !!process.env.CRYPTO_GATEWAY_KEY || paymentsSandbox(),
  sandbox: () => !process.env.CRYPTO_GATEWAY_KEY,
  async create(req) {
    const providerRef = ref("cry");
    const q = req.crypto ?? { asset: "USDT-TRC20", coin: "USDT", network: "TRON (TRC-20)", amount: req.amount, rate: 1, source: "", validUntil: new Date(Date.now() + 30 * 60_000) };
    return {
      providerRef,
      status: "PENDING",
      instructions: {
        asset: q.coin,
        network: q.network,
        address: this.sandbox() ? "SANDBOX-ADDRESS-NOT-FOR-REAL-FUNDS" : "",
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
 * Off until BANK_API_KEY is set: there is no sandbox stand-in, manual transfer covers it.
 */
const bank: PaymentProvider = {
  id: "bank",
  kind: "bank",
  currencies: ["USD", "EUR", "AED"],
  enabled: () => !!process.env.BANK_API_KEY,
  sandbox: () => false,
  async create() {
    throw new Error("Bank API adapter is not connected yet");
  },
  async webhook(raw, headers) {
    return verifySignature(raw, headers, process.env.BANK_WEBHOOK_SECRET) ? parseEvent(raw) : null;
  },
};

export const providers: Record<string, PaymentProvider> = { manual, escrow, crypto, bank };

export function availableProviders(currency: string) {
  return Object.values(providers).filter((p) => p.enabled() && (p.currencies === "any" || p.currencies.includes(currency)));
}
