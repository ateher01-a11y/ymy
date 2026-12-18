import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { markNotificationsRead } from "@/app/actions/notifications";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany } from "@/lib/seller";

/** The company's notices: new offers, awards, deal stages, payments, bookings. */
export default async function NotificationsPage({ params }: PageProps<"/[lang]/account/notifications">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="mb-6 text-[30px] leading-tight text-black">{dict.notifications.title}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
        <List lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company } = await requireCompany(lang);
  const items = await db.notification.findMany({ where: { companyId: company.id }, orderBy: { createdAt: "desc" }, take: 100 });
  const n = dict.notifications;
  const when = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" });
  const status = (v: unknown) => {
    const s = String(v ?? "");
    return dict.deal.status[s as keyof typeof dict.deal.status] ?? dict.deal.paymentStatus[s as keyof typeof dict.deal.paymentStatus] ?? dict.offerPage.status[s as keyof typeof dict.offerPage.status] ?? s;
  };
  return (
    <div className="space-y-3" data-testid="notifications">
      {items.some((i) => !i.readAt) && (
        <form action={markNotificationsRead}>
          <button className="text-sm text-brand hover:underline">{n.markRead}</button>
        </form>
      )}
      {items.length === 0 && <p className="text-sm text-muted">{n.empty}</p>}
      {items.map((i) => {
        const data = (i.data ?? {}) as Record<string, unknown>;
        const text = (n.events[i.event as keyof typeof n.events] ?? i.event).replace("{status}", status(data.status)).replace("{from}", String(data.from ?? ""));
        const body = (
          <div className={`border px-4 py-3 text-sm ${i.readAt ? "border-line bg-white" : "border-brand bg-tile-light"}`}>
            <div className="text-xs text-muted">{when.format(i.createdAt)}</div>
            <div>{text}</div>
          </div>
        );
        return i.link ? <Link key={i.id} href={`/${lang}${i.link}`} className="block hover:opacity-90">{body}</Link> : <div key={i.id}>{body}</div>;
      })}
    </div>
  );
}
