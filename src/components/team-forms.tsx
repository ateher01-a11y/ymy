"use client";

import { useActionState } from "react";
import { acceptInvite, inviteMember } from "@/app/actions/crm";
import type { Dictionary } from "@/lib/i18n";

const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";

export function InviteForm({ lang, t, roles }: { lang: string; t: Dictionary["team"]; roles: Dictionary["account"]["roles"] }) {
  const [state, action, pending] = useActionState(inviteMember, {});
  const full = state.link && typeof window !== "undefined" ? `${window.location.origin}${state.link}` : state.link;
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="lang" value={lang} />
      {state.error && <p className="rounded bg-red-50 px-3 py-2 text-red-700">{t.errors[state.error]}</p>}
      {full && (
        <div className="rounded bg-emerald-50 p-3 text-emerald-800">
          {t.link}
          <input readOnly value={full} className={`${input} font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}
      <label className="block">{t.email}<input name="email" type="email" required className={input} /></label>
      <label className="block">{t.role}
        <select name="role" defaultValue="member" className={input}>
          <option value="member">{roles.member}</option>
          <option value="admin">{roles.admin}</option>
        </select>
      </label>
      <button disabled={pending} className="rounded-md bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60">{t.send}</button>
    </form>
  );
}

export function AcceptForm({ lang, token, t, a }: { lang: string; token: string; t: Dictionary["team"]; a: Dictionary["auth"] }) {
  const [state, action, pending] = useActionState(acceptInvite, {});
  return (
    <form action={action} className="space-y-3 text-sm">
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="token" value={token} />
      {state.error && <p className="rounded bg-red-50 px-3 py-2 text-red-700">{t.acceptErrors[state.error]}</p>}
      <label className="block">{a.name}<input name="name" required minLength={2} className={input} /></label>
      <label className="block">{a.password}<input name="password" type="password" required minLength={8} className={input} /><span className="text-xs text-slate-500">{a.passwordHint}</span></label>
      <button disabled={pending} className="w-full rounded-md bg-blue-700 px-4 py-2.5 font-semibold text-white disabled:opacity-60">{t.accept}</button>
    </form>
  );
}
