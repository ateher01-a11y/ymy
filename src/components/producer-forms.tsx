"use client";

import { useActionState } from "react";
import { confirmClaim, confirmRemoval, requestClaim, requestRemoval, type ClaimState } from "@/app/actions/producers";
import type { Dictionary } from "@/lib/i18n";

type T = Dictionary["producers"];

const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-600 focus:outline-none";
const label = "block text-sm font-medium text-slate-700";
const button = "w-full rounded-md bg-blue-700 px-4 py-2.5 font-semibold text-white hover:bg-blue-800 disabled:opacity-60";
const ok = "rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-900";

function Errors({ state, t }: { state: ClaimState; t: T }) {
  if (!state.error) return null;
  return <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{t.errors[state.error]}</p>;
}

/** "This is my company": contact person and an e-mail, preferably on the company's domain. */
export function ClaimForm({ lang, slug, domain, t, defaults }: { lang: string; slug: string; domain: string | null; t: T; defaults?: { name: string; email: string } }) {
  const [state, action, pending] = useActionState<ClaimState, FormData>(requestClaim, {});
  if (state.sent) return <p role="status" className={ok} data-testid="claim-sent">{t.claimSent.replace("{email}", state.email ?? "")}</p>;
  if (state.review) return <p role="status" className={ok} data-testid="claim-review">{t.claimReview.replace("{email}", state.email ?? "")}</p>;
  const f = state.fields ?? {};
  return (
    <form action={action} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="slug" value={slug} />
      <Errors state={state} t={t} />
      <label className={label}>
        {t.yourName}
        <input name="name" required minLength={2} maxLength={120} autoComplete="name" defaultValue={f.name ?? defaults?.name} className={input} />
      </label>
      <label className={label}>
        {t.position}
        <input name="position" maxLength={120} autoComplete="organization-title" defaultValue={f.position} className={input} />
      </label>
      <label className={label}>
        {t.workEmail}
        <input name="email" type="email" required autoComplete="email" defaultValue={f.email ?? defaults?.email} placeholder={domain ? `name@${domain}` : undefined} className={input} />
        <span className="mt-1 block text-xs font-normal text-slate-500">{t.workEmailHint.replace("{domain}", domain ?? "—")}</span>
      </label>
      <label className={label}>
        {t.phone}
        <input name="phone" type="tel" maxLength={40} autoComplete="tel" defaultValue={f.phone} className={input} />
      </label>
      <label className={label}>
        {t.message}
        <textarea name="message" rows={3} maxLength={2000} defaultValue={f.message} className={input} />
      </label>
      <button disabled={pending} className={button} data-testid="claim-submit">{t.claimSubmit}</button>
      <p className="text-xs text-slate-500">{t.claimFree}</p>
    </form>
  );
}

/** Link from the claim e-mail: set a password (new account) and take over the page. */
export function ConfirmClaimForm({ lang, token, t, needPassword, email }: { lang: string; token: string; t: T; needPassword: boolean; email: string }) {
  const [state, action, pending] = useActionState<ClaimState, FormData>(confirmClaim, {});
  return (
    <form action={action} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="token" value={token} />
      <Errors state={state} t={t} />
      <p className="text-sm text-slate-600">{t.confirmText.replace("{email}", email)}</p>
      {needPassword && (
        <label className={label}>
          {t.password}
          <input name="password" type="password" required minLength={8} autoComplete="new-password" className={input} />
          <span className="mt-1 block text-xs font-normal text-slate-500">{t.passwordHint}</span>
        </label>
      )}
      <button disabled={pending} className={button} data-testid="confirm-claim">{t.confirmCta}</button>
    </form>
  );
}

/** "Remove this page": one button from the letter's link, otherwise an e-mail to confirm. */
export function RemoveForm({ lang, slug, letterKey, t }: { lang: string; slug: string; letterKey?: string; t: T }) {
  const [state, action, pending] = useActionState<ClaimState, FormData>(requestRemoval, {});
  if (state.done) return <p role="status" className={ok} data-testid="remove-done">{t.removeDone}</p>;
  if (state.sent) return <p role="status" className={ok}>{t.removeSent.replace("{email}", state.email ?? "")}</p>;
  if (state.review) return <p role="status" className={ok} data-testid="remove-review">{t.removeReview}</p>;
  return (
    <form action={action} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="slug" value={slug} />
      {letterKey && <input type="hidden" name="k" value={letterKey} />}
      <Errors state={state} t={t} />
      {!letterKey && (
        <label className={label}>
          {t.workEmail}
          <input name="email" type="email" required autoComplete="email" className={input} />
        </label>
      )}
      <label className={label}>
        {t.reason}
        <textarea name="message" rows={3} maxLength={2000} className={input} />
      </label>
      <button disabled={pending} className="w-full rounded-md bg-red-700 px-4 py-2.5 font-semibold text-white hover:bg-red-800 disabled:opacity-60" data-testid="remove-submit">{t.removeCta}</button>
    </form>
  );
}

export function ConfirmRemovalForm({ lang, token, t }: { lang: string; token: string; t: T }) {
  const [state, action, pending] = useActionState<ClaimState, FormData>(confirmRemoval, {});
  if (state.done) return <p role="status" className={ok}>{t.removeDone}</p>;
  return (
    <form action={action} className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="token" value={token} />
      <Errors state={state} t={t} />
      <button disabled={pending} className="w-full rounded-md bg-red-700 px-4 py-2.5 font-semibold text-white disabled:opacity-60">{t.removeCta}</button>
    </form>
  );
}
