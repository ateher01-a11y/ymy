import { urlKey } from "@/lib/slug";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { decideDispute, decideVerification, hideReview, moderateProduct, setCompanyFlag } from "@/app/actions/trust";
import { VerifiedBadge } from "@/components/cards";
import { requireAdmin } from "@/lib/admin";
import { AdminFaq, AdminInquiries, AdminPosts } from "@/components/admin-content";
import { AdminRates } from "@/components/admin-rates";
import { AdminChats } from "@/components/admin-chats";
import { AdminStats } from "@/components/admin-stats";
import { AdminCurrencies } from "@/components/admin-currencies";
import { AdminPartners } from "@/components/partner-rates";
import { AdminFinance } from "@/components/admin-finance";
import { AdminProducers } from "@/components/admin-producers";
import { AdminAi } from "@/components/admin-ai";
import { AdminManagers } from "@/components/admin-managers";
import { dbAll as db, dbAll, demoHidden } from "@/lib/db";
import { setDemoMode } from "@/app/actions/settings";
import { FLOW } from "@/lib/deal";
import { getDictionary, hasLocale, t as tr, type Dictionary, type Locale } from "@/lib/i18n";
import { countryName } from "@/lib/money";

const TABS = ["overview", "managers", "producers", "verifications", "companies", "products", "disputes", "reviews", "posts", "faq", "chats", "inquiries", "rates", "partners", "stats", "ai", "currencies", "finance"] as const;
type Tab = (typeof TABS)[number];

export const maxDuration = 300;

export default async function AdminPage({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-lg bg-slate-200" />}>
      <Admin lang={lang} dict={dict} searchParams={searchParams} />
    </Suspense>
  );
}

const card = "rounded-lg border border-slate-200 bg-white";
const btn = "rounded px-2 py-1 text-xs font-semibold";

