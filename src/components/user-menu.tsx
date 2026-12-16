import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import type { Dictionary, Locale } from "@/lib/i18n";

export async function UserMenu({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <>
        <Link href={`/${lang}/login`} className="text-slate-600 hover:text-blue-700">{dict.nav.signIn}</Link>
        <Link href={`/${lang}/register`} className="rounded bg-blue-700 px-3 py-1.5 font-medium text-white hover:bg-blue-800">
          {dict.nav.register}
        </Link>
      </>
    );
  }
  const company = user.memberships[0]?.company;
  return (
    <>
      {user.isAdmin && <Link href={`/${lang}/admin`} className="text-slate-600 hover:text-blue-700">{dict.nav.admin}</Link>}
      <Link href={`/${lang}/crm`} className="text-slate-600 hover:text-blue-700">{dict.nav.crm}</Link>
      <Link href={`/${lang}/account/deals`} className="text-slate-600 hover:text-blue-700">{dict.nav.deals}</Link>
      <Link href={`/${lang}/account`} className="font-medium text-slate-700 hover:text-blue-700">
        {company?.name ?? user.name}
      </Link>
      <form action={logout}>
        <input type="hidden" name="lang" value={lang} />
        <button className="text-slate-500 hover:text-blue-700">{dict.auth.logout}</button>
      </form>
    </>
  );
}
