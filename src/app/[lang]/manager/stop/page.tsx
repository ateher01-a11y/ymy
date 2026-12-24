import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { managerStop } from "@/app/actions/manager";
import { dbAll as db } from "@/lib/db";
import { hasLocale, type Locale } from "@/lib/i18n";
import { checkStop } from "@/lib/manager";
import { mt } from "@/lib/manager/texts";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Unsubscribe link from the AI manager's letters: one button, no sign-in. */
export default async function StopPage({ params, searchParams }: PageProps<"/[lang]/manager/stop">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    <div className="mx-auto max-w-xl py-10">
      <h1 className="mb-4 text-2xl font-bold">{mt(lang).stopTitle}</h1>
      <Suspense fallback={<div className="h-24 animate-pulse bg-slate-100" />}>
        <Stop lang={lang} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Stop({ lang, searchParams }: { lang: Locale; searchParams: PageProps<"/[lang]/manager/stop">["searchParams"] }) {
  const sp = await searchParams;
  const id = typeof sp.a === "string" ? sp.a : "";
  const k = typeof sp.k === "string" ? sp.k : "";
  const a = id ? await db.managedAccount.findUnique({ where: { id }, select: { id: true, key: true, name: true, optOut: true } }) : null;
  if (!a || !checkStop(id, k, a.key)) notFound();
  const m = mt(lang);
  if (a.optOut || sp.done) return <p className="bg-emerald-50 px-4 py-3 text-emerald-800" role="status">{m.stopDone}</p>;
  return (
    <form action={managerStop} className="space-y-4">
      <p>{m.stopText.replace("{name}", a.name)}</p>
      <input type="hidden" name="lang" value={lang} /><input type="hidden" name="a" value={a.id} /><input type="hidden" name="k" value={k} />
      <button className="bg-brand px-5 py-2 text-white" data-testid="manager-stop">{m.stopButton}</button>
    </form>
  );
}