async function Admin({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: PageProps<"/[lang]/admin">["searchParams"] }) {
  await requireAdmin(lang);
  const sp = await searchParams;
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : "overview";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const a = dict.admin;
  const hidden = <input type="hidden" name="lang" value={lang} />;

  return (
    <div>
      <h1 className="mb-4 text-2xl font-bold">{a.title}</h1>
      <nav className="mb-6 flex flex-wrap gap-2">
        {TABS.map((x) => (
          <Link key={x} href={`/${lang}/admin?tab=${x}`} className={`rounded-full border px-3 py-1 text-sm ${tab === x ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white"}`}>
            {a.tabs[x]}
          </Link>
        ))}
      </nav>

      {tab === "overview" && <DemoSwitch lang={lang} dict={dict} />}
      {tab === "overview" && <Overview dict={dict} />}

      {tab === "verifications" && (
        <div className="space-y-4">
          {(await db.verificationRequest.findMany({ where: { status: "PENDING" }, include: { company: true }, orderBy: { createdAt: "asc" } })).map((r) => (
            <div key={r.id} className={`${card} p-4 text-sm`}>
              <div className="font-semibold"><Link href={`/${lang}/companies/${urlKey(r.company)}`} className="hover:underline">{r.company.name}</Link></div>
              <div className="text-slate-600">{dict.auth.types[r.company.type]} · {countryName(r.company.country, lang)} · {r.company.regScheme ?? ""} {r.company.regNumber ?? "—"}</div>
              <ul className="mt-2 list-disc ps-5">
                {(r.documents as { title: string; url: string }[]).map((d, i) => (
                  <li key={i}><a href={d.url} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-700 hover:underline">{d.title || d.url}</a></li>
                ))}
              </ul>
              {r.note && <p className="mt-2 italic text-slate-600">{r.note}</p>}
              <form action={decideVerification} className="mt-3 flex flex-wrap gap-2">
                {hidden}
                <input type="hidden" name="requestId" value={r.id} />
                <input name="reviewNote" placeholder={a.reviewNote} aria-label={a.reviewNote} className="min-w-64 flex-1 rounded border border-slate-300 px-2 py-1" />
                <button name="decision" value="approve" className={`${btn} bg-emerald-700 text-white`}>{a.approve}</button>
                <button name="decision" value="reject" className={`${btn} text-red-700 hover:bg-red-50`}>{a.reject}</button>
              </form>
            </div>
          ))}
          {(await db.verificationRequest.count({ where: { status: "PENDING" } })) === 0 && <p className="text-slate-500">{a.noPending}</p>}
        </div>
      )}

      {tab === "companies" && (
        <div className={card}>
          <form className="border-b border-slate-100 p-3">
            <input type="hidden" name="tab" value="companies" />
            <input name="q" defaultValue={q} placeholder={a.search} aria-label={a.search} className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm" />
          </form>
          <table className="w-full text-sm">
            <tbody>
              {(await db.company.findMany({ where: q ? { name: { contains: q, mode: "insensitive" } } : {}, orderBy: { createdAt: "desc" }, take: 100 })).map((c) => (
                <tr key={c.id} className="border-b border-slate-100">
                  <td className="p-3">
                    <Link href={`/${lang}/companies/${urlKey(c)}`} className="font-medium hover:underline">{c.name}</Link> {c.verified && <VerifiedBadge label={dict.account.verified} />}
                    {c.blocked && <span className="ms-1 rounded bg-red-100 px-1.5 text-xs text-red-700">{a.blocked}</span>}
                    <div className="text-xs text-slate-500">{dict.auth.types[c.type]} · {countryName(c.country, lang)} · ★ {c.rating ? Number(c.rating).toFixed(1) : "—"} · {c.dealsDone}</div>
                  </td>
                  <td className="p-3 text-end">
                    <form action={setCompanyFlag} className="inline">{hidden}<input type="hidden" name="companyId" value={c.id} /><input type="hidden" name="flag" value="verified" /><input type="hidden" name="value" value={c.verified ? "0" : "1"} />
                      <button className={`${btn} ${c.verified ? "text-slate-600" : "bg-emerald-700 text-white"}`}>{c.verified ? a.unverify : a.verify}</button>
                    </form>{" "}
                    <form action={setCompanyFlag} className="inline">{hidden}<input type="hidden" name="companyId" value={c.id} /><input type="hidden" name="flag" value="blocked" /><input type="hidden" name="value" value={c.blocked ? "0" : "1"} />
                      <button className={`${btn} text-red-700 hover:bg-red-50`}>{c.blocked ? a.unblock : a.block}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "products" && (
        <div className={card}>
          <table className="w-full text-sm">
            <tbody>
              {(await db.product.findMany({ include: { company: true }, orderBy: { createdAt: "desc" }, take: 100 })).map((p) => (
                <tr key={p.id} className="border-b border-slate-100">
                  <td className="p-3">
                    <Link href={`/${lang}/products/${p.slug}`} className="font-medium hover:underline">{tr(p.name, lang)}</Link>
                    <div className="text-xs text-slate-500">{p.company.name}</div>
                  </td>
                  <td className="p-3 text-end">
                    <form action={moderateProduct}>{hidden}<input type="hidden" name="productId" value={p.id} /><input type="hidden" name="publish" value={p.published ? "0" : "1"} />
                      <button className={`${btn} ${p.published ? "text-red-700 hover:bg-red-50" : "bg-emerald-700 text-white"}`}>{p.published ? a.unpublish : a.publish}</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "disputes" && (
        <div className="space-y-4">
          {(await db.deal.findMany({ where: { status: "DISPUTE" }, include: { buyer: true, seller: true, rfq: true, events: { where: { status: "DISPUTE" }, orderBy: { createdAt: "desc" }, take: 1 } } })).map((d) => (
            <div key={d.id} className={`${card} p-4 text-sm`}>
              <div className="font-semibold">{d.rfq?.title ?? d.id}</div>
              <div className="text-slate-600">{d.seller.name} → {d.buyer.name}</div>
              {d.events[0]?.note && <p className="mt-1 italic">“{d.events[0].note}”</p>}
              <form action={decideDispute} className="mt-3 flex flex-wrap items-center gap-2">
                {hidden}
                <input type="hidden" name="dealId" value={d.id} />
                <select name="status" aria-label={a.continueAt} className="rounded border border-slate-300 px-2 py-1">
                  {FLOW.slice(2).filter((s) => s !== "CLOSED").map((s) => <option key={s} value={s}>{a.continueAt}: {dict.deal.status[s]}</option>)}
                  <option value="CANCELLED">{a.cancelDeal}</option>
                </select>
                <input name="note" required placeholder={a.decisionNote} aria-label={a.decisionNote} className="min-w-64 flex-1 rounded border border-slate-300 px-2 py-1" />
                <button className={`${btn} bg-blue-700 text-white`}>{a.decide}</button>
              </form>
            </div>
          ))}
          {(await db.deal.count({ where: { status: "DISPUTE" } })) === 0 && <p className="text-slate-500">{a.noPending}</p>}
        </div>
      )}

      {tab === "reviews" && (
        <div className={card}>
          {(await db.review.findMany({ include: { author: true, target: true }, orderBy: { createdAt: "desc" }, take: 100 })).map((r) => (
            <div key={r.id} className="flex items-start justify-between gap-3 border-b border-slate-100 p-3 text-sm">
              <div>
                <div><b>{"★".repeat(r.score)}</b> {r.author.name} → {r.target.name} {r.hidden && <span className="text-xs text-red-700">({a.hidden})</span>}</div>
                {r.comment && <div className="text-slate-600">{r.comment}</div>}
              </div>
              <form action={hideReview}>{hidden}<input type="hidden" name="reviewId" value={r.id} /><input type="hidden" name="hidden" value={r.hidden ? "0" : "1"} />
                <button className={`${btn} text-slate-600 hover:bg-slate-100`}>{r.hidden ? a.show : a.hide}</button>
              </form>
            </div>
          ))}
        </div>
      )}

      {tab === "posts" && <AdminPosts lang={lang} dict={dict} />}
      {tab === "faq" && <AdminFaq lang={lang} dict={dict} />}
      {tab === "chats" && <AdminChats lang={lang} dict={dict} chatId={typeof sp.chat === "string" ? sp.chat : undefined} done={typeof sp.done === "string" ? sp.done : undefined} tgResult={typeof sp.tg === "string" ? sp.tg.slice(0, 200) : undefined} limitsSaved={sp.limits === "1"} />}
      {tab === "inquiries" && <AdminInquiries lang={lang} dict={dict} />}
      {tab === "currencies" && <AdminCurrencies lang={lang} dict={dict} done={typeof sp.done === "string" ? sp.done : undefined} crypto={typeof sp.crypto === "string" ? sp.crypto : undefined} />}
      {tab === "stats" && <AdminStats lang={lang} dict={dict} sources={typeof sp.sources === "string" ? sp.sources.slice(0, 500) : undefined} country={typeof sp.country === "string" ? sp.country.slice(0, 10) : undefined} done={typeof sp.done === "string" ? sp.done : undefined} tariffs={typeof sp.tariffs === "string" ? sp.tariffs : undefined} measures={typeof sp.measures === "string" ? sp.measures.slice(0, 500) : undefined} world={typeof sp.world === "string" ? sp.world : undefined} />}
      {tab === "finance" && <AdminFinance lang={lang} dict={dict} done={typeof sp.done === "string" ? sp.done : undefined} />}
      {tab === "producers" && <AdminProducers lang={lang} dict={dict} sp={sp} />}
      {tab === "managers" && <AdminManagers lang={lang} sp={sp} />}
      {tab === "ai" && <AdminAi lang={lang} sp={sp} />}
      {tab === "partners" && <AdminPartners lang={lang} dict={dict} done={typeof sp.done === "string" ? sp.done.slice(0, 300) : undefined} />}
      {tab === "rates" && <AdminRates lang={lang} dict={dict} done={typeof sp.done === "string" ? sp.done : undefined} />}
    </div>
  );
}

async function Overview({ dict }: { dict: Dictionary }) {
  const s = dict.admin.stats;
  const [companies, verified, products, rfqs, deals, disputes, pending] = await Promise.all([
    db.company.count(),
    db.company.count({ where: { verified: true } }),
    db.product.count({ where: { published: true } }),
    db.rfq.count({ where: { status: "OPEN" } }),
    db.deal.count({ where: { status: { notIn: ["CLOSED", "CANCELLED"] } } }),
    db.deal.count({ where: { status: "DISPUTE" } }),
    db.verificationRequest.count({ where: { status: "PENDING" } }),
  ]);
  const items: [string, number][] = [[s.companies, companies], [s.verified, verified], [s.products, products], [s.rfqs, rfqs], [s.deals, deals], [s.disputes, disputes], [s.pendingVerifications, pending]];
  return (
    <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-4">
      {items.map(([label, n]) => (
        <div key={label} className={`${card} p-4`}>
          <div className="text-2xl font-bold">{n}</div>
          <div className="text-sm text-slate-500">{label}</div>
        </div>
      ))}
    </div>
  );
}

/** Show or hide the invented demo companies for visitors (rows stay in the database). */
async function DemoSwitch({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.admin.demo;
  const [hidden, demo, real] = await Promise.all([demoHidden(), dbAll.company.count({ where: { demo: true } }), dbAll.company.count({ where: { demo: false } })]);
  return (
    <form action={setDemoMode} className={`${card} mb-4 flex flex-wrap items-center justify-between gap-3 p-4 ${hidden ? "" : "border-amber-300 bg-amber-50"}`} data-testid="admin-demo">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="mode" value={hidden ? "show" : "hide"} />
      <div>
        <div className="font-semibold">{t.title}</div>
        <div className="text-sm text-slate-600">{(hidden ? t.hidden : t.shown).replace("{n}", String(demo))} · {t.real.replace("{n}", String(real))}</div>
      </div>
      <button className={`px-4 py-2 text-sm font-semibold text-white ${hidden ? "bg-slate-600" : "bg-brand"}`}>{hidden ? t.show : t.hide}</button>
    </form>
  );
}
