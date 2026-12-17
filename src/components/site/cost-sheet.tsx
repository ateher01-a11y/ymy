import type { Dictionary, Locale } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import type { CostLine, LineGroup, Sheet } from "@/lib/landed-cost";

const GROUPS: LineGroup[] = ["transport", "special", "insurance", "export", "import", "certs", "inspection", "port", "bank", "money", "compliance", "docs"];

function fill(t: string, args: Record<string, string | number> | undefined) {
  return t.replace(/\{(\w+)\}/g, (_m, k) => (args && args[k] != null ? String(args[k]) : ""));
}

/** Label of a line: dictionary text with its arguments, transport modes and forums translated. */
export function lineLabel(l: CostLine, dict: Dictionary, money?: (v: number) => string) {
  const x = dict.costs;
  const args: Record<string, string | number> = { ...(l.args ?? {}) };
  if (typeof args.mode === "string" && args.mode) args.mode = dict.site.landed.modes[args.mode as keyof typeof dict.site.landed.modes] ?? args.mode;
  if (typeof args.forum === "string") args.forum = x.forums[args.forum as keyof typeof x.forums] ?? args.forum;
  if (typeof args.perDay === "number" && money) args.perDay = money(args.perDay);
  if (typeof args.level === "string") args.level = x.sanctionsLevel[args.level as keyof typeof x.sanctionsLevel] ?? args.level;
  if (l.id.startsWith("bank.")) {
    const id = l.id.slice(5) as keyof typeof dict.dealX.bank;
    return `${x.bankPrefix} ${dict.dealX.bank[id] ?? id}`;
  }
  const t = (x.lines as Record<string, string>)[l.id] ?? l.id;
  return fill(t, args);
}

/**
 * The full cost sheet: every cost of the purchase by group, who pays it under the price's Incoterms rule,
 * the buyer's total and the per-unit landed price. `open` shows the lines; otherwise a one-line summary
 * with the details folded.
 */
export function CostSheetView({ s, qty, unit, lang, dict, open = false }: { s: Sheet; qty: number; unit: string; lang: Locale; dict: Dictionary; open?: boolean }) {
  const x = dict.costs;
  const m = (v: number) => formatMoney(v, s.currency, lang);
  const lines = GROUPS.flatMap((g) => s.lines.filter((l) => l.group === g));
  return (
    <details className="mt-3 border border-line bg-white text-xs" open={open} data-testid="cost-sheet">
      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-2 px-3 py-2">
        <span className="font-medium text-slate-800">{x.title.replace("{term}", s.incoterm)}</span>
        <span>
          <b className="text-[15px] text-emerald-800" data-testid="sheet-total">{m(s.total)}</b>
          <span className="ms-1 text-muted">· {x.perUnit.replace("{price}", m(s.total / qty)).replace("{unit}", unit)}</span>
        </span>
      </summary>
      <div className="border-t border-line px-3 py-2">
        {s.sanctions !== "none" && (
          <p className={`mb-2 px-2 py-1 ${s.sanctions === "embargo" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-800"}`} data-testid="sheet-sanctions">
            {s.sanctions === "embargo" ? x.embargo : x.restricted}
          </p>
        )}
        <table className="w-full">
          <thead>
            <tr className="text-start text-muted">
              <th className="py-1 text-start font-normal">{x.item}</th>
              <th className="py-1 text-start font-normal">{x.payer}</th>
              <th className="py-1 text-end font-normal">{x.amount}</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-line/60">
              <td className="py-1">{x.goods}</td>
              <td className="py-1 text-muted">{x.buyer}</td>
              <td className="py-1 text-end">{m(s.goods)}</td>
            </tr>
            {lines.map((l, k) => {
              const g = k === 0 || lines[k - 1].group !== l.group ? l.group : null;
              return [
                g && (
                  <tr key={`g${k}`}>
                    <td colSpan={3} className="pt-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">{x.groups[g]}</td>
                  </tr>
                ),
                <tr key={k} className="border-t border-line/60 align-top" data-testid={`sheet-line-${l.id}`} data-payer={l.payer}>
                  <td className="py-1 pe-2">{lineLabel(l, dict, m)}</td>
                  <td className={`py-1 pe-2 ${l.payer === "seller" ? "text-slate-500" : "text-slate-700"}`}>{l.payer === "seller" ? (l.info ? x.seller : x.inPrice) : x.buyer}</td>
                  <td className={`py-1 text-end ${l.payer === "seller" || l.optional || l.info ? "text-slate-400" : ""}`}>
                    {l.amount == null ? (l.info ? x.reference : x.toCheck) : l.optional ? `${m(l.amount)} · ${x.optional}` : l.info ? `${m(l.amount)} · ${x.reference}` : l.amount === 0 ? (l.group === "port" ? x.withinFree : x.free) : m(l.amount)}
                  </td>
                </tr>,
              ];
            })}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-line">
              <td className="py-1" colSpan={2}>{x.extra}</td>
              <td className="py-1 text-end">+ {m(s.buyerExtra)}</td>
            </tr>
            {s.sellerInside > 0 && (
              <tr>
                <td className="py-1 text-muted" colSpan={2}>{x.inside.replace("{term}", s.incoterm)}</td>
                <td className="py-1 text-end text-muted">{m(s.sellerInside)}</td>
              </tr>
            )}
            <tr className="font-semibold">
              <td className="py-1" colSpan={2}>{x.total}</td>
              <td className="py-1 text-end text-emerald-800" data-testid="sheet-total-row">{m(s.total)}</td>
            </tr>
            {s.vat > 0 && (
              <tr>
                <td className="py-1 text-muted" colSpan={2}>{x.vat}</td>
                <td className="py-1 text-end text-muted" data-testid="sheet-vat">{m(s.vat)}</td>
              </tr>
            )}
          </tfoot>
        </table>
        <p className="mt-2 leading-4 text-muted">{x.note}</p>
      </div>
    </details>
  );
}
