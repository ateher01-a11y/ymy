import type { PaymentStatus } from "@prisma/client";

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

export type WebhookEvent = { providerRef: string; status: PaymentStatus };

export interface PaymentProvider {
  id: string;
  /** "escrow" holds funds until the buyer accepts the goods. */
  kind: "manual" | "bank" | "escrow" | "crypto";
  currencies: string[] | "any";
  /** Configured with keys, or running in sandbox. Disabled providers are not offered. */
  enabled(): boolean;
  sandbox(): boolean;
  create(req: PaymentRequest): Promise<ProviderResult>;
  /** Verifies the provider's signature and maps its payload to a status change; null = ignore. */
  webhook?(rawBody: string, headers: Headers): Promise<WebhookEvent | null>;
}
