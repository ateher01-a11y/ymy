import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { awardFreight, bidFreight, cancelFreightTender, withdrawFreightBid } from "@/app/actions/freight-tender";
import { ContactButton } from "@/components/contact-button";
import { LevelBadge } from "@/components/site/trust";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { convert, countryName, formatMoney, formatNumber } from "@/lib/money";
import { getRates } from "@/lib/queries";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbLd, freightTenderLd } from "@/lib/structured-data";

export async function generateMetadata({ params }: PageProps<"/[lang]/freight/tenders/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) return {};
  const t = await db.freightTender.findUnique({ where: { id }, select: { origin: true, destination: true } });
  const dict = await getDictionary(lang);
  return { title: t ? `${dict.bx.ft.one}: ${t.origin} → ${t.destination}` : dict.bx.ft.title };
}

export default function TenderPage(props: PageProps<"/[lang]/freight/tenders/[id]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-200" />}>
      <TenderPageBody {...props} />
    </Suspense>
  );
}

async function TenderPageBody({ params, searchParams }: PageProps<"/[lang]/freight/tenders/[id]">) {
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<div className="h-96 animate-pulse bg-slate-100" />}>
      <Tender lang={lang} dict={dict} id={id} searchParams={searchParams} />
    </Suspense>
  );
}

