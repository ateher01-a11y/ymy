export const DOCS = ["contract", "proforma", "invoice", "packing", "spec"] as const;
export type DocKindX = (typeof DOCS)[number];
