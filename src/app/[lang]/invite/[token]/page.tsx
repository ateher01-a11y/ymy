import { privateMeta } from "@/lib/seo";
import { createHash } from "node:crypto";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { AcceptForm } from "@/components/team-forms";
import { db } from "@/lib/db";
import { getDictionary, hasLocale } from "@/lib/i18n";

export const generateMetadata = privateMeta((d) => d.team.acceptTitle);

export default function InvitePage({ params }: PageProps<"/[lang]/invite/[token]">) {
  return (
    <div className="mx-auto max-w-md">
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Invite params={params} />
      </Suspense>
    </div>
  );
}

async function Invite({ params }: { params: PageProps<"/[lang]/invite/[token]">["params"] }) {
  await connection();
  const { lang, token } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const inv = await db.invitation.findUnique({ where: { tokenHash: createHash("sha256").update(token).digest("hex") }, include: { company: true } });
  const t = dict.team;
  if (!inv || inv.acceptedAt || inv.expiresAt < new Date()) {
    return <p className="rounded-lg bg-white p-6 text-slate-600">{t.acceptErrors[!inv || inv.acceptedAt ? "invalid" : "expired"]}</p>;
  }
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-6">
      <h1 className="text-xl font-bold">{t.acceptTitle}: {inv.company.name}</h1>
      <p className="mb-4 mt-1 text-sm text-slate-600">{t.acceptFor} {inv.email}</p>
      <AcceptForm lang={lang} token={token} t={t} a={dict.auth} />
    </div>
  );
}
