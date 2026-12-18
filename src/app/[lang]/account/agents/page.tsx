import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { decideAgentAction, revokeAgentKey, updateAgentKey } from "@/app/actions/agents";
import { AgentKeyForm } from "@/components/agent-forms";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany } from "@/lib/seller";
import { siteBase } from "@/lib/seo";

export const metadata = { robots: { index: false } };

/** Account → AI agents: agent keys with permissions and money limits, actions waiting for a person, the journal. */
export default async function AgentsPage({ params }: PageProps<"/[lang]/account/agents">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const a = dict.agents;
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold">🤖 {a.title}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{a.subtitle}</p>
      </div>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
        <Agents lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

const card = "border border-line bg-white";
const fmt = (d: Date | null, lang: string) => (d ? d.toLocaleString(lang, { dateStyle: "short", timeStyle: "short" }) : "—");
const usd = (v: unknown, lang: string) => (v == null ? "—" : new Intl.NumberFormat(lang, { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Number(v)));

async function Agents({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company, role } = await requireCompany(lang);
  const a = dict.agents;
  const manage = ["owner", "admin"].includes(role);
  const [keys, pending, log] = await Promise.all([
    db.apiKey.findMany({ where: { companyId: company.id, agent: true }, orderBy: { createdAt: "desc" } }),
    db.agentAction.findMany({ where: { companyId: company.id, status: "PENDING" }, include: { key: true }, orderBy: { createdAt: "desc" } }),
    db.agentAction.findMany({ where: { companyId: company.id }, include: { key: true }, orderBy: { createdAt: "desc" }, take: 100 }),
  ]);
  const base = siteBase();
  const what = (tool: string) => a.tools[tool as keyof typeof a.tools] ?? tool;
  const summary = (input: unknown) => {
    const i = (input ?? {}) as Record<string, unknown>;
    return [i.title, i.product, i.request, i.query, i.quantity != null ? `${i.quantity} ${i.unit ?? ""}` : null, i.destination, i.address].filter(Boolean).join(" · ").slice(0, 160);
  };
  return (
    <>
      {/* Waiting for a person */}
      <section className={`${card} border-amber-400`} data-testid="agent-pending">
        <h2 className="border-b border-line bg-amber-50 p-4 font-semibold">{a.pending} ({pending.length})</h2>
        {pending.length === 0 && <p className="p-4 text-sm text-muted">{a.noPending}</p>}
        {pending.map((x) => (
          <div key={x.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 text-sm last:border-0">
            <div>
              <b>{what(x.tool)}</b> · {summary(x.input)}
              <div className="text-xs text-muted">{x.key?.name} · {fmt(x.createdAt, lang)} · {usd(x.amountUsd, lang)} · {x.reason ? a.reasons[x.reason as keyof typeof a.reasons] ?? x.reason : ""}</div>
            </div>
            {manage && (
              <div className="flex gap-2">
                <form action={decideAgentAction}><input type="hidden" name="lang" value={lang} /><input type="hidden" name="actionId" value={x.id} /><input type="hidden" name="approve" value="1" /><button className="bg-emerald-600 px-3 py-1.5 text-white">{a.approve}</button></form>
                <form action={decideAgentAction}><input type="hidden" name="lang" value={lang} /><input type="hidden" name="actionId" value={x.id} /><input type="hidden" name="approve" value="0" /><button className="border border-line px-3 py-1.5">{a.reject}</button></form>
              </div>
            )}
          </div>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className={`${card} lg:col-span-2`}>
          <h2 className="border-b border-line p-4 font-semibold">{a.keys}</h2>
          {keys.length === 0 && <p className="p-4 text-sm text-muted">{a.noKeys}</p>}
          {keys.map((k) => {
            const order = k.scopes.includes("order") || k.scopes.includes("write");
            return (
              <div key={k.id} className="border-b border-line p-4 text-sm last:border-0" data-testid="agent-key">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <b>{k.name}</b> <code className="ms-1 text-xs text-muted">{k.prefix}…</code>
                    <div className="text-xs text-muted">
                      {order ? a.canOrder : a.readOnly}
                      {order && (k.maxOrderUsd == null ? ` · ${a.noLimit}` : ` · ${usd(k.maxOrderUsd, lang)} ${a.perOrder}${k.dailyUsd != null ? ` · ${usd(k.dailyUsd, lang)} ${a.perDay}` : ""}`)}
                      {" · "}{a.lastUsed}: {fmt(k.lastUsedAt, lang)}
                    </div>
                  </div>
                  {k.revokedAt ? <span className="text-xs text-red-600">{a.revoked}</span> : manage && (
                    <form action={revokeAgentKey}><input type="hidden" name="lang" value={lang} /><input type="hidden" name="keyId" value={k.id} /><button className="text-xs text-red-600 hover:underline">{a.revoke}</button></form>
                  )}
                </div>
                {!k.revokedAt && manage && (
                  <form action={updateAgentKey} className="mt-2 flex flex-wrap items-end gap-2 text-xs">
                    <input type="hidden" name="lang" value={lang} /><input type="hidden" name="keyId" value={k.id} />
                    <select name="level" defaultValue={order ? "order" : "read"} className="border border-line px-2 py-1"><option value="read">{a.readOnly}</option><option value="order">{a.canOrder}</option></select>
                    <label>{a.perOrder}, USD<input name="maxOrderUsd" defaultValue={k.maxOrderUsd == null ? "" : String(Number(k.maxOrderUsd))} className="ms-1 w-24 border border-line px-2 py-1" /></label>
                    <label>{a.perDay}, USD<input name="dailyUsd" defaultValue={k.dailyUsd == null ? "" : String(Number(k.dailyUsd))} className="ms-1 w-24 border border-line px-2 py-1" /></label>
                    <button className="border border-brand px-2 py-1 text-brand">{a.save}</button>
                  </form>
                )}
              </div>
            );
          })}
        </section>
        <section className={`${card} p-4`}>
          <h2 className="mb-3 font-semibold">{a.newKey}</h2>
          {manage ? <AgentKeyForm lang={lang} t={a} /> : <p className="text-sm text-muted">{a.errors.notAllowed}</p>}
        </section>
      </div>

      <section className={`${card} p-4 text-sm`} id="connect">
        <h2 className="mb-2 font-semibold">{a.connect}</h2>
        <p className="mb-2 text-slate-700">{a.connectText}</p>
        <pre className="overflow-x-auto bg-slate-900 p-3 text-xs text-slate-100">{`{
  "mcpServers": {
    "ymy": {
      "type": "http",
      "url": "${base}/api/mcp",
      "headers": { "Authorization": "Bearer ymy_…" }
    }
  }
}`}</pre>
        <p className="mt-2 text-xs text-muted">{a.rules} <Link href={`/${lang}/developers#agents`} className="text-brand hover:underline">API →</Link></p>
      </section>

      <section className={card} data-testid="agent-journal">
        <h2 className="border-b border-line p-4 font-semibold">{a.journal}</h2>
        {log.length === 0 ? <p className="p-4 text-sm text-muted">{a.noJournal}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-tile-light text-xs text-muted"><tr>{[a.when, a.agent, a.action, a.amount, a.status].map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr></thead>
              <tbody>
                {log.map((x) => (
                  <tr key={x.id} className="border-t border-line align-top">
                    <td className="whitespace-nowrap px-4 py-2">{fmt(x.createdAt, lang)}</td>
                    <td className="px-4 py-2">{x.key?.name ?? "—"} <span className="text-xs text-muted">{x.via}</span></td>
                    <td className="px-4 py-2"><b>{what(x.tool)}</b> <span className="text-xs text-muted">{summary(x.input)}</span></td>
                    <td className="whitespace-nowrap px-4 py-2">{x.amountUsd == null ? "" : usd(x.amountUsd, lang)}</td>
                    <td className="px-4 py-2">{a.statuses[x.status as keyof typeof a.statuses] ?? x.status}{x.reason ? <span className="text-xs text-muted"> · {a.reasons[x.reason as keyof typeof a.reasons] ?? x.reason}</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
