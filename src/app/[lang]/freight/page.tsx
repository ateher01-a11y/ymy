import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/money";
import { cityById, cityName } from "@/lib/geo";
import { getDestination } from "@/lib/delivery";
import { getSources, searchFreight, type CargoKind, type FreightMode, type Itinerary } from "@/lib/freight";
import { CityOptions } from "@/components/site/landed";
import { publicRateCard } from "@/lib/rate-card";
import { RATE_MODES } from "@/lib/rates";
import { PageTitle } from "@/components/site/blocks";
import { sectionMeta } from "@/lib/seo";
import { PageLd } from "@/components/site/page-ld";

export const generateMetadata = sectionMeta("/freight", (d) => d.seo.freight);

const ICON: Record<FreightMode, string> = { ROAD: "🚚", RAIL: "🚆", SEA: "🚢", AIR: "✈️" };
const MODES: FreightMode[] = ["SEA", "RAIL", "ROAD", "AIR"];
const KINDS: CargoKind[] = ["general", "container", "bulk", "liquid"];
const field = "mt-1 w-full border border-blue-300 bg-[#EDEFF4] px-3 py-2 text-sm outline-none focus:border-brand";

export default async function FreightPage({ params, searchParams }: PageProps<"/[lang]/freight">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "freight");
  return (
    <div>
      <PageLd lang={lang} dict={dict} path="/freight" name={dict.freight.title} description={dict.freight.subtitle} />
      <PageTitle>{copy.h1 ?? dict.freight.title}</PageTitle>
      <p className="-mt-4 mb-6 max-w-3xl text-muted">{copy.intro ?? dict.freight.subtitle}</p>
      <div className="mb-6 flex flex-wrap gap-2 text-sm" data-testid="freight-links">
        <Link href={`/${lang}/freight/tenders`} className="bg-brand px-4 py-2 text-white">{dict.bx.ft.menu}</Link>
        <Link href={`/${lang}/schedules`} className="border border-brand px-4 py-2 text-brand">{dict.bx.sched.menu}</Link>
        <Link href={`/${lang}/freight/index`} className="border border-brand px-4 py-2 text-brand">{dict.bx.index.menu}</Link>
        <Link href={`/${lang}/track`} className="border border-brand px-4 py-2 text-brand">{dict.bx.track.menu}</Link>
        <Link href={`/${lang}/tools`} className="border border-brand px-4 py-2 text-brand">{dict.bx.tools.title}</Link>
      </div>
      <div className="grid gap-8 lg:grid-cols-[1fr_280px]">
        {/* The empty search form is prerendered; the visitor's search (query, saved delivery city) streams in over it. */}
        <Suspense fallback={<Search lang={lang} dict={dict} sp={{}} saved={null} />}>
          <Visitor lang={lang} dict={dict} searchParams={searchParams} />
        </Suspense>
        <Sources dict={dict} />
        <RefRates lang={lang} dict={dict} />
      </div>
    </div>
  );
}

