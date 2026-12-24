import { urlKey } from "@/lib/slug";
import { connection } from "next/server";
import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { LevelBadge } from "@/components/site/trust";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName, formatNumber } from "@/lib/money";
import { GLOBAL_CHECKS, REGISTRIES, screenSanctions } from "@/lib/registries";
import { pageMeta } from "@/lib/seo";
import { buyerDiscipline, responseStats, trustLevel } from "@/lib/trust";
import { PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/check">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = (await getDictionary(lang)).bx.check;
  const copy = await pageCopy(lang, "check");
  return pageMeta({ lang, path: "/check", title: copy.title ?? t.title, description: copy.description ?? t.intro });
}

export default async function CheckPage({ params, searchParams }: PageProps<"/[lang]/check">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "check");
  const t = dict.bx.check;
  return (
    <div className="space-y-6">
      <PageLd lang={lang} dict={dict} path="/check" name={t.title} description={t.intro} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{copy.h1 ?? t.title}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{copy.intro ?? t.intro}</p>
      </div>
      {/* The empty search form is prerendered; a search or a dossier (query) streams in over it. */}
      <Suspense fallback={<div className="space-y-4"><CheckForm dict={dict} q="" /></div>}>
        <Check lang={lang} dict={dict} sp={searchParams} />
      </Suspense>
    </div>
  );
}

const card = "border border-line bg-white p-5";

