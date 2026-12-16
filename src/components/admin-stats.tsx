import { refreshTradeStats } from "@/app/actions/rates";
import { db } from "@/lib/db";
import type { Dictionary, Locale } from "@/lib/i18n";

const card = "rounded-lg border border-slate-200 bg-white p-4";

/** Admin → Statistics: where country export numbers come from, when they were loaded, and a refresh button. */
export async function AdminStats({ lang, dict, done }: { lang: Locale; dict: Dictionary; done?: string }) {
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
    </div>
  );
}
