import { loadMeasures, uploadEaeuTariff, loadTariffs, refreshTradeStats, refreshWorldPrices } from "@/app/actions/rates";
import { AdminSources } from "@/components/admin-sources";
import { BENCHMARKS } from "@/lib/commodities";
import { allTerritories } from "@/lib/wits";
import { db } from "@/lib/db";
import type { Dictionary, Locale } from "@/lib/i18n";

const card = "rounded-lg border border-slate-200 bg-white p-4";

/** Admin → Statistics: where country export numbers come from, when they were loaded, and a refresh button. */
export async function AdminStats({ lang, dict, done, tariffs, world, measures, sources, country }: { sources?: string; country?: string; lang: Locale; dict: Dictionary; done?: string; tariffs?: string; measures?: string; world?: string }) {
  const s = dict.admin.tradeStats;
  const groups = await db.tradeStatGroup.groupBy({ by: ["source"], _count: true, _max: { fetchedAt: true } });
  const recent = await db.tradeStatGroup.findMany({ where: { source: "COMTRADE" }, orderBy: { fetchedAt: "desc" }, take: 12 });
  const hasKey = !!process.env.COMTRADE_API_KEY;
  const fmt = (d: Date | null | undefined) => (d ? new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(d) : "—");
  const m = done?.match(/^ok(\d+)-(\d+)$/);
  const doneText = !done ? null : m ? s.loaded.replace("{h}", m[1]).replace("{n}", m[2]) : done === "noKey" ? s.noKey : done === "empty" ? s.empty : s.failed.replace("{code}", done.replace("http", ""));
  return (
    <div className="space-y-6" data-testid="admin-stats">
      {doneText && <p className={`rounded px-3 py-2 text-sm ${m ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`} data-testid="stats-done">{doneText}</p>}
      <section className={card}>
        <h2 className="mb-2 font-semibold">{s.title}</h2>
        <p className="text-sm text-slate-700">{s.intro}</p>
        <table className="mt-3 text-sm">
          <tbody>
            {groups.map((g) => (
              <tr key={g.source} data-testid={`stats-source-${g.source}`}>
                <td className="pe-4 font-medium">{g.source === "COMTRADE" ? "UN Comtrade API" : s.snapshot}</td>
                <td className="pe-4">{s.groups.replace("{n}", String(g._count))}</td>
                <td className="text-muted">{s.updated.replace("{date}", fmt(g._max.fetchedAt))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className={card}>
        <h2 className="mb-2 font-semibold">UN Comtrade API</h2>
        <p className="text-sm">{hasKey ? s.keySet : s.keyMissing}</p>
        <p className="mt-1 text-xs text-muted">{s.schedule}</p>
        <form action={refreshTradeStats} className="mt-3">
          <input type="hidden" name="lang" value={lang} />
          <button className="rounded bg-blue-700 px-4 py-2 text-sm text-white disabled:opacity-50" disabled={!hasKey} data-testid="stats-refresh">{s.refresh}</button>
        </form>
        {recent.length > 0 && (
          <ul className="mt-3 space-y-0.5 text-xs text-slate-700">
            {recent.map((g) => <li key={g.key}>{g.key.replace("HS:", "HS ")} — {g.label} · {s.countries.replace("{n}", String(g.countries))}</li>)}
          </ul>
        )}
      </section>
      <WorldBlock lang={lang} dict={dict} result={world} />
      <AdminSources lang={lang} dict={dict} result={sources} country={country} />
      <TariffsBlock lang={lang} dict={dict} result={tariffs} />
      <MeasuresBlock dict={dict} lang={lang} result={measures} />
    </div>
  );
}

async function TariffsBlock({ lang, dict, result }: { lang: Locale; dict: Dictionary; result?: string }) {
  const s = dict.admin.tariffs;
  const all = allTerritories();
  const done = await db.tariffImport.findMany({ orderBy: { territory: "asc" } });
  const ok = done.filter((d) => d.status === "OK");
  const missing = all.filter((t) => !ok.some((d) => d.territory === t));
  return (
    <section className={card} data-testid="admin-tariffs">
      <h2 className="mb-2 font-semibold">{s.title}</h2>
      {result && <p className="mb-2 rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-testid="tariffs-done">{s.done.replace("{list}", result)}</p>}
      <p className="text-sm text-slate-700">{s.intro.replace("{n}", String(all.length))}</p>
      <p className="mt-2 text-sm">{s.loaded.replace("{n}", String(ok.length)).replace("{all}", String(all.length))}</p>
      <p className="mt-1 text-xs text-muted">{ok.map((d) => `${d.territory} ${d.year ?? ""} (${d.lines})`).join(", ")}</p>
      {missing.length > 0 && <p className="mt-1 text-xs text-muted">{s.pending.replace("{list}", missing.join(", "))}</p>}
      <form action={loadTariffs} className="mt-3">
        <input type="hidden" name="lang" value={lang} />
        <button className="rounded bg-blue-700 px-4 py-2 text-sm text-white" data-testid="tariffs-load">{s.load}</button>
      </form>
    </section>
  );
}

/** Official EU and UK tariffs by HS code, and the EAEU tariff uploaded as a file. */
async function MeasuresBlock({ lang, dict, result }: { lang: Locale; dict: Dictionary; result?: string }) {
  const s = dict.admin.measures;
  const rows = await db.tariffMeasure.groupBy({ by: ["territory", "status"], _count: true, _max: { fetchedAt: true }, orderBy: { territory: "asc" } });
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "medium" });
  return (
    <section className={card} data-testid="admin-measures">
      <h2 className="mb-2 font-semibold">{s.title}</h2>
      {result && <p className="mb-2 rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-testid="measures-done">{s.done.replace("{list}", result)}</p>}
      <p className="text-sm text-slate-700">{s.intro}</p>
      <ul className="mt-2 text-sm">
        {rows.length === 0 && <li>{s.none}</li>}
        {rows.map((r) => <li key={r.territory + r.status}>{r.territory}: {r._count} · {r.status} · {r._max.fetchedAt ? day.format(r._max.fetchedAt) : ""}</li>)}
      </ul>
      <form action={loadMeasures} className="mt-3">
        <input type="hidden" name="lang" value={lang} />
        <button className="rounded bg-blue-700 px-4 py-2 text-sm text-white" data-testid="measures-load">{s.load}</button>
      </form>
      <form action={uploadEaeuTariff} className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-sm">
        <input type="hidden" name="lang" value={lang} />
        <div className="font-medium">{s.eaeuTitle}</div>
        <p className="text-xs text-slate-600">{s.eaeuHint}</p>
        <pre className="overflow-x-auto bg-slate-50 p-2 text-xs">{"code;rate;kind;origins\n8703238981;15%\n7304110008;20%;antidumping;CN UA\n0207141001;25% min 0.2 EUR/kg"}</pre>
        <input type="file" name="file" accept=".csv,text/csv,text/plain" required className="block text-sm" data-testid="eaeu-file" />
        <button className="rounded border border-blue-700 px-4 py-2 text-sm text-blue-700" data-testid="eaeu-upload">{s.eaeuLoad}</button>
      </form>
    </section>
  );
}

async function WorldBlock({ lang, dict, result }: { lang: Locale; dict: Dictionary; result?: string }) {
  const s = dict.admin.world;
  const imp = await db.commodityImport.findUnique({ where: { id: "WB_PINK" } });
  const [kind, a, b] = (result ?? "").split(":");
  return (
    <section className={card} data-testid="admin-world">
      <h2 className="mb-2 font-semibold">{s.title}</h2>
      {kind === "ok" && <p className="mb-2 rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-testid="world-done">{s.done.replace("{n}", a).replace("{month}", b)}</p>}
      {kind === "err" && <p className="mb-2 rounded bg-red-50 px-3 py-2 text-sm text-red-800" data-testid="world-failed">{s.failed.replace("{error}", result!.slice(4))}</p>}
      <p className="text-sm text-slate-700">{s.intro.replace("{n}", String(BENCHMARKS.length))}</p>
      {imp && <p className="mt-2 text-sm" data-testid="world-status">{s.status.replace("{date}", new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" }).format(imp.fetchedAt)).replace("{status}", imp.status).replace("{month}", imp.lastMonth ?? "—").replace("{n}", String(imp.series))}</p>}
      {imp?.note && <p className="mt-1 text-xs text-muted">{imp.note}</p>}
      <form action={refreshWorldPrices} className="mt-3">
        <input type="hidden" name="lang" value={lang} />
        <button className="rounded bg-blue-700 px-4 py-2 text-sm text-white" data-testid="world-refresh">{s.refresh}</button>
      </form>
    </section>
  );
}
