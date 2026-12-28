import type { Dictionary } from "@/lib/i18n";

/** Marks what an invented demo company publishes, so nobody takes it for a real offer. */
export function ExampleBadge({ of, dict, className = "" }: { of: { demo?: boolean | null } | null | undefined; dict: Dictionary; className?: string }) {
  if (!of?.demo) return null;
  return <span title={dict.example.note} data-testid="example-badge" className={`inline-block border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-amber-800 ${className}`}>{dict.example.badge}</span>;
}

/** The same in a full sentence, on the page of an example product, company, lot or trip. */
export function ExampleNote({ of, dict }: { of: { demo?: boolean | null } | null | undefined; dict: Dictionary }) {
  if (!of?.demo) return null;
  return <p data-testid="example-note" className="border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"><b>{dict.example.badge}.</b> {dict.example.note}</p>;
}