async function Check({ lang, dict, sp }: { lang: Locale; dict: Dictionary; sp: PageProps<"/[lang]/check">["searchParams"] }) {
  const t = dict.bx.check;
  const q0 = await sp;
  const q = typeof q0.q === "string" ? q0.q.trim().slice(0, 100) : "";
  const id = typeof q0.id === "string" ? q0.id : "";
  const form = <CheckForm dict={dict} q={q} />;
  if (!id) {
    const found = q ? await db.company.findMany({ where: { blocked: false, OR: [{ name: { contains: q, mode: "insensitive" } }, { regNumber: q.replace(/\s/g, "") }] }, take: 20, orderBy: { dealsDone: "desc" } }) : [];
    return (
      <div className="space-y-4">
        {form}
        {q && found.length === 0 && <p className="text-muted">{t.notFound}</p>}
        <ul className="divide-y divide-line">
          {found.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <Link href={`/${lang}/check?id=${c.id}`} className="font-medium text-brand hover:underline">{c.name}</Link>
              <LevelBadge c={c} dict={dict} />
              <span className="text-muted">{countryName(c.country, lang)}{c.regNumber ? ` · ${c.regScheme ?? ""} ${c.regNumber}` : ""}</span>
            </li>
          ))}
        </ul>
        {q && <ExternalChecks name={q} country="" dict={dict} />}
      </div>
    );
  }
  const c = await db.company.findUnique({ where: { id }, include: { _count: { select: { products: true } } } });
  if (!c || c.blocked) return <>{form}<p className="mt-4 text-muted">{t.notFound}</p></>;
  const user = await getCurrentUser();
  await connection();
  const now = new Date();
  const since = new Date(now.getTime() - 365 * 86400_000);
  const [asSeller, asBuyer, disputes, cancelled, reviews, resp, discipline, sanctions] = await Promise.all([
    db.deal.groupBy({ by: ["status"], where: { sellerId: c.id }, _count: true }),
    db.deal.count({ where: { buyerId: c.id } }),
    db.deal.count({ where: { OR: [{ sellerId: c.id }, { buyerId: c.id }], events: { some: { status: "DISPUTE" } } } }),
    db.deal.count({ where: { OR: [{ sellerId: c.id }, { buyerId: c.id }], status: "CANCELLED", createdAt: { gte: since } } }),
    db.review.aggregate({ where: { targetCompanyId: c.id, hidden: false }, _avg: { score: true }, _count: true }),
    responseStats(c.id),
    buyerDiscipline(c.id),
    screenSanctions(c.name, c.country),
  ]);
  const sold = asSeller.reduce((a, r) => a + r._count, 0);
  const closed = asSeller.find((r) => r.status === "CLOSED")?._count ?? 0;
  const level = trustLevel(c);
  const ageDays = Math.floor((now.getTime() - c.createdAt.getTime()) / 86400_000);
  const flags: string[] = [];
  if (!c.verified) flags.push(t.flags.unverified);
  if (ageDays < 90) flags.push(t.flags.young.replace("{d}", String(ageDays)));
  if (disputes > 0) flags.push(t.flags.disputes.replace("{n}", String(disputes)));
  if (sanctions && sanctions.length) flags.push(t.flags.sanctions);
  if (c.regScheme?.startsWith("DEMO")) flags.push(t.flags.demo);
  const dl = (k: string, v: React.ReactNode) => <div className="flex justify-between gap-3 border-b border-line py-1.5"><dt className="text-muted">{k}</dt><dd className="text-end">{v}</dd></div>;
  return (
    <div className="space-y-6" data-testid="dossier">
      {form}
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-xl font-bold text-navy">{c.name}</h2>
        <LevelBadge c={c} dict={dict} />
        <Link href={`/${lang}/companies/${urlKey(c)}`} className="text-sm text-brand hover:underline">{t.profile} →</Link>
      </div>
      <div className={`p-4 text-sm ${flags.length ? "border border-amber-300 bg-amber-50" : "border border-emerald-300 bg-emerald-50"}`} data-testid="dossier-flags">
        <b>{flags.length ? t.attention : t.noFlags}</b>
        {flags.length > 0 && <ul className="mt-1 list-disc ps-5">{flags.map((f) => <li key={f}>{f}</li>)}</ul>}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <section className={card}>
          <h3 className="mb-2 font-semibold">{t.registration}</h3>
          <dl className="text-sm">
            {dl(t.country, `${countryName(c.country, lang)}${c.city ? `, ${c.city}` : ""}`)}
            {dl(t.regNumber, c.regNumber ? `${c.regScheme ?? ""} ${c.regNumber}` : "—")}
            {dl(t.type, dict.auth.types[c.type as keyof typeof dict.auth.types] ?? c.type)}
            {dl(t.website, c.website ? <a href={c.website} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">{c.website.replace(/^https?:\/\//, "")}</a> : "—")}
            {dl(t.since, new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(c.createdAt))}
            {dl(t.level, level ? `${level} / 3 · ${dict.bx.trust.levels[String(level) as "1" | "2" | "3"]}` : "0 / 3")}
            {dl(t.audit, c.auditReportUrl ? <a href={c.auditReportUrl} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">{c.auditBy ?? t.report}</a> : "—")}
          </dl>
        </section>
        <section className={card}>
          <h3 className="mb-2 font-semibold">{t.activity}</h3>
          {user ? (
            <dl className="text-sm" data-testid="dossier-activity">
              {dl(t.dealsSeller, `${formatNumber(sold, lang)} (${t.closed}: ${formatNumber(closed, lang)})`)}
              {dl(t.dealsBuyer, formatNumber(asBuyer, lang))}
              {dl(t.paidShare, discipline.deals ? `${Math.round((discipline.paid / discipline.deals) * 100)}% (${discipline.paid}/${discipline.deals})` : "—")}
              {dl(t.disputes, formatNumber(disputes, lang))}
              {dl(t.cancelled, formatNumber(cancelled, lang))}
              {dl(t.reviews, reviews._count ? `★ ${formatNumber(reviews._avg.score ?? 0, lang)} (${reviews._count})` : "—")}
              {dl(t.response, resp.rate != null ? `${Math.round(resp.rate * 100)}%${resp.medianHours != null ? ` · ${formatNumber(Math.round(resp.medianHours * 10) / 10, lang)} h` : ""}` : "—")}
              {dl(t.products, formatNumber(c._count.products, lang))}
            </dl>
          ) : <p className="text-sm text-muted"><Link href={`/${lang}/login?next=${encodeURIComponent(`/${lang}/check?id=${c.id}`)}`} className="text-brand underline">{dict.site.signIn}</Link> {t.loginHint}</p>}
        </section>
      </div>
      <section className={card} data-testid="dossier-sanctions">
        <h3 className="mb-2 font-semibold">{t.sanctions}</h3>
        {sanctions == null ? <p className="text-sm text-muted">{t.sanctionsManual}</p> : sanctions.length === 0 ? <p className="text-sm text-emerald-700">✓ {t.sanctionsClear}</p> : (
          <ul className="text-sm text-red-700">{sanctions.map((h) => <li key={h.url}><a href={h.url} target="_blank" rel="noopener noreferrer" className="underline">{h.name}</a> · {h.datasets.join(", ")} · {Math.round(h.score * 100)}%</li>)}</ul>
        )}
      </section>
      <ExternalChecks name={c.name} country={c.country} dict={dict} reg={c.regNumber} />
      <p className="text-xs text-muted">{t.disclaimer}</p>
    </div>
  );
}

function CheckForm({ dict, q }: { dict: Dictionary; q: string }) {
  const t = dict.bx.check;
  return (
    <form className="flex max-w-2xl gap-2" role="search">
      <input name="q" defaultValue={q} placeholder={t.placeholder} aria-label={t.placeholder} className="w-full border border-line px-3 py-2" />
      <button className="bg-brand px-6 py-2 text-white">{t.go}</button>
    </form>
  );
}

function ExternalChecks({ name, country, dict, reg }: { name: string; country: string; dict: Dictionary; reg?: string | null }) {
  const t = dict.bx.check;
  const q = reg || name;
  return (
    <section className={card}>
      <h3 className="mb-1 font-semibold">{t.external}</h3>
      <p className="mb-2 text-xs text-muted">{t.externalHint}</p>
      <ul className="grid gap-1 text-sm sm:grid-cols-2">
        {[...(REGISTRIES[country] ?? []), ...GLOBAL_CHECKS].map((r) => (
          <li key={r.name}><a href={r.url(q)} target="_blank" rel="noopener noreferrer nofollow" className="text-brand hover:underline">{r.name} ↗</a></li>
        ))}
      </ul>
    </section>
  );
}
