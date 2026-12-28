/** One position (variant) of a product type: its own paragraph and, where it has one, its Russian (GOST) grade. */
export type VariantText = {
  text: string;
  /** Russian standard equivalent, shown as the "Аналог по ГОСТ" characteristic and searchable. */
  gost?: string;
  /** Corrected Russian variant name, when the demo catalog had it wrong (e.g. 42,5Н for CEM I 42.5R). */
  rename?: string;
};

/** Texts of one product type: a block on the type, questions and answers, and one entry per variant (keyed by English variant name). */
export type TypeTexts = {
  /** Characteristics common to every variant (key, value), added when the product has none under that key. */
  attrs?: [string, string][];
  about: string;
  faq: [string, string][];
  variants: Record<string, VariantText>;
};
