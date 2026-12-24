import { Suspense } from "react";
import { notFound } from "next/navigation";
import { requestVerification } from "@/app/actions/trust";
import { saveShowcase } from "@/app/actions/showcase";
import { LevelBadge } from "@/components/site/trust";
import { VerifiedBadge } from "@/components/cards";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany } from "@/lib/seller";

export default async function VerificationPage({ params }: PageProps<"/[lang]/account/verification">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-2xl font-bold">{dict.verification.title}</h1>
      <p className="mb-6 mt-1 text-slate-600">{dict.verification.intro}</p>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Verification lang={lang} dict={dict} />
        <Showcase lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Verification({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company, role } = await requireCompany(lang);
  const v = dict.verification;
  const last = await db.verificationRequest.findFirst({ where: { companyId: company.id }, orderBy: { createdAt: "desc" } });
  const input = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  if (company.verified) return <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-5"><VerifiedBadge label={dict.account.verified} /> {v.verified}</div>;
  if (last?.status === "PENDING") return <div className="rounded-lg border border-amber-200 bg-amber-50 p-5 text-amber-800">{v.pending}</div>;
  if (!["owner", "admin"].includes(role)) return <p className="text-slate-600">{v.ownerOnly}</p>;
  return (
    <div className="space-y-4">
      {last?.status === "REJECTED" && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{v.rejected}{last.reviewNote ? `: ${last.reviewNote}` : ""}</p>
      )}
      <form action={requestVerification} className="space-y-3 rounded-lg border border-slate-200 bg-white p-6">
        <input type="hidden" name="lang" value={lang} />
        <h2 className="font-semibold">{v.docs}</h2>
        {[0, 1, 2].map((i) => (
          <div key={i} className="grid gap-2 sm:grid-cols-2">
            <input name="docTitle" placeholder={i === 0 ? v.docTitlePh : v.docTitle} aria-label={v.docTitle} className={input} />
            <input name="docUrl" type="url" required={i === 0} placeholder="https://…" aria-label={v.docUrl} className={input} />
          </div>
        ))}
        <textarea name="note" rows={3} placeholder={v.note} aria-label={v.note} className={input} />
        <button className="rounded-md bg-blue-700 px-5 py-2.5 font-semibold text-white hover:bg-blue-800">{v.send}</button>
      </form>
    </div>
  );
}

/** Video, 360° tour and factory audit report: shown on the public company page. */
async function Showcase({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company: c, role } = await requireCompany(lang);
  if (!["owner", "admin"].includes(role)) return null;
  const f = dict.bx.trust.form;
  const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <form action={saveShowcase} className="mt-6 space-y-3 rounded-lg border border-slate-200 bg-white p-6" data-testid="showcase-form">
      <input type="hidden" name="lang" value={lang} />
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{f.title}</h2><LevelBadge c={c} dict={dict} /></div>
      <label className="block text-sm">{f.video}<input name="videoUrl" type="url" defaultValue={c.videoUrl ?? ""} placeholder="https://…" className={input} /></label>
      <label className="block text-sm">{f.tour}<input name="tourUrl" type="url" defaultValue={c.tourUrl ?? ""} placeholder="https://…" className={input} /></label>
      <label className="block text-sm">{f.audit}<input name="auditReportUrl" type="url" defaultValue={c.auditReportUrl ?? ""} placeholder="https://…" className={input} /></label>
      <label className="block text-sm">{f.auditBy}<input name="auditBy" defaultValue={c.auditBy ?? ""} className={input} /></label>
      <p className="text-xs text-slate-500">{f.auditNote}</p>
      <button className="rounded-md border border-slate-300 px-4 py-2 text-sm">{f.save}</button>
    </form>
  );
}
