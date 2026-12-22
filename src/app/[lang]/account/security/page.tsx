import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { resendEmailLink, signOutOthers, updatePassword } from "@/app/actions/security";
import { getCurrentUser } from "@/lib/auth";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { privateMeta } from "@/lib/seo";

export const generateMetadata = privateMeta((d) => d.security.title);

export default async function SecurityPage({ params, searchParams }: PageProps<"/[lang]/account/security">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="mb-6 text-2xl font-bold">{dict.security.title}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}><Body lang={lang} dict={dict} searchParams={searchParams} /></Suspense>
    </div>
  );
}

const card = "rounded-lg border border-slate-200 bg-white p-5";
const input = "mt-1 w-full rounded border border-slate-300 px-3 py-2";
const button = "rounded bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800";

async function Body({ lang, dict, searchParams }: { lang: Locale; dict: Dictionary; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await getCurrentUser();
  if (!user) redirect(`/${lang}/login?next=/${lang}/account/security`);
  const sp = await searchParams;
  const s = dict.security;
  const ok = { mail: s.okMail, password: s.okPassword, sessions: s.okSessions }[String(sp.ok)];
  const err = { mail: s.errMail, short: s.errShort, current: s.errCurrent }[String(sp.err)];
  return (
    <div className="space-y-5">
      {ok && <p role="status" className="rounded bg-green-50 p-3 text-sm text-green-900" data-testid="security-ok">{ok}</p>}
      {err && <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800" data-testid="security-err">{err}</p>}
      <section className={card}>
        <div className="font-medium">{user.email}</div>
        {user.emailVerifiedAt ? <p className="mt-1 text-sm text-green-800">✓ {s.confirmed}</p> : (
          <form action={resendEmailLink} className="mt-1 space-y-3">
            <input type="hidden" name="lang" value={lang} />
            <p className="text-sm text-amber-800">{s.notConfirmed}</p>
            <button className={button}>{s.resend}</button>
          </form>
        )}
      </section>
      <section className={card}>
        <h2 className="mb-3 font-semibold">{s.password}</h2>
        <form action={updatePassword} className="space-y-3 text-sm">
          <input type="hidden" name="lang" value={lang} />
          <input type="text" name="username" autoComplete="username" defaultValue={user.email} className="hidden" aria-hidden tabIndex={-1} />
          <label className="block">{s.current}<input name="current" type="password" required autoComplete="current-password" className={input} /></label>
          <label className="block">{s.next}<input name="password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" className={input} /></label>
          <button className={button}>{s.change}</button>
        </form>
      </section>
      <section className={card}>
        <h2 className="mb-2 font-semibold">{s.sessions}</h2>
        <p className="mb-3 text-sm text-slate-600">{s.sessionsHint}</p>
        <form action={signOutOthers}>
          <input type="hidden" name="lang" value={lang} />
          <button className={button}>{s.signOut}</button>
        </form>
      </section>
    </div>
  );
}
