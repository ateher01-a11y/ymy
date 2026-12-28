"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { login, register, updateCompany, type FormState } from "@/app/actions/auth";
import { requestPasswordReset, resetPassword, type ResetState } from "@/app/actions/password";
import type { Dictionary } from "@/lib/i18n";

type Auth = Dictionary["auth"];
type Account = Dictionary["account"];

const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none";
const label = "block text-sm font-medium text-slate-700";
const button = "w-full rounded-md bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-60";

function ErrorNote({ state, t }: { state: FormState; t: Auth }) {
  if (!state.error) return null;
  return <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{t.errors[state.error]}</p>;
}

export function RegisterForm({
  lang, t, countries, regSchemes,
}: { lang: string; t: Auth; countries: { code: string; name: string }[]; regSchemes: Record<string, string> }) {
  const [state, action, pending] = useActionState(register, {});
  const next = useSearchParams().get("next") ?? "";
  const f = state.fields ?? {};
  const types = Object.entries(t.types) as [string, string][];
  // The pricing page says who is registering: ?type=CARRIER.
  const type = useSearchParams().get("type") ?? "";

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="next" value={next} />
      <ErrorNote state={state} t={t} />
      <fieldset className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <legend className="px-1 text-sm font-semibold">{t.company}</legend>
        <label className={label}>
          {t.companyName}
          <input name="companyName" required minLength={2} defaultValue={f.companyName} className={input} />
        </label>
        <label className={label}>
          {t.companyType}
          <select name="companyType" required defaultValue={f.companyType ?? (types.some(([v]) => v === type) ? type : "MANUFACTURER")} className={input}>
            {types.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className={label}>
            {t.country}
            <select name="country" required defaultValue={f.country ?? ""} className={input}>
              <option value="" disabled>—</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <label className={label}>
            {t.city}
            <input name="city" defaultValue={f.city} className={input} />
          </label>
        </div>
        <label className={label}>
          {t.regNumber}
          <input name="regNumber" defaultValue={f.regNumber} className={input} />
          <span className="mt-1 block text-xs font-normal text-slate-500">
            {t.regHint}: {Object.entries(regSchemes).slice(0, 6).map(([c, s]) => `${s} (${c})`).join(", ")}
          </span>
        </label>
      </fieldset>

      <fieldset className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <legend className="px-1 text-sm font-semibold">{t.you}</legend>
        <label className={label}>
          {t.name}
          <input name="name" required minLength={2} autoComplete="name" defaultValue={f.name} className={input} />
        </label>
        <label className={label}>
          {t.email}
          <input name="email" type="email" required autoComplete="email" defaultValue={f.email} className={input} />
        </label>
        <label className={label}>
          {t.password}
          <input name="password" type="password" required minLength={8} autoComplete="new-password" className={input} />
          <span className="mt-1 block text-xs font-normal text-slate-500">{t.passwordHint}</span>
        </label>
      </fieldset>

      <p className="text-xs text-slate-500" data-testid="terms-notice">
        {t.termsNotice} <a href={`/${lang}/info/terms`} target="_blank" className="text-blue-700 underline">{t.termsLink}</a> {t.and} <a href={`/${lang}/info/privacy`} target="_blank" className="text-blue-700 underline">{t.privacyLink}</a>.
      </p>
      <button disabled={pending} className={button}>{t.submitRegister}</button>
      <p className="text-center text-sm text-slate-600">
        {t.haveAccount} <Link href={`/${lang}/login`} className="font-medium text-blue-700">{t.submitLogin}</Link>
      </p>
    </form>
  );
}