async function Visitor({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/freight">["searchParams"] }) {
  const [sp, saved] = await Promise.all([searchParams, getDestination()]);
  return <Search lang={lang} dict={dict} sp={sp} saved={saved} />;
}

type SP = Awaited<PageProps<"/[lang]/freight">["searchParams"]>;

/** The search form and its results; `saved`: the visitor's delivery city, the default destination. */
async function Search({ lang, dict, sp, saved }: { lang: Locale; dict: Dictionary; sp: SP; saved: Awaited<ReturnType<typeof getDestination>> }) {
  const f = dict.freight;
  const str = (v: unknown) => (typeof v === "string" && v ? v : undefined);
  const pos = (v: unknown) => (typeof v === "string" && Number(v) > 0 ? Number(v) : undefined);
  const from = cityById(str(sp.from));
  const to = cityById(str(sp.to)) ?? (str(sp.to) ? null : saved);
  const tonnes = pos(sp.w) ?? 20;
  const m3 = pos(sp.v);
  const kind = (KINDS as string[]).includes(String(sp.kind)) ? (sp.kind as CargoKind) : "general";
  const sort = (["optimal", "cheap", "fast"] as const).find((s) => s === sp.sort) ?? "optimal";
  const modes = str(sp.modes)?.split(",").filter((m): m is FreightMode => (MODES as string[]).includes(m)) ?? MODES;
  const results = from && to ? await searchFreight({ from, to, tonnes, m3, kind }, sort) : null;
  const shown = results?.filter((r) => r.legs.some((l) => l.mode !== "ROAD") ? r.legs.some((l) => l.mode !== "ROAD" && modes.includes(l.mode)) : modes.includes("ROAD"));
  const qs = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
    for (const [k, v] of Object.entries(patch)) (v ? q.set(k, v) : q.delete(k));
    return `/${lang}/freight?${q}`;
  };

  return (
    <div className="min-w-0 space-y-6">
      <form action={`/${lang}/freight`} className="grid gap-4 border border-line bg-tile-light/50 p-5 md:grid-cols-6" data-testid="freight-form">
        <label className="text-sm font-medium md:col-span-3">{f.from}
          <select name="from" required defaultValue={from?.id ?? ""} className={field}><option value="" disabled>—</option><CityOptions lang={lang} selected={from} /></select>
        </label>
        <label className="text-sm font-medium md:col-span-3">{f.to}
          <select name="to" required defaultValue={to?.id ?? ""} className={field}><option value="" disabled>—</option><CityOptions lang={lang} selected={to} /></select>
        </label>
        <label className="text-sm font-medium md:col-span-2">{f.weight}<input name="w" type="number" min="0.01" step="any" defaultValue={tonnes} className={field} /></label>
        <label className="text-sm font-medium md:col-span-2">{f.volume}<input name="v" type="number" min="0" step="any" defaultValue={m3} placeholder="—" className={field} /></label>
        <label className="text-sm font-medium md:col-span-2">{f.kind}
          <select name="kind" defaultValue={kind} className={field}>{KINDS.map((k) => <option key={k} value={k}>{f.kinds[k]}</option>)}</select>
        </label>
        <div className="flex justify-end md:col-span-6"><button className="bg-brand px-10 py-3 text-lg text-white hover:bg-[#003eff]">{f.search}</button></div>
      </form>

      {!results && <p className="text-muted">{f.hint}</p>}
      {results && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-sm" data-testid="mode-filter">
              {MODES.map((m) => {
                const on = modes.includes(m);
                const next = on ? modes.filter((x) => x !== m) : [...modes, m];
                return <Link key={m} href={qs({ modes: next.length === MODES.length ? undefined : next.join(",") || "NONE" })} className={`border px-3 py-1.5 ${on ? "border-brand bg-brand text-white" : "border-line bg-white text-slate-500"}`}>{ICON[m]} {f.modes[m]}</Link>;
              })}
            </div>
            <div className="flex gap-1 text-sm" data-testid="sort-tabs">
              {(["optimal", "cheap", "fast"] as const).map((s) => (
                <Link key={s} href={qs({ sort: s === "optimal" ? undefined : s })} className={`border-b-2 px-3 py-1.5 ${sort === s ? "border-brand font-semibold text-brand" : "border-transparent text-muted hover:text-brand"}`}>{f.sorts[s]}</Link>
              ))}
            </div>
          </div>
          <p className="text-sm text-muted">{f.found.replace("{n}", String(shown!.length)).replace("{from}", cityName(from!, lang)).replace("{to}", cityName(to!, lang))}</p>
          <div className="space-y-3" data-testid="freight-results">
            {shown!.map((r) => <Option key={r.id} r={r} lang={lang} dict={dict} />)}
            {shown!.length === 0 && <p className="border border-dashed border-line p-6 text-center text-muted">{f.none}</p>}
          </div>
          <p className="text-xs text-muted">{f.note}</p>
        </>
      )}
    </div>
  );
}

/** Where the options come from and whether each source is connected. */
function Sources({ dict }: { dict: Dictionary }) {
  const f = dict.freight;
  return (
    <aside className="space-y-3 text-sm" data-testid="freight-sources">
      <h2 className="text-lg font-semibold text-black">{f.sources}</h2>
      <p className="text-xs text-muted">{f.sourcesHint}</p>
      <ul className="space-y-1.5">
        {getSources().map((s) => (
          <li key={s.id} className="flex items-start justify-between gap-2 border-b border-dotted border-line pb-1.5">
            <span>{s.modes.map((m) => ICON[m]).join("")} {s.id === "platform" ? f.platformSource : (f.sourceNames as Record<string, string>)[s.id] ?? s.name}</span>
            <span className={`shrink-0 px-1.5 text-[11px] ${s.status === "connected" ? "bg-emerald-100 text-emerald-800" : s.status === "demo" || s.status === "test" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-500"}`}>{f.status[s.status]}</span>
          </li>
        ))}
      </ul>
    </aside>
  );
}

