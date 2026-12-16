import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import type { Dictionary, Locale } from "@/lib/i18n";

const link = "py-2 text-[12px] font-medium text-sky transition hover:text-white";

/** Right side of the dark top bar: sign-in links, or the signed-in company's shortcuts. */
export async function UserMenu({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <>
        <Link href={`/${lang}/login`} className={link}>{dict.site.signIn}</Link>
        <Link href={`/${lang}/register`} className={link}>{dict.site.register}</Link>
      </>
    );
  }
  const company = user.memberships[0]?.company;
  return (
    <>
      {user.isAdmin && <Link href={`/${lang}/admin`} className={link}>{dict.nav.admin}</Link>}
      <Link href={`/${lang}/crm`} className={link}>{dict.nav.crm}</Link>
      <Link href={`/${lang}/account/deals`} className={link}>{dict.nav.deals}</Link>
      <Link href={`/${lang}/account`} className={`${link} max-w-48 truncate text-white`}>{company?.name ?? user.name}</Link>
      <form action={logout}>
        <input type="hidden" name="lang" value={lang} />
        <button className={link}>{dict.site.logout}</button>
      </form>
    </>
  );
}
