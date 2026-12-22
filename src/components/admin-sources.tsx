import { checkOpenSources } from "@/app/actions/rates";
import { db } from "@/lib/db";
import { UNIONS } from "@/lib/duties";
import type { Dictionary, Locale } from "@/lib/i18n";
import { OFFICIAL } from "@/lib/tariff-live";
import { allTerritories } from "@/lib/wits";

const card = "rounded-lg border border-slate-200 bg-white p-4";
const SHOWN = 100;

/** Admin → Statistics: which countries' duties come from the official tariff, and the registry of open sources. */
export async function AdminSources({ lang, dict, result, country }: { lang: Locale; dict: Dictionary; result?: string; country?: string }) {
  const s = dict.admin.sources;
  const [feeds, wits, api, counts, recent, countries, list] = await Promise.all([
    db.tariffFeed.findMany(),
    db.tariffImport.findMany({ where: { status: "OK" }, select: { territory: true, year: true } }),
    db.tariffMeasure.groupBy({ by: ["territory"], where: { territory: { in: ["EU", "GB"] }, status: "OK" }, _count: true, _max: { fetchedAt: true } }),
    db.openSource.groupBy({ by: ["status"], _count: true }),
    db.openSource.findMany({ where: { changedAt: { gt: new Date(new Date().getTime() - 30 * 864e5) }, level: { not: "WORLD" } }, orderBy: { changedAt: "desc" }, take: 15 }),
    db.openSource.groupBy({ by: ["country"], _count: true }),
    db.openSource.findMany({ where: country ? { country } : { kind: "LOADER" }, orderBy: [{ kind: "asc" }, { level: "asc" }, { name: "asc" }], take: SHOWN }),
  ]);
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "medium" });
  const names = new Intl.DisplayNames([lang], { type: "region", fallback: "code" });
  const name = (c: string) => (c === "*" ? s.common : (s.unions as Record<string, string>)[c] ?? (/^[A-Z]{2}$/.test(c) ? names.of(c) ?? c : c));
  const n = (st: string) => String(counts.find((c) => c.status === st)?._count ?? 0);
  const total = counts.reduce((a, c) => a + c._count, 0);

  const official = new Set([...feeds.filter((f) => f.loadedAt).map((f) => f.territory), ...api.map((a) => a.territory)]);
  const live = [...official].flatMap((t) => (t === "EAEU" || t === "EU" ? UNIONS[t] : [t]));
  const year = new Map(wits.map((w) => [w.territory, w.year]));
  const rest = allTerritories().filter((t) => t !== "EU" && !live.includes(t));
  const yearly = rest.filter((t) => year.has(t)), none = rest.filter((t) => !year.has(t));
  const groups = [
    { label: s.live, cls: "bg-emerald-50 text-emerald-900", items: live.map(name) },
    { label: s.yearly, cls: "bg-amber-50 text-amber-900", items: yearly.map((t) => `${name(t)} (${year.get(t) ?? "?"})`) },
    { label: s.estimate, cls: "bg-slate-100 text-slate-700", items: none.map(name) },
  ];
  return (
    <section className={card} id="open-sources" data-testid="admin-sources">
      <h2 className="mb-2 font-semibold">{s.title}</h2>
      {result && <p className="mb-2 break-words rounded bg-emerald-50 px-3 py-2 text-sm text-emerald-800" data-testid="sources-done">{s.done.replace("{list}", result)}</p>}
      <p className="text-sm text-slate-700">{s.intro}</p>

      <h3 className="mt-4 text-sm font-medium">{s.coverage}</h3>
      <div className="mt-2 grid gap-2 md:grid-cols-3">
        {groups.map((g) => (
          <div key={g.label} className={`rounded p-3 text-sm ${g.cls}`}>
            <div className="font-medium">{g.label}: {g.items.length}</div>
            <p className="mt-1 text-xs">{g.items.sort((a, b) => a.localeCompare(b, lang)).join(", ")}</p>
          </div>
        ))}
      </div>

      <h3 className="mt-4 text-sm font-medium">{s.feeds}</h3>
      <div className="overflow-x-auto">
        <table className="mt-1 w-full text-start text-sm">
          <thead className="text-xs text-muted"><tr>{[s.territory, s.lines, s.unread, s.loaded, s.checked, s.edition].map((h) => <th key={h} className="py-1 pe-4 text-start font-normal">{h}</th>)}</tr></thead>
          <tbody>
            {OFFICIAL.map((t) => {
              const f = feeds.find((x) => x.territory === t), a = api.find((x) => x.territory === t);
              const checked = f?.checkedAt ?? a?._max.fetchedAt;
              return (
                <tr key={t} className="border-t border-slate-100 align-top" data-testid={`feed-${t}`}>
                  <td className="py-1 pe-4 font-medium">{name(t)}</td>
                  <td className="py-1 pe-4 tabular-nums">{f?.lines || a?._count || "—"}</td>
                  <td className="py-1 pe-4 tabular-nums">{f ? f.unread : "—"}</td>
                  <td className="py-1 pe-4 whitespace-nowrap">{f?.loadedAt ? day.format(f.loadedAt) : a?._max.fetchedAt ? day.format(a._max.fetchedAt) : s.never}</td>
                  <td className="py-1 pe-4 whitespace-nowrap">{checked ? day.format(checked) : "—"}</td>
                  <td className="py-1 text-xs text-muted">{f?.status === "ERROR" ? <span className="text-red-700">{s.error}: {f.error}</span> : f?.version ?? "Trade Tariff API"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">{s.schedule}</p>
      <form action={checkOpenSources} className="mt-2">
        <input type="hidden" name="lang" value={lang} />
        <button className="rounded bg-blue-700 px-4 py-2 text-sm text-white" data-testid="sources-check">{s.check}</button>
      </form>

      <h3 className="mt-5 text-sm font-medium">{s.registry}</h3>
      <p className="text-sm">{s.total.replace("{n}", String(total)).replace("{ok}", n("OK")).replace("{closed}", n("CLOSED")).replace("{gone}", n("GONE")).replace("{error}", n("ERROR"))}</p>
      {recent.length > 0 && (
        <details className="mt-1 text-sm"><summary className="cursor-pointer">{s.recent}: {recent.length}</summary>
          <ul className="mt-1 space-y-0.5 text-xs">{recent.map((r) => <li key={r.url}>{day.format(r.changedAt!)} · {name(r.country)} · <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{r.name}</a></li>)}</ul>
        </details>
      )}
      <form className="mt-2 flex flex-wrap items-center gap-2 text-sm" action={`/${lang}/admin#open-sources`}>
        <input type="hidden" name="tab" value="stats" />
        <select key={country ?? ""} name="country" defaultValue={country ?? ""} aria-label={s.all} className="rounded border border-slate-300 px-2 py-1.5" data-testid="sources-country">
          <option value="">{s.kinds.LOADER}</option>
          {countries.map((c) => ({ c: c.country, n: c._count, label: name(c.country) })).sort((a, b) => (a.c === "*" ? -1 : b.c === "*" ? 1 : a.label.localeCompare(b.label, lang))).map((c) => <option key={c.c} value={c.c}>{c.label} ({c.n})</option>)}
        </select>
        <button className="rounded border border-blue-700 px-3 py-1.5 text-blue-700">{s.show}</button>
      </form>
      <ul className="mt-2 divide-y divide-slate-100 text-sm" data-testid="sources-list">
        {list.length === 0 && <li>{s.none}</li>}
        {list.map((r) => (
          <li key={r.url} className="py-1.5">
            {!country && <span className="font-medium">{name(r.country)}: </span>}
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="text-blue-700 underline">{r.name}</a>
            <span className="text-xs text-muted"> · {r.topics.map((x) => (s.topics as Record<string, string>)[x] ?? x).join(", ")} · {(s.kinds as Record<string, string>)[r.kind]} · {(s.status as Record<string, string>)[r.status]}{r.checkedAt ? `, ${day.format(r.checkedAt)}` : ""}</span>
            {r.note && <div className="text-xs text-slate-600">{r.note}</div>}
          </li>
        ))}
      </ul>
      {list.length === SHOWN && <p className="mt-1 text-xs text-muted">{s.more.replace("{n}", String(SHOWN))}</p>}
    </section>
  );
}
