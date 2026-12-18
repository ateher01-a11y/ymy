import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { requireCompany } from "@/lib/seller";

export async function generateMetadata({ params }: PageProps<"/[lang]/messages">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const dict = await getDictionary(lang);
  return { title: dict.bx.chat.title, robots: { index: false } };
}

/** All conversations of the company: about goods, tenders, transport offers, deals and freight competitions. */
export default async function MessagesPage({ params }: PageProps<"/[lang]/messages">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="mb-6 text-[30px] leading-tight text-black">{dict.bx.chat.title}</h1>
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}>
        <List lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function List({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company } = await requireCompany(lang);
  const c = dict.bx.chat;
  const convs = await db.conversation.findMany({
    where: { members: { some: { companyId: company.id } } },
    include: { members: { include: { company: true } }, messages: { orderBy: { createdAt: "desc" }, take: 1 } },
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  const when = new Intl.DateTimeFormat(lang, { dateStyle: "short", timeStyle: "short" });
  if (!convs.length) return <p className="text-sm text-muted" data-testid="chat-empty">{c.empty}</p>;
  return (
    <ul className="divide-y divide-line border border-line" data-testid="chat-list">
      {convs.map((cv) => {
        const mine = cv.members.find((m) => m.companyId === company.id);
        const other = cv.members.filter((m) => m.companyId !== company.id).map((m) => m.company.name).join(", ");
        const last = cv.messages[0];
        const unread = !!last && last.companyId !== company.id && (!mine?.lastReadAt || last.createdAt > mine.lastReadAt);
        return (
          <li key={cv.id}>
            <Link href={`/${lang}/messages/${cv.id}`} className={`block px-4 py-3 hover:bg-tile-light ${unread ? "bg-blue-50" : ""}`}>
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span className="font-semibold text-navy">{other}</span>
                <span className="text-xs text-muted">{when.format(cv.updatedAt)}</span>
              </div>
              <div className="text-xs text-muted">{cv.contextType ? `${c.about[cv.contextType as keyof typeof c.about] ?? ""}: ` : ""}{cv.subject}</div>
              {last && <div className={`mt-1 truncate text-sm ${unread ? "font-semibold" : "text-slate-600"}`}>{last.body}</div>}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
