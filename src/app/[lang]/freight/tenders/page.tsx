import { connection } from "next/server";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { pageMeta } from "@/lib/seo";
import { ListLd, PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/freight/tenders">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "freightTenders");
  return pageMeta({ lang, path: "/freight/tenders", title: copy.title ?? dict.bx.ft.title, description: copy.description ?? dict.bx.ft.intro });
}

/** Transport competitions: shippers post a job, carriers compete with their price. */
export default async function TendersPage({ params, searchParams }: PageProps<"/[lang]/freight/tenders">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const f = dict.bx.ft;
  const copy = await pageCopy(lang, "freightTenders");
  return (
    <div className="space-y-6">
      <PageLd lang={lang} dict={dict} path="/freight/tenders" name={f.title} description={f.intro} type="CollectionPage" parents={[{ path: "/freight", name: dict.freight.title }]} />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] leading-tight text-black">{copy.h1 ?? f.title}</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted">{copy.intro ?? f.intro}</p>
        </div>
        <Link href={`/${lang}/freight/tenders/new`} className="bg-brand px-5 py-2.5 text-white" data-testid="ft-new">{f.create}</Link>
      </div>
      <ol className="grid gap-3 text-sm md:grid-cols-3">
        {f.steps.map((s, i) => <li key={s} className="border border-line p-3"><b className="text-brand">{i + 1}.</b> {s}</li>)}
      </ol>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
        <List lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/freight/tenders">["searchParams"] }) {
  const [sp, user] = await Promise.all([searchParams, getCurrentUser()]);
  const f = dict.bx.ft;
  const company = user?.memberships[0]?.company;
  const tab = sp.tab === "mine" ? "mine" : sp.tab === "bids" ? "bids" : "open";
  await connection();
  const where =
    tab === "mine" && company ? { companyId: company.id }
    : tab === "bids" && company ? { bids: { some: { carrierId: company.id } } }
    : { status: "OPEN", deadline: { gt: new Date() } };
  const rows = await db.freightTender.findMany({ where, include: { company: true, bids: { where: { status: { in: ["ACTIVE", "WON"] } } } }, orderBy: { createdAt: "desc" }, take: 100 });
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" });
  return (
    <div className="space-y-3">
      <nav className="flex flex-wrap gap-2 text-sm">
        {(["open", "mine", "bids"] as const).map((k) => (
          <Link key={k} href={`/${lang}/freight/tenders${k === "open" ? "" : `?tab=${k}`}`} className={`border px-3 py-1.5 ${tab === k ? "border-brand bg-brand text-white" : "border-line"}`}>{f.tabs[k]}</Link>
        ))}
      </nav>
      {tab === "open" && <ListLd lang={lang} name={f.title} items={rows.map((t) => ({ path: `/freight/tenders/${t.id}`, name: `${t.origin} → ${t.destination}` }))} />}
      {rows.length === 0 && <p className="text-sm text-muted" data-testid="ft-empty">{f.empty}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="ft-list">
          <thead className="bg-tile-light text-xs text-muted">
            <tr>{[f.route, f.cargo, f.mode, f.offers, f.best, f.deadline, f.statusCol].map((h) => <th key={h} className="px-3 py-2 text-start font-normal">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((t) => {
              const best = t.bids.length ? t.bids.reduce((m, b) => (Number(b.price) < Number(m.price) && b.currency === t.currency ? b : m), t.bids[0]) : null;
              return (
                <tr key={t.id} className="border-t border-line align-top">
                  <td className="px-3 py-2"><Link href={`/${lang}/freight/tenders/${t.id}`} className="font-medium text-brand hover:underline">{t.origin} → {t.destination}</Link><div className="text-xs text-muted">{countryName(t.originCountry, lang)} → {countryName(t.destCountry, lang)}</div></td>
                  <td className="px-3 py-2">{t.cargo}<div className="text-xs text-muted">{[t.weightT != null ? `${formatNumber(t.weightT, lang)} t` : null, t.volumeM3 != null ? `${formatNumber(t.volumeM3, lang)} m³` : null, t.containers ? `${t.containers} × cont.` : null].filter(Boolean).join(" · ")}</div></td>
                  <td className="px-3 py-2">{t.mode ? dict.bx.track.modes[t.mode as keyof typeof dict.bx.track.modes] ?? t.mode : f.anyMode}</td>
                  <td className="px-3 py-2">{t.bids.length}</td>
                  <td className="px-3 py-2">{best ? formatMoney(best.price, best.currency, lang) : "—"}</td>
                  <td className="px-3 py-2">{day.format(t.deadline)}</td>
                  <td className="px-3 py-2">{f.statuses[t.status as keyof typeof f.statuses] ?? t.status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
