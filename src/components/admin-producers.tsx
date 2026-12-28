import Link from "next/link";
import type { Prisma, ProducerStage } from "@prisma/client";
import { bulkProducers, decideProducerClaim, setProducersIndex, updateProducer } from "@/app/actions/producers";
import { dbAll as db } from "@/lib/db";
import type { Dictionary, Locale } from "@/lib/i18n";
import { ItemRequests } from "@/components/admin-item-requests";
import { countryName, formatNumber } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { urlKey } from "@/lib/slug";

const STAGES: ProducerStage[] = ["FOUND", "EMAILED", "REPLIED", "CLAIMED", "PRODUCTS", "DEAL", "REMOVED"];
const card = "rounded-lg border border-slate-200 bg-white";
const btn = "rounded px-2 py-1 text-xs font-semibold";
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

/**
 * Operator's sales funnel of the producer directory: found → letter → answer → confirmed page → goods → deal.
 * Goods and deals are read from the claimed company itself, so those stages move on their own.
 */
async function syncStages() {
  await db.producer.updateMany({ where: { stage: { in: ["CLAIMED"] }, company: { products: { some: { published: true } } } }, data: { stage: "PRODUCTS", stageAt: new Date() } });
  await db.producer.updateMany({ where: { stage: { in: ["CLAIMED", "PRODUCTS"] }, company: { dealsAsSeller: { some: {} } } }, data: { stage: "DEAL", stageAt: new Date() } });
}

