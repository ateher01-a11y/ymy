import Link from "next/link";
import { logout } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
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
  const unread = company ? await db.notification.count({ where: { companyId: company.id, readAt: null } }) : 0;
  return (
    <>
      {company && (
        <Link href={`/${lang}/account/notifications`} className={link} data-testid="bell" aria-label={dict.notifications.title}>
          🔔{unread > 0 && <span className="ms-1 rounded-full bg-ymyred px-1.5 text-[10px] text-white">{unread > 99 ? "99+" : unread}</span>}
        </Link>
      )}
      {user.isAdmin && <Link href={`/${lang}/admin`} className={link}>{dict.nav.admin}</Link>}
      <Link href={`/${lang}/crm`} className={link}>{dict.nav.crm}</Link>
      <Link href={`/${lang}/account/deals`} className={link}>{dict.nav.deals}</Link>
      {/* ym-hide-content: Metrika's Webvisor masks the name */}
      <Link href={`/${lang}/account`} className={`${link} ym-hide-content max-w-28 truncate text-white sm:max-w-48`}>{company?.name ?? user.name}</Link>
      <form action={logout}>
        <input type="hidden" name="lang" value={lang} />
        <button className={link}>{dict.site.logout}</button>
      </form>
    </>
  );
}