async function Tender({ lang, dict, id, searchParams }: { lang: Locale; dict: Dictionary; id: string; searchParams: PageProps<"/[lang]/freight/tenders/[id]">["searchParams"] }) {
  const [t, user, rates, sp] = await Promise.all([
    db.freightTender.findUnique({ where: { id }, include: { company: true, deal: true, bids: { include: { carrier: true }, orderBy: { createdAt: "asc" } } } }),
    getCurrentUser(), getRates(), searchParams,
  ]);
  if (!t) notFound();
  const f = dict.bx.ft;
  const company = user?.memberships[0]?.company;
  const owner = company?.id === t.companyId;
  const open = t.status === "OPEN" && t.deadline > new Date();
  // Ranking in the tender's currency; the owner sees every company, a bidder sees only its own place and the best price.
  const live = t.bids.filter((b) => ["ACTIVE", "WON"].includes(b.status)).map((b) => ({ ...b, inCur: convert(Number(b.price), b.currency, t.currency, rates) })).sort((a, b) => a.inCur - b.inCur);
  const mine = company ? t.bids.find((b) => b.carrierId === company.id) : undefined;
  const myRank = mine ? live.findIndex((b) => b.id === mine.id) + 1 : 0;
  const best = live[0];
  const fastest = [...live].sort((a, b) => a.transitDays - b.transitDays)[0];
  const day = new Intl.DateTimeFormat(lang, { dateStyle: "medium", timeStyle: "short" });
  const input = "mt-1 w-full border border-blue-300 bg-white px-3 py-2 text-sm";
  const hidden = <><input type="hidden" name="lang" value={lang} /><input type="hidden" name="tenderId" value={t.id} /></>;
  const err = typeof sp.err === "string" ? sp.err : "";
  return (
    <div className="space-y-6">
      <JsonLd data={[
        ...(open ? [freightTenderLd(t, lang, `${f.one}: ${t.origin} → ${t.destination}`)] : []),
        breadcrumbLd([{ name: dict.supplier.home, url: `/${lang}` }, { name: dict.freight.title, url: `/${lang}/freight` }, { name: f.title, url: `/${lang}/freight/tenders` }, { name: `${t.origin} → ${t.destination}`, url: `/${lang}/freight/tenders/${t.id}` }]),
      ]} />
      <Link href={`/${lang}/freight/tenders`} className="text-sm text-brand">← {f.title}</Link>
      <header className="border border-line p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="bg-blue-50 px-2 py-0.5 font-medium text-blue-700" data-testid="ft-status">{f.statuses[t.status as keyof typeof f.statuses] ?? t.status}</span>
          <span className="text-muted">{f.until} {day.format(t.deadline)}</span>
        </div>
        <h1 className="mt-2 text-[28px] leading-tight text-black">{t.origin} → {t.destination}</h1>
        <div className="text-sm text-muted">{countryName(t.originCountry, lang)} → {countryName(t.destCountry, lang)} · {f.shipper}: <Link href={`/${lang}/companies/${urlKey(t.company)}`} className="text-brand">{t.company.name}</Link></div>
        <dl className="mt-4 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
          <div><dt className="text-muted">{f.cargo}</dt><dd>{t.cargo}</dd></div>
          {t.weightT != null && <div><dt className="text-muted">{f.weight}</dt><dd>{formatNumber(t.weightT, lang)} t</dd></div>}
          {t.volumeM3 != null && <div><dt className="text-muted">{f.volume}</dt><dd>{formatNumber(t.volumeM3, lang)} m³</dd></div>}
          {t.containers != null && <div><dt className="text-muted">{f.containers}</dt><dd>{t.containers}</dd></div>}
          <div><dt className="text-muted">{f.mode}</dt><dd>{t.mode ? dict.bx.track.modes[t.mode as keyof typeof dict.bx.track.modes] ?? f.multimodal : f.anyMode}</dd></div>
          {t.readyDate && <div><dt className="text-muted">{f.ready}</dt><dd>{new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(t.readyDate)}</dd></div>}
          {t.maxPrice != null && <div><dt className="text-muted">{f.maxPrice}</dt><dd>{formatMoney(t.maxPrice, t.currency, lang)}</dd></div>}
          {t.deal && owner && <div><dt className="text-muted">{f.deal}</dt><dd><Link href={`/${lang}/deals/${t.deal.id}`} className="text-brand">{t.deal.id.slice(-6).toUpperCase()}</Link></dd></div>}
        </dl>
        {t.note && <p className="mt-3 whitespace-pre-line text-sm">{t.note}</p>}
        {owner && t.status === "OPEN" && <form action={cancelFreightTender} className="mt-3">{hidden}<button className="text-sm text-slate-500 hover:text-red-700">{f.cancel}</button></form>}
      </header>

      {sp.ok === "bid" && <p className="bg-emerald-50 px-4 py-2 text-sm text-emerald-800" role="status">{f.bidSaved}</p>}
      {sp.ok === "award" && <p className="bg-emerald-50 px-4 py-2 text-sm text-emerald-800" role="status" data-testid="ft-awarded">{t.dealId ? f.awardedDeal : f.awarded}</p>}
      {err && <p className="bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">{f.errors[err as keyof typeof f.errors] ?? err}</p>}

      <section id="bids" className="border border-line p-5">
        <h2 className="mb-1 text-xl text-navy">{f.offers}: {live.length}</h2>
        {best && <p className="mb-3 text-sm">{f.bestNow}: <b data-testid="ft-best">{formatMoney(best.inCur, t.currency, lang)}</b>{fastest && ` · ${f.fastest}: ${fastest.transitDays} ${dict.catalog.days}`}</p>}
        {owner ? (
          live.length === 0 ? <p className="text-sm text-muted">{f.noOffers}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-testid="ft-bids">
                <thead className="text-xs text-muted"><tr>{["#", f.carrier, f.price, f.transit, f.mode, f.valid, ""].map((h, i) => <th key={i} className="px-2 py-1 text-start font-normal">{h}</th>)}</tr></thead>
                <tbody>
                  {live.map((b, i) => (
                    <tr key={b.id} className={`border-t border-line align-top ${b.status === "WON" ? "bg-emerald-50" : ""}`}>
                      <td className="px-2 py-2">{i + 1}</td>
                      <td className="px-2 py-2"><Link href={`/${lang}/companies/${urlKey(b.carrier)}`} className="text-brand">{b.carrier.name}</Link> <LevelBadge c={b.carrier} dict={dict} />{b.note && <div className="text-xs text-muted">{b.note}</div>}</td>
                      <td className="px-2 py-2 font-semibold">{formatMoney(b.price, b.currency, lang)}{b.currency !== t.currency && <div className="text-xs font-normal text-muted">≈ {formatMoney(b.inCur, t.currency, lang)}</div>}</td>
                      <td className="px-2 py-2">{b.transitDays} {dict.catalog.days}</td>
                      <td className="px-2 py-2">{dict.bx.track.modes[b.mode as keyof typeof dict.bx.track.modes] ?? f.multimodal}</td>
                      <td className="px-2 py-2">{b.validDays} {dict.catalog.days}</td>
                      <td className="px-2 py-2 text-end">
                        {t.status === "OPEN" && <form action={awardFreight}><input type="hidden" name="lang" value={lang} /><input type="hidden" name="bidId" value={b.id} /><button className="bg-emerald-700 px-3 py-1 text-xs font-semibold text-white" data-testid="ft-award">{f.award}</button></form>}
                        {b.status === "WON" && <span className="text-xs font-semibold text-emerald-700">{f.winner}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : (
          mine && <p className="text-sm" data-testid="ft-my-rank">{f.yourOffer}: <b>{formatMoney(mine.price, mine.currency, lang)}</b> · {f.statusesBid[mine.status as keyof typeof f.statusesBid] ?? mine.status}{myRank > 0 && mine.status === "ACTIVE" ? ` · ${f.rank.replace("{n}", String(myRank)).replace("{of}", String(live.length))}` : ""}</p>
        )}
        <p className="mt-2 text-xs text-muted">{f.rules}</p>
      </section>

      {!owner && open && (
        company ? (
          <section id="bid" className="border border-brand p-5">
            <h2 className="mb-3 text-xl text-navy">{mine && mine.status === "ACTIVE" ? f.lower : f.makeOffer}</h2>
            <form action={bidFreight} className="grid gap-3 sm:grid-cols-3" data-testid="ft-bid-form">
              {hidden}
              <label className="block text-sm">{f.priceTotal}<input name="price" type="number" min="0" step="any" required defaultValue={mine ? String(mine.price) : ""} className={input} data-testid="ft-price" /></label>
              <label className="block text-sm">{f.currency}<select name="currency" defaultValue={mine?.currency ?? t.currency} className={input}>{Object.keys(rates).sort().map((c) => <option key={c}>{c}</option>)}</select></label>
              <label className="block text-sm">{f.transit}<input name="transitDays" type="number" min="0" max="365" required defaultValue={mine?.transitDays ?? ""} className={input} data-testid="ft-transit" /></label>
              <label className="block text-sm">{f.mode}<select name="mode" defaultValue={mine?.mode ?? t.mode ?? "SEA"} className={input}>{(["SEA", "RAIL", "AIR", "ROAD", "MULTIMODAL"] as const).map((m) => <option key={m} value={m}>{dict.bx.track.modes[m as keyof typeof dict.bx.track.modes] ?? f.multimodal}</option>)}</select></label>
              <label className="block text-sm">{f.valid}<input name="validDays" type="number" min="1" max="60" defaultValue={mine?.validDays ?? 7} className={input} /></label>
              <label className="block text-sm sm:col-span-3">{f.note}<input name="note" defaultValue={mine?.note ?? ""} className={input} /></label>
              <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
                <button className="bg-brand px-6 py-2.5 text-white" data-testid="ft-bid">{f.send}</button>
                {mine?.status === "ACTIVE" && <button formAction={withdrawFreightBid} className="text-sm text-slate-500 hover:text-red-700">{f.withdraw}</button>}
              </div>
            </form>
            <div className="mt-4 max-w-md"><ContactButton lang={lang} dict={dict} to={t.companyId} subject={`${t.origin} → ${t.destination}`} contextType="FREIGHT" contextId={t.id} label={f.ask} signedIn /></div>
          </section>
        ) : (
          <p><Link href={`/${lang}/login`} className="bg-brand px-5 py-2.5 text-white">{f.loginToBid}</Link></p>
        )
      )}
    </div>
  );
}
