import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TrackingView } from "@/components/site/tracking";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { classifyRef, normRef } from "@/lib/tracking";
import { PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/track">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "track");
  return pageMeta({ lang, path: "/track", title: copy.title ?? dict.bx.track.title, description: copy.description ?? dict.bx.track.intro });
}

/**
 * Public cargo tracking by container, bill of lading, air waybill, wagon or deal reference. Shows events the platform has
 * (carriers' API, deal sides); for other numbers it recognises the carrier and links to its own tracking page.
 */
export default async function TrackPage({ params, searchParams }: PageProps<"/[lang]/track">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const x = dict.bx.track;
  const copy = await pageCopy(lang, "track");
  // Everything but the looked-up number is prerendered; the form with the number and its events stream in.
  return (
    <div className="space-y-6">
      <PageLd lang={lang} dict={dict} path="/track" name={x.title} description={x.intro} />
      <h1 className="text-[30px] leading-tight text-black">{copy.h1 ?? x.title}</h1>
      <p className="max-w-3xl text-sm text-muted">{copy.intro ?? x.intro}</p>
      <Suspense fallback={<TrackForm lang={lang} dict={dict} raw="" />}>
        <Lookup lang={lang} dict={dict} searchParams={searchParams} />
      </Suspense>
      <section className="grid gap-4 text-sm md:grid-cols-3">
        <div className="border border-line p-4"><b>{x.how1t}</b><p className="mt-1 text-muted">{x.how1}</p></div>
        <div className="border border-line p-4"><b>{x.how2t}</b><p className="mt-1 text-muted">{x.how2} <Link href={`/${lang}/developers`} className="text-brand hover:underline">API →</Link></p></div>
        <div className="border border-line p-4"><b>{x.how3t}</b><p className="mt-1 text-muted">{x.how3}</p></div>
      </section>
    </div>
  );
}

function TrackForm({ lang, dict, raw }: { lang: Locale; dict: Dictionary; raw: string }) {
  const x = dict.bx.track;
  return (
    <form className="flex max-w-2xl gap-2" action={`/${lang}/track`}>
      <input name="ref" defaultValue={raw} required placeholder={x.placeholder} aria-label={x.placeholder} className="min-w-0 flex-1 border border-blue-300 bg-[#EDEFF4] px-4 py-3 font-mono uppercase" data-testid="track-input" />
      <button className="shrink-0 bg-brand px-4 py-3 text-white sm:px-6" data-testid="track-go">{x.go}</button>
    </form>
  );
}

async function Lookup({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/track">["searchParams"] }) {
  const x = dict.bx.track;
  const raw = String((await searchParams).ref ?? "");
  const ref = normRef(raw);
  const events = ref ? await db.trackingEvent.findMany({ where: { ref }, orderBy: { createdAt: "desc" }, take: 200 }) : [];
  // Public view: statuses and places only; the deal itself stays private.
  const pub = events.map((e) => ({ ...e, note: null }));
  const kind = ref ? classifyRef(ref) : null;
  return (
    <>
      <TrackForm lang={lang} dict={dict} raw={raw} />
      {ref && (
        <section className="border border-line p-5" data-testid="track-result">
          <h2 className="mb-3 font-mono text-lg">{ref}</h2>
          {kind?.kind === "container" && (
            <p className="mb-3 text-sm">
              {x.container}{kind.line ? ` · ${kind.line.name}` : ""}{" · "}
              {kind.checkOk ? <span className="text-emerald-700">{x.checkOk}</span> : <span className="text-amber-700" data-testid="check-bad">{x.checkBad}</span>}
            </p>
          )}
          {kind?.kind === "awb" && <p className="mb-3 text-sm">{x.awb}{kind.airline ? ` · ${kind.airline}` : ""}</p>}
          {kind?.kind === "wagon" && <p className="mb-3 text-sm">{x.wagon}</p>}
          {pub.length > 0 ? <TrackingView events={pub} lang={lang} dict={dict} /> : <p className="text-sm text-muted" data-testid="track-none">{x.none}</p>}
          {kind?.kind === "container" && kind.line && (
            <a href={kind.line.url.replace("{ref}", encodeURIComponent(ref))} target="_blank" rel="noopener noreferrer nofollow" className="mt-3 inline-block text-sm text-brand hover:underline" data-testid="track-carrier">{x.onCarrier.replace("{line}", kind.line.name)} ↗</a>
          )}
          {kind?.kind === "wagon" && <a href="https://cargo.rzd.ru/" target="_blank" rel="noopener noreferrer nofollow" className="mt-3 inline-block text-sm text-brand hover:underline">{x.onCarrier.replace("{line}", "RZD")} ↗</a>}
        </section>
      )}
    </>
  );
}
