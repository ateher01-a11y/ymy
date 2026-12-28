/**
 * Which payment partners are really connected. A key in .env is not enough: the adapter in lib/payments/providers.ts
 * has to be written for the partner's own API and accepted in its sandbox first. Turn a flag on in the same change.
 */
export const PAYMENTS_CONNECTED = { escrow: false, crypto: false, bank: false } as const satisfies Record<string, boolean>;

/** "Safe deal" can be chosen for an order only while an escrow partner holds the money. */
export const SAFE_DEAL_LIVE: boolean = PAYMENTS_CONNECTED.escrow;
/** Same for cargo insurance: without an insurer the portal shows an estimate and issues nothing. */
export const INSURER_CONNECTED: boolean = false;