/** Reference table: roubles per t·km and m³·km per mode, with examples for 1 t and 1 m³ over 1000 km. */
async function RefRates({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const r = dict.freight.ref;
  const { card, scenario } = await publicRateCard();
  const n = (v: number, d = 2) => new Intl.NumberFormat(lang, { maximumFractionDigits: d }).format(v);
  const handling = (m: FreightMode) => (m === "SEA" ? card.HANDLING.portPerTon : m === "RAIL" ? card.HANDLING.railPerTon : m === "AIR" ? card.HANDLING.airPerTon : 0) * 2;
  return (
    <section className="col-span-full mt-4 border border-line p-4" data-testid="ref-rates">
      <h2 className="text-lg font-semibold text-black">{r.title}</h2>
      <p className="mb-3 text-xs text-muted">{r.hint.replace("{name}", (dict.admin.rates.scenarios as Record<string, string>)[scenario] ?? scenario)}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-muted">
            <tr>{[r.mode, r.perTonKm, r.perM3Km, r.fixed, r.handling, r.speed, r.ex1t, r.ex1m3].map((h) => <th key={h} className="px-2 py-1 text-start font-normal">{h}</th>)}</tr>
          </thead>
          <tbody>
            {RATE_MODES.map((m) => {
              const c = card[m];
              const ex = (byT: number) => c.fixedPerTon * byT + 1000 * Math.max(byT * c.perTonKm, 0) + handling(m) * byT;
              return (
                <tr key={m} className="border-t border-line" data-testid={`ref-${m}`}>
                  <td className="px-2 py-1.5">{ICON[m]} {dict.freight.modes[m]}</td>
                  <td className="px-2 py-1.5 font-semibold">{n(c.perTonKm)}</td>
                  <td className="px-2 py-1.5">{n(c.perM3Km)}</td>
                  <td className="px-2 py-1.5">{n(c.fixedPerTon, 0)}</td>
                  <td className="px-2 py-1.5">{handling(m) ? n(handling(m), 0) : "—"}</td>
                  <td className="px-2 py-1.5">{n(c.kmPerDay, 0)}</td>
                  <td className="px-2 py-1.5">{formatMoney(Math.round(ex(1)), "RUB", lang)}</td>
                  <td className="px-2 py-1.5">{formatMoney(Math.round(1000 * c.perM3Km), "RUB", lang)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">{r.teu.replace("{sea}", n(card.CONTAINER.seaPerTeuKm)).replace("{rail}", n(card.CONTAINER.railPerTeuKm)).replace("{road}", n(card.CONTAINER.roadPerTeuKm)).replace("{port}", n(card.HANDLING.portPerTeu, 0))}</p>
    </section>
  );
}

function Option({ r, lang, dict }: { r: Itinerary; lang: Locale; dict: Dictionary }) {
  const f = dict.freight;
  return (
    <article className="grid gap-4 border border-line bg-white p-4 transition hover:shadow-[0_4px_18px_rgba(53,67,105,0.18)] md:grid-cols-[1fr_200px]" data-testid="freight-option">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
          {r.badges.map((b) => <span key={b} className={`px-2 py-0.5 font-bold text-white ${b === "cheapest" ? "bg-emerald-600" : b === "fastest" ? "bg-navy" : "bg-brand"}`} data-testid={`badge-${b}`}>{f.badges[b]}</span>)}
          <span className="font-semibold text-navy">{r.carrier}</span>
          <span className={r.source === "demo" ? "text-amber-700" : "text-emerald-700"}>· {r.source === "platform" ? f.platformSource : r.source === "ati" ? f.atiSource : f.demoSource}</span>
          {r.ati && <span className="text-muted" data-testid="ati-note">· {f.atiVat[r.ati.vat]}{r.ati.trucks > 1 ? ` · ${f.atiTrucks.replace("{n}", String(r.ati.trucks))}` : ""}{r.ati.approximated ? ` · ${f.atiApprox}` : ""}{r.ati.demo ? ` · ${f.atiDemo}` : ""}</span>}
        </div>
        <ol className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
          <li className="font-medium">{cityName(r.legs[0].from, lang)}</li>
          {r.legs.map((l, i) => (
            <li key={i} className="flex items-center gap-1">
              <span className="whitespace-nowrap px-1 text-xs text-muted">— {ICON[l.mode]} {formatNumber(l.km, lang)} {f.km} · {l.days} {f.d} →</span>
              <span className="font-medium">{cityName(l.to, lang)}{l.to.port ? " ⚓" : ""}</span>
            </li>
          ))}
        </ol>
        <div className="mt-2 text-xs text-muted">{f.departs}: {r.departs.toLocaleDateString(lang, { day: "numeric", month: "short" })}</div>
      </div>
      <div className="flex flex-col items-end justify-between gap-2 text-end">
        <div>
          <div className="text-[24px] font-bold text-black" data-testid="option-price">{formatMoney(r.usd, "USD", lang)}</div>
          <div className="text-sm text-muted">{f.days.replace("{n}", String(r.days))}</div>
        </div>
        {r.source === "ati" ? (
          <a href="https://ati.su/" target="_blank" rel="noreferrer" className="border border-brand px-3 py-1.5 text-xs text-brand hover:bg-brand hover:text-white">{f.atiFind}</a>
        ) : r.offerId ? (
          <Link href={`/${lang}/logistics/${r.offerId}`} className="bg-brand px-5 py-2 text-white hover:bg-[#003eff]">{f.book}</Link>
        ) : (
          <span className="border border-line px-3 py-1.5 text-xs text-muted" title={f.demoHint}>{f.demoRate}</span>
        )}
      </div>
    </article>
  );
}
