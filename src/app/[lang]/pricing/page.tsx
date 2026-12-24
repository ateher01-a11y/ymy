import Link from "next/link";
import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { savePlanPrices } from "@/app/actions/settings";
import { getCurrentUser } from "@/lib/auth";
import { getDictionary, hasLocale, pageCopy, type Dictionary, type Locale } from "@/lib/i18n";
import { formatNumber } from "@/lib/money";
import { pageMeta } from "@/lib/seo";
import { publicCommissionRate, publicSetting } from "@/lib/settings";
import { PageLd } from "@/components/site/page-ld";

export async function generateMetadata({ params }: PageProps<"/[lang]/pricing">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = (await getDictionary(lang)).bx.pricing;
  const copy = await pageCopy(lang, "pricing");
  return pageMeta({ lang, path: "/pricing", title: copy.title ?? t.title, description: copy.description ?? t.intro });
}

export default async function PricingPage({ params }: PageProps<"/[lang]/pricing">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const copy = await pageCopy(lang, "pricing");
  const t = dict.bx.pricing;
  return (
    <div className="space-y-8">
      <PageLd lang={lang} dict={dict} path="/pricing" name={t.title} description={t.intro} />
      <div className="text-center">
        <h1 className="text-3xl font-bold text-navy">{copy.h1 ?? t.title}</h1>
        <p className="mx-auto mt-2 max-w-3xl text-slate-600">{copy.intro ?? t.intro}</p>
      </div>
      <Plans lang={lang} dict={dict} />
    </div>
  );
}

/** Plan ids per audience; feature lists come from the dictionary under the same ids. */
const AUDIENCES = { seller: ["start", "pro", "enterprise"], carrier: ["start", "pro"], buyer: ["free", "corporate"] } as const;

async function planPrices(): Promise<Record<string, string>> {
  const raw = await publicSetting("planPrices");
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
}
const free = (k: string) => ["seller.start", "carrier.start", "buyer.free"].includes(k);

/** From the dictionary and cached settings (fee rate, plan prices), outside <Suspense>: the plans are in the first HTML response. */
async function Plans({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.bx.pricing;
  const [rate, prices] = await Promise.all([publicCommissionRate(), planPrices()]);
  const pct = `${formatNumber(rate, lang)}%`;
  const fill = (s: string) => s.replace("{rate}", pct);
  return (
    <>
      {(Object.keys(AUDIENCES) as (keyof typeof AUDIENCES)[]).map((aud) => (
        <section key={aud} data-testid={`pricing-${aud}`}>
          <h2 className="mb-1 text-xl font-semibold text-navy">{t.audiences[aud].title}</h2>
          <p className="mb-4 text-sm text-muted">{fill(t.audiences[aud].hint)}</p>
          <div className={`grid gap-4 ${AUDIENCES[aud].length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
            {AUDIENCES[aud].map((id, i) => {
              const key = `${aud}.${id}`;
              const plan = (t.plans as Record<string, { name: string; features: string[]; cta: string }>)[key];
              return (
                <div key={id} className={`flex flex-col border p-5 ${i === 1 ? "border-brand shadow-md" : "border-line"} bg-white`}>
                  <div className="text-lg font-bold">{plan.name}</div>
                  <div className="my-2 text-2xl font-bold text-brand" data-testid={`price-${key}`}>{prices[key] ?? (free(key) ? t.free : t.onRequest)}</div>
                  <ul className="mb-4 flex-1 space-y-1 text-sm">{plan.features.map((f) => <li key={f}>✓ {fill(f)}</li>)}</ul>
                  <Link href={free(key) ? `/${lang}/register?type=${{ seller: "SUPPLIER", carrier: "CARRIER", buyer: "BUYER" }[aud]}&plan=${key}` : `/${lang}/info/contacts?plan=${key}`} className={`px-4 py-2 text-center ${i === 1 ? "bg-brand text-white" : "border border-brand text-brand"}`}>{plan.cta}</Link>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      <section className="border border-line bg-tile-light p-5 text-sm">
        <h2 className="mb-2 font-semibold">{t.faqTitle}</h2>
        <dl className="space-y-2">{t.faq.map((q) => <div key={q[0]}><dt className="font-medium">{q[0]}</dt><dd className="text-slate-700">{fill(q[1])}</dd></div>)}</dl>
      </section>
      <Suspense fallback={null}><AdminPrices lang={lang} dict={dict} prices={prices} /></Suspense>
    </>
  );
}

/** Platform admins edit the prices right on the page. */
async function AdminPrices({ lang, dict, prices }: { lang: Locale; dict: Dictionary; prices: Record<string, string> }) {
  const t = dict.bx.pricing;
  const user = await getCurrentUser();
  return (
    <>
      {user?.isAdmin && (
        <form action={savePlanPrices} className="border border-dashed border-slate-400 p-4 text-sm" data-testid="plan-prices-admin">
          <input type="hidden" name="lang" value={lang} />
          <div className="mb-2 font-semibold">{t.adminTitle}</div>
          <div className="grid gap-2 sm:grid-cols-3">
            {Object.entries(AUDIENCES).flatMap(([aud, ids]) => ids.map((id) => `${aud}.${id}`)).map((k) => (
              <label key={k} className="block text-xs">{k}<input name={`plan:${k}`} defaultValue={prices[k] ?? ""} placeholder={free(k) ? t.free : t.onRequest} className="mt-1 w-full border border-line px-2 py-1" /></label>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">{t.adminHint}</p>
          <button className="mt-2 bg-brand px-4 py-1.5 text-white">{dict.bx.corp.save}</button>
        </form>
      )}
    </>
  );
}
