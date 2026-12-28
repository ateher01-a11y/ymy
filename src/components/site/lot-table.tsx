import { ExampleBadge } from "@/components/site/example";
import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { toggleLotFavorite } from "@/app/actions/lots";
import { t, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatMoney } from "@/lib/money";
import type { LotTableRow, LotSort } from "@/lib/lots";
import { flag } from "@/components/site/blocks";

const COLS: LotSort[] = ["items", "buyer", "start", "current", "published", "left"];

/**
 * The auction table of the old ymy.ru: star, lot name with hot / one-off / archive marks,
 * positions, customer and region, start and current price, published, days left; sortable headers.
 */
export function LotTable({
  lots, lang, dict, favs, path, query, sort, dir, back,
}: {
  lots: LotTableRow[]; lang: Locale; dict: Dictionary; favs: Set<string>;
  path: string; query: Record<string, string>; sort?: LotSort; dir?: "asc" | "desc"; back: string;
}) {
  const l = dict.lots;
  const sortHref = (col: LotSort) => {
    const q = new URLSearchParams({ ...query, sort: col, dir: sort === col && dir !== "desc" ? "desc" : "asc" });
    return `${path}?${q}#lots`;
  };
  const head = (col: LotSort, className = "") => (
    <th className={`px-3 py-3 font-normal ${className}`}>
      <Link href={sortHref(col)} className="inline-flex items-center gap-1 hover:text-white/80">
        {l.cols[col]}
        <span className="text-[10px]">{sort === col ? (dir === "desc" ? "▼" : "▲") : "▾"}</span>
      </Link>
    </th>
  );
  if (!lots.length) return <div className="border border-dashed border-line bg-tile-light p-8 text-center text-muted">{l.empty}</div>;
  const date = new Intl.DateTimeFormat(lang, { dateStyle: "short" });
  return (
    <div className="overflow-x-auto" id="lots">
      <table className="w-full min-w-[980px] border border-line text-sm" data-testid="lot-table">
        <thead className="bg-navy text-start text-white">
          <tr>
            <th className="w-10" />
            {head("name", "text-start")}
            {COLS.map((c) => head(c, c === "buyer" ? "text-start" : "text-end"))}
          </tr>
        </thead>
        <tbody>
          {lots.map(({ r, positions, current, left, archived }) => {
            const fav = favs.has(r.id);
            return (
              <tr key={r.id} className={`border-t border-line align-top hover:bg-tile-light ${r.hot && !archived ? "bg-orange-50/60" : "bg-white"}`} data-testid="lot-row">
                <td className="px-2 py-3 text-center">
                  <form action={toggleLotFavorite}>
                    <input type="hidden" name="lang" value={lang} />
                    <input type="hidden" name="rfqId" value={r.id} />
                    <input type="hidden" name="back" value={back} />
                    <button aria-label={fav ? l.unfav : l.fav} title={fav ? l.unfav : l.fav} data-testid="lot-fav">
                      <img src={fav ? "/img/favoriteActive.svg" : "/img/favorite.svg"} alt="" className="h-5 w-5" />
                    </button>
                  </form>
                </td>
                <td className="px-3 py-3">
                  <Link href={`/${lang}/rfq/${urlKey(r)}`} className="font-medium text-navy hover:text-brand hover:underline">
                    {r.hot && !archived && <img src="/img/fire.png" alt={l.hot} title={l.hot} className="me-1 inline h-4 w-4 align-[-2px]" />}
                    {r.title}
                  </Link>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
                    <span className="bg-tile-light px-1.5 py-0.5 text-muted">{dict.rfq.format[r.format]}</span>
                    {r.oneOff && <span className="bg-tile px-1.5 py-0.5 text-navy">{l.oneOff}</span>}
                    {archived && <span className="bg-slate-200 px-1.5 py-0.5 text-slate-600">{l.archived}</span>}
                    {r.category && <span className="text-muted">{t(r.category.name, lang)}</span>}
                  </div>
                </td>
                <td className="px-3 py-3 text-end">{positions}</td>
                <td className="px-3 py-3">
                  <Link href={`/${lang}/companies/${urlKey(r.buyer)}`} className="hover:underline">{r.buyer.name}</Link> <ExampleBadge of={r.buyer} dict={dict} />
                  <div className="text-xs text-muted">{flag(r.destCountry)} {r.destination}, {countryName(r.destCountry, lang)}</div>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-end">{r.targetPrice != null ? <>{formatMoney(r.targetPrice, r.currency, lang)}<span className="text-xs text-muted"> / {r.unit}</span></> : "—"}</td>
                <td className="whitespace-nowrap px-3 py-3 text-end font-semibold">
                  {r.format === "OPEN_AUCTION" ? (current != null ? <>{formatMoney(current, r.currency, lang)}<span className="text-xs font-normal text-muted"> / {r.unit}</span></> : "—") : <span className="text-xs font-normal text-muted">{l.sealed}: {r._count.bids}</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-end">{date.format(r.createdAt)}</td>
                <td className={`whitespace-nowrap px-3 py-3 text-end ${!archived && left <= 2 ? "font-semibold text-ymyred" : ""}`}>{archived ? "—" : l.daysN.replace("{n}", String(left))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
