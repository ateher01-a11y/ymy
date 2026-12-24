import type { PaymentStatus, Prisma } from "@prisma/client";

/** What a provider needs to start a payment for a deal. */
export type PaymentRequest = {
  paymentId: string;
  dealId: string;
  amount: number;
  currency: string;
  payerCompany: string;
  payeeCompany: string;
  /** Crypto: the coin and network the payer chose and the amount in that coin at a rate fixed for 30 minutes. */
  crypto?: CryptoQuote;
};

export type CryptoQuote = { asset: string; coin: string; network: string; amount: number; rate: number; source: string; validUntil: Date };

/** Shown to the payer: bank details, a crypto address, or a checkout link. */
export type Instructions = Record<string, string>;

export type ProviderResult = { providerRef: string; status: PaymentStatus; instructions?: Instructions };

/** eventId is the provider's own id of the message; amount and currency are what the provider says was paid. */
export type WebhookEvent = { eventId: string; providerRef: string; status: PaymentStatus; amount: Prisma.Decimal; currency: string };

export interface PaymentProvider {
  id: string;
  /** "escrow" holds funds until the buyer accepts the goods. */
  kind: "manual" | "bank" | "escrow" | "crypto";
  currencies: string[] | "any";
  /** A real partner stands behind it (src/config/payments.ts). Until then it exists only as a sandbox. */
  connected: boolean;
  create(req: PaymentRequest): Promise<ProviderResult>;
  /** Verifies the provider's signature and maps its payload to a status change; null = ignore. */
  webhook?(rawBody: string, headers: Headers): Promise<WebhookEvent | null>;
}
