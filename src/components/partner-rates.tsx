import { addPartnerRates, adminAddPartnerRates, deletePartnerRate, reviewPartnerRate } from "@/app/actions/partner-rates";
import { CityOptions } from "@/components/site/landed";
import { site } from "@/config/site";
import { countryCodes } from "@/lib/countries";
import { db } from "@/lib/db";
import { cityById, cityName } from "@/lib/geo";
import type { Dictionary, Locale } from "@/lib/i18n";
import { countryName, formatMoney } from "@/lib/money";
import { PARTNER_CSV, PARTNER_KINDS, PARTNER_UNITS } from "@/lib/partner-rates";

const field = "mt-1 w-full border border-blue-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand";
const lbl = "block text-sm text-slate-700";
const btn = "bg-brand px-5 py-2 text-sm text-white hover:bg-[#003eff]";

/** Form of one price and a CSV upload: the company's account and, with `admin`, the operator's page. */
export function PartnerRateForms({ lang, dict, currencies, country, admin = false }: { lang: Locale; dict: Dictionary; currencies: string[]; country?: string; admin?: boolean }) {
  const x = dict.partnerRates;
  const action = admin ? adminAddPartnerRates : addPartnerRates;
  const partner = admin && <label className={lbl}>{x.partnerName}<input name="partnerName" required maxLength={120} className={field} /></label>;
  const countries = countryCodes.map((c) => ({ c, n: countryName(c, lang) })).sort((a, b) => a.n.localeCompare(b.n, lang));
  return (
    <>
      <form action={action} className="space-y-3 border border-line bg-white p-4" data-testid="partner-rate-form">
        <input type="hidden" name="lang" value={lang} />
        <div className="grid gap-3 sm:grid-cols-3">
          {partner}
          <label className={lbl}>{x.kind}<select name="kind" className={field}>{Object.keys(PARTNER_KINDS).map((k) => <option key={k} value={k}>{x.kinds[k as keyof typeof x.kinds]}</option>)}</select></label>
          <label className={lbl}>{x.country}<select name="country" defaultValue={country} className={field}>{countries.map((c) => <option key={c.c} value={c.c}>{c.n}</option>)}</select></label>
          <label className={lbl}>{x.city}<select name="city" className={field}><option value=""></option><CityOptions lang={lang} /></select></label>
          <label className={lbl}>{x.unit}<select name="unit" className={field}>{PARTNER_UNITS.map((u) => <option key={u} value={u}>{x.units[u]}</option>)}</select></label>
          <label className={lbl}>{x.price}<input name="price" type="number" step="any" min="0" required className={field} /></label>
          <label className={lbl}>{x.currency}<select name="currency" defaultValue={site.defaultCurrency} className={field}>{currencies.map((c) => <option key={c}>{c}</option>)}</select></label>
          <label className={lbl}>{x.min}<input name="minPrice" type="number" step="any" min="0" className={field} /></label>
          <label className={lbl}>{x.hs}<input name="hsPrefix" inputMode="numeric" maxLength={10} className={field} /></label>
          <label className={lbl}>{x.validUntil}<input name="validUntil" type="date" className={field} /></label>
        </div>
        <label className={lbl}>{x.note}<input name="note" maxLength={300} className={field} /></label>
        <button className={btn} data-testid="partner-rate-add">{x.add}</button>
      </form>
      <details className="border border-line bg-white p-4 text-sm">
        <summary className="cursor-pointer font-medium">{x.csvTitle}</summary>
        <p className="mt-2 text-xs text-muted">{x.csvHint}</p>
        <pre className="my-2 overflow-x-auto bg-slate-50 p-2 text-xs">{`${PARTNER_CSV.join(";")}\nBROKER;RU;;;SHIPMENT;18000;RUB;;2027-03-31;\nPORT_HANDLING;RU;spb;;TEU;24000;RUB;;;\nCERT;RU;;84;SHIPMENT;52000;RUB;;;`}</pre>
        <p className="mb-2 text-xs text-muted">{Object.entries(PARTNER_KINDS).map(([k, u]) => `${k} (${x.kinds[k as keyof typeof x.kinds]}): ${u.join(", ")}`).join(" · ")}</p>
        <form action={action} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="lang" value={lang} />
          {partner}
          <input type="file" name="file" accept=".csv,text/csv,text/plain" required data-testid="partner-rate-file" />
          <button className={btn}>{x.csvLoad}</button>
        </form>
      </details>
    </>
  );
}