export async function AdminProducers({ lang, dict, sp }: { lang: Locale; dict: Dictionary; sp: Record<string, string | string[] | undefined> }) {
  const t = dict.producers.adm;
  await syncStages();
  const q = one(sp.pq)?.trim().slice(0, 100) ?? "";
  const stage = STAGES.includes(one(sp.stage) as ProducerStage) ? (one(sp.stage) as ProducerStage) : undefined;
  const country = (one(sp.pc) ?? "").toUpperCase().slice(0, 2);
  const where: Prisma.ProducerWhereInput = {
    ...(stage ? { stage } : {}),
    ...(country ? { country } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { domain: { contains: q.toLowerCase() } }, { emails: { has: q.toLowerCase() } }, { slug: q }] } : {}),
  };
  const [byStage, claims, list, total, index, withEmail] = await Promise.all([
    db.producer.groupBy({ by: ["stage"], _count: true }),
    db.producerClaim.findMany({ where: { status: "review" }, include: { producer: true }, orderBy: { createdAt: "asc" }, take: 50 }),
    db.producer.findMany({ where, include: { company: { select: { id: true, slug: true, _count: { select: { products: true } } } } }, orderBy: [{ stageAt: { sort: "desc", nulls: "last" } }, { heavy: "desc" }, { name: "asc" }], take: 50 }),
    db.producer.count({ where }),
    getSetting("producersIndex"),
    db.producer.count({ where: { emails: { isEmpty: false } } }),
  ]);
  const counts = new Map(byStage.map((s) => [s.stage, s._count]));
  const all = byStage.reduce((s, x) => s + x._count, 0);
  const hidden = <input type="hidden" name="lang" value={lang} />;
  const link = one(sp.link);

  return (
    <div className="space-y-6" data-testid="admin-producers">
      {one(sp.bulk) && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{t.bulkDone.replace("{n}", one(sp.bulk)!)}</p>}
      {sp.mailed === "1" && <p role="status" className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{t.mailed}</p>}
      {link && <p role="status" className="break-all rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{t.link} <code>{link}</code></p>}

      <section className={`${card} p-4`}>
        <h2 className="mb-3 font-semibold">{t.funnel} · {formatNumber(all, lang)} · e-mail: {formatNumber(withEmail, lang)}</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {STAGES.map((s) => (
            <Link key={s} href={`/${lang}/admin?tab=producers&stage=${s}`} className={`rounded border p-3 text-center ${stage === s ? "border-blue-700 bg-blue-50" : "border-slate-200 hover:border-blue-400"}`}>
              <div className="text-2xl font-bold text-blue-800">{formatNumber(counts.get(s) ?? 0, lang)}</div>
              <div className="text-xs text-slate-600">{t.stages[s]}</div>
            </Link>
          ))}
        </div>
      </section>

      <ItemRequests lang={lang} />

      <section className={`${card} p-4`}>
        <h2 className="mb-3 font-semibold">{t.claims}</h2>
        {claims.length === 0 ? <p className="text-sm text-slate-500">{t.noClaims}</p> : (
          <div className="space-y-3">
            {claims.map((c) => (
              <div key={c.id} className="border-t border-slate-100 pt-3 text-sm first:border-0 first:pt-0">
                <div className="font-semibold">
                  {c.kind === "remove" ? t.remove : t.claim}: <Link href={`/${lang}/producers/${c.producer.slug}`} className="text-blue-700 hover:underline">{c.producer.name}</Link> · {countryName(c.producer.country, lang)} · {c.producer.domain ?? "—"}
                </div>
                <div className="text-slate-600">
                  {[c.name, c.position, c.email, c.phone].filter(Boolean).join(" · ")} · <span className={c.domainMatch ? "text-emerald-700" : "text-red-700"}>{c.domainMatch ? t.domainOk : t.domainNo}</span>
                </div>
                {c.message && <p className="mt-1 italic text-slate-600">{c.message}</p>}
                <form action={decideProducerClaim} className="mt-2 flex gap-2">
                  {hidden}
                  <input type="hidden" name="id" value={c.id} />
                  <button name="decision" value="approve" className={`${btn} bg-emerald-700 text-white`}>{t.approve}</button>
                  <button name="decision" value="reject" className={`${btn} text-red-700 hover:bg-red-50`}>{t.reject}</button>
                </form>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={`${card} p-4`}>
        <h2 className="mb-1 font-semibold">{t.bulk}</h2>
        <p className="mb-2 text-xs text-slate-500">{t.bulkHint}</p>
        <form action={bulkProducers} className="space-y-2">
          {hidden}
          <textarea name="list" rows={4} className="w-full rounded border border-slate-300 p-2 font-mono text-xs" />
          <div className="flex gap-2">
            <select name="stage" defaultValue="EMAILED" className="rounded border border-slate-300 px-2 py-1 text-sm">
              {STAGES.map((s) => <option key={s} value={s}>{t.stages[s]}</option>)}
            </select>
            <button className={`${btn} bg-blue-700 text-white`}>{t.apply}</button>
          </div>
        </form>
      </section>

      <section className={`${card} p-4 text-sm`}>
        <h2 className="mb-2 font-semibold">{t.index}</h2>
        <form action={setProducersIndex} className="flex flex-wrap items-center gap-3">
          {hidden}
          <span>{index === "index" ? t.indexOn : t.indexOff}</span>
          <button name="mode" value={index === "index" ? "" : "index"} className={`${btn} border border-slate-300`}>{index === "index" ? t.turnOff : t.turnOn}</button>
        </form>
      </section>

      <section className={`${card} p-4`}>
        <form className="mb-3 flex flex-wrap gap-2 text-sm">
          <input type="hidden" name="tab" value="producers" />
          <input name="pq" defaultValue={q} placeholder={t.search} aria-label={t.search} className="min-w-64 flex-1 rounded border border-slate-300 px-2 py-1" />
          <input name="pc" defaultValue={country} placeholder="ISO" aria-label="ISO" maxLength={2} className="w-16 rounded border border-slate-300 px-2 py-1 uppercase" />
          <select name="stage" defaultValue={stage ?? ""} className="rounded border border-slate-300 px-2 py-1">
            <option value="">{t.all}</option>
            {STAGES.map((s) => <option key={s} value={s}>{t.stages[s]}</option>)}
          </select>
          <button className={`${btn} bg-blue-700 text-white`}>{dict.producers.search}</button>
          <span className="self-center text-slate-500">{formatNumber(total, lang)}</span>
        </form>
        <div className="divide-y divide-slate-100 text-sm">
          {list.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-64 flex-1">
                <Link href={p.company ? `/${lang}/companies/${urlKey(p.company)}` : `/${lang}/producers/${p.slug}`} className="font-medium text-blue-700 hover:underline">{p.name}</Link>
                {p.hidden && <span className="ms-2 text-xs text-red-700">hidden</span>}
                <div className="text-xs text-slate-500">
                  {p.country} · {p.domain ?? "—"} · {p.emails[0] ?? "—"} · {p.views} {t.views} · {p.letterVisits} {t.letterVisits}
                  {p.company ? ` · ${t.stages.PRODUCTS}: ${p.company._count.products}` : ""}
                </div>
              </div>
              <form action={updateProducer} className="flex flex-wrap items-center gap-2">
                {hidden}
                <input type="hidden" name="id" value={p.id} />
                <select name="stage" defaultValue={p.stage} aria-label="stage" className="rounded border border-slate-300 px-1 py-1 text-xs">
                  {STAGES.map((s) => <option key={s} value={s}>{t.stages[s]}</option>)}
                </select>
                <input name="note" defaultValue={p.note ?? ""} placeholder={t.note} aria-label={t.note} className="w-48 rounded border border-slate-300 px-2 py-1 text-xs" />
                <button className={`${btn} border border-slate-300`}>{t.save}</button>
              </form>
              <form action={updateProducer}>
                {hidden}
                <input type="hidden" name="id" value={p.id} />
                <input type="hidden" name="hidden" value={p.hidden ? "0" : "1"} />
                <button className={`${btn} text-slate-600 hover:bg-slate-100`}>{p.hidden ? t.unhide : t.hide}</button>
              </form>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
