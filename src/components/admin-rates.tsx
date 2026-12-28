import { createTestTrips, removeTestTrips, saveRateCard, setScenario } from "@/app/actions/rates";
import { getRateCard } from "@/lib/rate-card";
import { RATE_MODES, SCENARIO_IDS, type ContainerRate, type Handling, type ModeRate } from "@/lib/rates";
import { countTestTrips } from "@/lib/test-trips";
import type { Dictionary, Locale } from "@/lib/i18n";

const card = "rounded-lg border border-slate-200 bg-white p-4";
const num = "w-24 rounded border border-slate-300 px-2 py-1 text-end text-sm";
const MODE_KEYS: (keyof ModeRate)[] = ["perTonKm", "perM3Km", "fixedPerTon", "minTons", "kmPerDay", "extraDays", "bulkTons", "bulkFactor", "maxTons", "tonsPerDay"];
const HANDLING_KEYS: (keyof Handling)[] = ["portPerTon", "portPerTeu", "railPerTon", "railPerTeu", "airPerTon", "portBulkPerTon"];
const CONTAINER_KEYS: (keyof ContainerRate)[] = ["teuTons", "teuM3", "seaPerTeuKm", "seaFixedPerTeu", "railPerTeuKm", "railFixedPerTeu", "roadPerTeuKm", "roadFixedPerTeu"];

/** Admin → Test rates: the rate card, market scenario and test carriers' trips. */
export async function AdminRates({ lang, dict, done }: { lang: Locale; dict: Dictionary; done?: string }) {
  const r = dict.admin.rates;
  const modes = dict.site.landed.modes;
  const [{ base, scenario, updatedAt }, trips] = await Promise.all([getRateCard(), countTestTrips()]);
  const hidden = <input type="hidden" name="lang" value={lang} />;
  const doneText = done == null ? null : done.startsWith("trips") && done !== "tripsDeleted" ? r.tripsCreated.replace("{n}", done.slice(5)) : (r.done as Record<string, string>)[done] ?? null;
  return (
    <div className="space-y-6" data-testid="admin-rates">
      <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm">{r.intro}</p>
      {doneText && <p className="rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-testid="rates-done">{doneText}</p>}

      <section className={card}>
        <h2 className="mb-2 font-semibold">{r.scenario}</h2>
        <div className="flex flex-wrap gap-2">
          {SCENARIO_IDS.map((s) => (
            <form key={s} action={setScenario}>
              {hidden}
              <input type="hidden" name="scenario" value={s} />
              <button className={`rounded-full border px-3 py-1 text-sm ${s === scenario ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white hover:bg-slate-50"}`} data-testid={`scenario-${s}`}>
                {(r.scenarios as Record<string, string>)[s] ?? s}
              </button>
            </form>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">{r.scenarioHint}</p>
      </section>

      <form action={saveRateCard} className={`${card} space-y-4`}>
        {hidden}
        <input type="hidden" name="scenario" value={scenario} />
        <h2 className="font-semibold">{r.card}</h2>
        <div className="overflow-x-auto">
          <table className="text-sm">
            <thead>
              <tr className="text-start text-xs text-muted">
                <th className="pe-3 text-start">{r.mode}</th>
                {MODE_KEYS.map((k) => <th key={k} className="px-1 text-start font-normal">{(r.fields as Record<string, string>)[k]}</th>)}
              </tr>
            </thead>
            <tbody>
              {RATE_MODES.map((m) => (
                <tr key={m}>
                  <td className="pe-3 font-medium">{modes[m]}</td>
                  {MODE_KEYS.map((k) => (
                    <td key={k} className="px-1 py-0.5"><input name={`${m}.${k}`} defaultValue={String(base[m][k])} inputMode="decimal" className={num} aria-label={`${modes[m]} ${k}`} data-testid={`rate-${m}-${k}`} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <fieldset>
            <legend className="mb-1 font-medium">{r.handling}</legend>
            {HANDLING_KEYS.map((k) => (
              <label key={k} className="flex items-center justify-between gap-2 py-0.5 text-sm">
                {(r.fields as Record<string, string>)[k]}
                <input name={`HANDLING.${k}`} defaultValue={String(base.HANDLING[k])} inputMode="decimal" className={num} data-testid={`rate-HANDLING-${k}`} />
              </label>
            ))}
          </fieldset>
          <fieldset>
            <legend className="mb-1 font-medium">{r.container}</legend>
            {CONTAINER_KEYS.map((k) => (
              <label key={k} className="flex items-center justify-between gap-2 py-0.5 text-sm">
                {(r.fields as Record<string, string>)[k]}
                <input name={`CONTAINER.${k}`} defaultValue={String(base.CONTAINER[k])} inputMode="decimal" className={num} data-testid={`rate-CONTAINER-${k}`} />
              </label>
            ))}
          </fieldset>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="rounded bg-blue-700 px-4 py-2 text-sm font-semibold text-white" data-testid="rates-save">{r.save}</button>
          <button name="reset" value="1" className="rounded border border-slate-300 px-4 py-2 text-sm">{r.reset}</button>
          {updatedAt && <span className="text-xs text-muted">{r.updated} {updatedAt.toLocaleString(lang)}</span>}
        </div>
      </form>

      <section className={card}>
        <h2 className="mb-1 font-semibold">{r.trips}</h2>
        <p className="mb-3 text-sm text-muted">{r.tripsHint}</p>
        <p className="mb-3 text-sm">{r.tripsNow} <b data-testid="trips-count">{trips}</b></p>
        <div className="flex flex-wrap gap-3">
          <form action={createTestTrips} className="flex items-center gap-2">
            {hidden}
            <select name="count" defaultValue="100" className="rounded border border-slate-300 px-2 py-1.5 text-sm">
              {[50, 100, 200, 500].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <button className="rounded bg-emerald-700 px-4 py-2 text-sm font-semibold text-white" data-testid="trips-generate">{r.generate}</button>
          </form>
          <form action={removeTestTrips}>
            {hidden}
            <button className="rounded border border-red-300 px-4 py-2 text-sm text-red-700" data-testid="trips-delete">{r.deleteTrips}</button>
          </form>
        </div>
        <p className="mt-3 text-xs text-muted">API: <code>/api/v1/test-rates</code> · <code>/api/v1/test-rates/quote?from=moscow&amp;to=kazan&amp;weight_t=20&amp;volume_m3=60</code></p>
      </section>
    </div>
  );
}