type Row = { id: string; kind: string; country: string; cityId: string | null; hsPrefix: string | null; unit: string; price: unknown; minPrice: unknown; currency: string; validUntil: Date | null; note: string | null; status: string; partnerName: string | null; company?: { name: string } | null };

export function PartnerRateTable({ rows, lang, dict, admin = false }: { rows: Row[]; lang: Locale; dict: Dictionary; admin?: boolean }) {
  const x = dict.partnerRates;
  if (!rows.length) return <p className="text-sm text-muted">{x.none}</p>;
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeZone: "UTC" });
  const td = "border-t border-line px-2 py-1.5";
  return (
    <div className="overflow-x-auto border border-line bg-white">
      <table className="w-full text-sm" data-testid="partner-rates">
        <thead className="text-xs text-muted">
          <tr>{[...(admin ? [x.partner] : []), x.kind, x.country, x.price, x.validUntil, x.status, ""].map((h, i) => <th key={i} className="px-2 py-1.5 text-start font-normal">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const city = r.cityId ? cityById(r.cityId) : null;
            return (
              <tr key={r.id} className="align-top" data-testid="partner-rate-row">
                {admin && <td className={td}>{r.company?.name ?? r.partnerName}</td>}
                <td className={td}>{x.kinds[r.kind as keyof typeof x.kinds] ?? r.kind}{r.hsPrefix ? ` · ${r.hsPrefix}…` : ""}{r.note && <div className="text-xs text-muted">{r.note}</div>}</td>
                <td className={td}>{countryName(r.country, lang)}{city ? `, ${cityName(city, lang)}` : ""}</td>
                <td className={td}>{r.unit === "PCT" ? `${Number(r.price)}` : formatMoney(Number(r.price), r.currency, lang)} {x.units[r.unit as keyof typeof x.units]}{r.minPrice != null ? ` · ${x.min.toLowerCase()} ${formatMoney(Number(r.minPrice), r.currency, lang)}` : ""}</td>
                <td className={td}>{r.validUntil ? day.format(r.validUntil) : "—"}</td>
                <td className={td}>{x.statuses[r.status as keyof typeof x.statuses] ?? r.status}</td>
                <td className={td}>
                  <form action={admin ? reviewPartnerRate : deletePartnerRate} className="flex gap-2 text-xs">
                    <input type="hidden" name="lang" value={lang} />
                    <input type="hidden" name="id" value={r.id} />
                    {admin && r.status !== "APPROVED" && <button name="op" value="approve" className="text-emerald-700 underline" data-testid="partner-approve">{x.approve}</button>}
                    {admin && r.status !== "REJECTED" && <button name="op" value="reject" className="text-amber-700 underline">{x.reject}</button>}
                    <button name="op" value="delete" className="text-red-700 underline">{x.remove}</button>
                  </form>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export async function partnerCurrencies() {
  return [...new Set(["USD", ...(await db.currencyRate.findMany({ select: { quote: true }, orderBy: { quote: "asc" } })).map((r) => r.quote)])];
}

/** Admin → Partner prices: what waits for approval first, then everything in use. */
export async function AdminPartners({ lang, dict, done }: { lang: Locale; dict: Dictionary; done?: string }) {
  const x = dict.partnerRates;
  const [rows, currencies] = await Promise.all([
    db.partnerRate.findMany({ include: { company: { select: { name: true } } }, orderBy: [{ status: "desc" }, { createdAt: "desc" }], take: 500 }),
    partnerCurrencies(),
  ]);
  return (
    <div className="space-y-4" data-testid="admin-partners">
      <h2 className="font-semibold">{x.adminTitle}</h2>
      <p className="text-sm text-slate-600">{x.adminHint}</p>
      {done?.startsWith("ok:") && <p className="bg-emerald-50 px-3 py-2 text-sm text-emerald-800" role="status">{x.saved.replace("{n}", done.slice(3))}</p>}
      {done?.startsWith("error:") && <p className="bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{x.error.replace("{list}", done.slice(6))}</p>}
      <PartnerRateTable rows={rows} lang={lang} dict={dict} admin />
      <PartnerRateForms lang={lang} dict={dict} currencies={currencies} admin />
    </div>
  );
}