export function LoginForm({ lang, t }: { lang: string; t: Auth }) {
  const [state, action, pending] = useActionState(login, {});
  const next = useSearchParams().get("next") ?? "";
  return (
    <form action={action} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="next" value={next} />
      <ErrorNote state={state} t={t} />
      <label className={label}>
        {t.email}
        <input name="email" type="email" required autoComplete="email" defaultValue={state.fields?.email} className={input} />
      </label>
      <label className={label}>
        {t.password}
        <input name="password" type="password" required autoComplete="current-password" className={input} />
      </label>
      <p className="-mt-2 text-end text-sm"><Link href={`/${lang}/forgot`} className="text-blue-700 hover:underline" data-testid="forgot-link">{t.reset.forgot}</Link></p>
      <button disabled={pending} className={button}>{t.submitLogin}</button>
      <p className="text-center text-sm text-slate-600">
        {t.noAccount} <Link href={`/${lang}/register${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="font-medium text-blue-700">{t.submitRegister}</Link>
      </p>
    </form>
  );
}

export function CompanyForm({
  lang, t, a, company,
}: {
  lang: string; t: Auth; a: Account;
  company: { id: string; name: string; city: string; regNumber: string; website: string; description: string };
}) {
  const [state, action, pending] = useActionState(updateCompany, {});
  const f = state.fields ?? {};
  const v = (key: keyof typeof company) => f[key] ?? company[key];
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="companyId" value={company.id} />
      <ErrorNote state={state} t={t} />
      <label className={label}>
        {t.companyName}
        <input name="name" required minLength={2} defaultValue={v("name")} className={input} />
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          {t.city}
          <input name="city" defaultValue={v("city")} className={input} />
        </label>
        <label className={label}>
          {t.regNumber}
          <input name="regNumber" defaultValue={v("regNumber")} className={input} />
        </label>
      </div>
      <label className={label}>
        {a.website}
        <input name="website" type="url" placeholder="https://" defaultValue={v("website")} className={input} />
      </label>
      <label className={label}>
        {a.description}
        <textarea name="description" rows={5} defaultValue={v("description")} className={input} />
        <span className="mt-1 block text-xs font-normal text-slate-500">{a.descriptionHint}</span>
      </label>
      <div className="flex items-center gap-3">
        <button disabled={pending} className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-60">
          {a.save}
        </button>
        {state.saved && <span className="text-sm text-emerald-700">✓ {a.saved}</span>}
      </div>
    </form>
  );
}

/** "Forgot password": asks for the e-mail and mails a one-time link. */
export function ForgotForm({ lang, t, contactsHref }: { lang: string; t: Auth; contactsHref: string }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(requestPasswordReset, {});
  const r = t.reset;
  if (state.sent) return <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900" data-testid="forgot-sent">{r.sent.replace("{email}", state.email ?? "")}</p>;
  return (
    <form action={action} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <input type="hidden" name="lang" value={lang} />
      <p className="text-sm text-slate-600">{r.intro}</p>
      {state.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{t.errors.invalid}</p>}
      {state.noMail && <p role="alert" className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="forgot-nomail">{r.noMail} <Link href={contactsHref} className="font-medium text-blue-700 underline">{r.contacts}</Link></p>}
      <label className={label}>
        {t.email}
        <input name="email" type="email" required autoComplete="email" defaultValue={state.email} className={input} />
      </label>
      <button disabled={pending} className={button}>{r.send}</button>
      <p className="text-center text-sm"><Link href={`/${lang}/login`} className="text-blue-700">{r.back}</Link></p>
    </form>
  );
}

/** New password from the link in the e-mail. */
export function ResetForm({ lang, t, token }: { lang: string; t: Auth; token: string }) {
  const [state, action, pending] = useActionState<ResetState, FormData>(resetPassword, {});
  const r = t.reset;
  return (
    <form action={action} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="token" value={token} />
      {state.error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error === "expired" ? <>{r.expired} <Link href={`/${lang}/forgot`} className="font-medium underline">{r.again}</Link></> : state.error === "mismatch" ? r.mismatch : t.passwordHint}
        </p>
      )}
      <label className={label}>
        {r.newPassword}
        <input name="password" type="password" required minLength={8} autoComplete="new-password" className={input} />
        <span className="mt-1 block text-xs font-normal text-slate-500">{t.passwordHint}</span>
      </label>
      <label className={label}>
        {r.repeat}
        <input name="password2" type="password" required minLength={8} autoComplete="new-password" className={input} />
      </label>
      <button disabled={pending} className={button}>{r.save}</button>
    </form>
  );
}
