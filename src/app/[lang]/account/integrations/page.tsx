import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { removeWebhook, revokeApiKey, testWebhook } from "@/app/actions/integrations";
import { ApiKeyForm, ImportForm, WebhookForm } from "@/components/integration-forms";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formOptions, requireCompany } from "@/lib/seller";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";

export default async function IntegrationsPage({ params }: PageProps<"/[lang]/account/integrations">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.integrations;
  return (
    <div>
      <h1 className="text-2xl font-bold">{t.title}</h1>
      <p className="mb-2 mt-1 text-slate-600">{t.subtitle}</p>
      <p className="mb-6 text-sm">
        <Link href={`/${lang}/developers`} className="font-medium text-blue-700">{t.docs} →</Link>
        <span className="mx-2 text-slate-300">|</span>
        <a href="/api/v1/openapi.json" className="font-medium text-blue-700">OpenAPI (JSON)</a>
        <span className="mx-2 text-slate-300">|</span>
        <Link href={`/${lang}/account/agents`} className="font-medium text-blue-700">🤖 {dict.agents.title} →</Link>
      </p>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Integrations lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const card = "rounded-lg border border-slate-200 bg-white";
const fmt = (d: Date | null, lang: string) => (d ? d.toLocaleString(lang, { dateStyle: "short", timeStyle: "short" }) : "—");

async function Integrations({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company, role } = await requireCompany(lang);
  const t = dict.integrations;
  const manage = ["owner", "admin"].includes(role);
  const [keys, hooks, runs, opts] = await Promise.all([
    db.apiKey.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" } }),
    db.webhookEndpoint.findMany({ where: { companyId: company.id }, include: { deliveries: { orderBy: { createdAt: "desc" }, take: 5 } }, orderBy: { createdAt: "desc" } }),
    db.importRun.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" }, take: 10 }),
    formOptions(lang),
  ]);
  return (
    <div className="space-y-8">
      {/* API keys */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className={`${card} lg:col-span-2`}>
          <h2 className="border-b border-slate-100 p-4 font-semibold">{t.keys}</h2>
          {keys.length === 0 && <p className="p-4 text-sm text-slate-500">{t.noKeys}</p>}
          {keys.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-4 text-sm last:border-0">
              <div>
                <b>{k.name}</b> <code className="ml-1 text-xs text-slate-500">{k.prefix}…</code>
                <div className="text-xs text-slate-500">
                  {k.scopes.join(" + ")} · {t.lastUsed}: {fmt(k.lastUsedAt, lang)}
                </div>
              </div>
              {k.revokedAt ? (
                <span className="text-xs text-red-600">{t.revoked}</span>
              ) : (
                manage && (
                  <form action={revokeApiKey}>
                    <input type="hidden" name="lang" value={lang} />
                    <input type="hidden" name="keyId" value={k.id} />
                    <button className="text-xs font-medium text-red-700">{t.revoke}</button>
                  </form>
                )
              )}
            </div>
          ))}
        </section>
        {manage && (
          <section className={`${card} p-5`}>
            <h2 className="mb-3 font-semibold">{t.newKey}</h2>
            <ApiKeyForm lang={lang} t={t} />
          </section>
        )}
      </div>

      {/* Webhooks */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className={`${card} lg:col-span-2`}>
          <h2 className="border-b border-slate-100 p-4 font-semibold">{t.hooks}</h2>
          <p className="border-b border-slate-100 p-4 text-xs text-slate-500">{t.hooksHint}</p>
          {hooks.length === 0 && <p className="p-4 text-sm text-slate-500">{t.noHooks}</p>}
          {hooks.map((h) => (
            <div key={h.id} className="border-b border-slate-100 p-4 text-sm last:border-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="break-all text-xs">{h.url}</code>
                {manage && (
                  <div className="flex gap-3">
                    <form action={testWebhook}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="endpointId" value={h.id} />
                      <button className="text-xs font-medium text-blue-700">{t.test}</button>
                    </form>
                    <form action={removeWebhook}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="endpointId" value={h.id} />
                      <button className="text-xs font-medium text-red-700">{t.remove}</button>
                    </form>
                  </div>
                )}
              </div>
              <div className="mt-1 text-xs text-slate-500">{h.events.join(", ")}</div>
              {manage && (
                <div className="mt-2 text-xs">
                  {t.secret}: <code className="select-all rounded bg-slate-100 px-1">{h.secret}</code>
                </div>
              )}
              {h.deliveries.length > 0 && (
                <table className="mt-3 w-full text-xs">
                  <tbody>
                    {h.deliveries.map((d) => (
                      <tr key={d.id} className="border-t border-slate-100">
                        <td className="py-1">{fmt(d.createdAt, lang)}</td>
                        <td><code>{d.event}</code></td>
                        <td className={d.status === "sent" ? "text-emerald-700" : "text-red-700"}>
                          {t.delivery[d.status as keyof typeof t.delivery] ?? d.status} {d.responseCode ?? ""}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </section>
        {manage && (
          <section className={`${card} p-5`}>
            <h2 className="mb-3 font-semibold">{t.newHook}</h2>
            <WebhookForm lang={lang} t={t} events={WEBHOOK_EVENTS} />
          </section>
        )}
      </div>

      {/* Feeds */}
      <div className="grid gap-6 lg:grid-cols-3">
        <section className={`${card} lg:col-span-2`}>
          <h2 className="border-b border-slate-100 p-4 font-semibold">{t.importLog}</h2>
          {runs.length === 0 && <p className="p-4 text-sm text-slate-500">{t.noImports}</p>}
          {runs.length > 0 && (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs text-slate-500">
                <tr><th className="p-3">{t.when}</th><th>{t.source}</th><th>{t.rows}</th><th>{t.updated}</th><th>{t.created}</th><th>{t.rowErrors}</th></tr>
              </thead>
              <tbody>
                {runs.map((r) => {
                  const errs = Array.isArray(r.errors) ? (r.errors as { row: number; sku?: string; error: string }[]) : [];
                  return (
                    <tr key={r.id} className="border-t border-slate-100">
                      <td className="p-3">{fmt(r.createdAt, lang)}</td>
                      <td className="py-3">{r.source}</td>
                      <td className="py-3">{r.total}</td>
                      <td className="py-3">{r.updated}</td>
                      <td className="py-3">{r.created}</td>
                      <td className="py-3">
                        {errs.length === 0 ? "0" : (
                          <details>
                            <summary className="cursor-pointer text-red-700">{errs.length}</summary>
                            <ul className="text-xs text-slate-600">
                              {errs.slice(0, 20).map((e) => <li key={e.row}>#{e.row} {e.sku ?? ""}: {e.error}</li>)}
                            </ul>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>
        <section id="feed" className={`${card} scroll-mt-24 p-5`}>
          <h2 className="mb-3 font-semibold">{t.feeds}</h2>
          <ImportForm lang={lang} t={t} categories={opts.categories} picker={{ ph: dict.goods.pickPh, none: dict.goods.pickNone }} countries={opts.countries} defaultOrigin={company.country} unitLabels={dict.lot.units} />
        </section>
      </div>
    </div>
  );
}
