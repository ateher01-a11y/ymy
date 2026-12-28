import { createHash } from "node:crypto";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ConfirmClaimForm, ConfirmRemovalForm } from "@/components/producer-forms";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, type Locale } from "@/lib/i18n";
import { privateMeta } from "@/lib/seo";

export const generateMetadata = privateMeta((d) => d.producers.confirmTitle);

/** The link from a claim or removal e-mail. Nothing changes on opening it (mail scanners open links): a button does it. */
export default async function ConfirmPage({ params, searchParams }: PageProps<"/[lang]/producers/confirm">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    <div className="mx-auto max-w-lg">
      <Suspense fallback={<div className="h-64 animate-pulse bg-slate-100" />}><Confirm lang={lang} searchParams={searchParams} /></Suspense>
    </div>
  );
}

async function Confirm({ lang, searchParams }: { lang: Locale; searchParams: PageProps<"/[lang]/producers/confirm">["searchParams"] }) {
  await connection();
  const sp = await searchParams;
  const token = typeof sp.token === "string" ? sp.token.slice(0, 100) : "";
  const t = (await getDictionary(lang)).producers;
  const claim = token ? await db.producerClaim.findUnique({ where: { tokenHash: createHash("sha256").update(token).digest("hex") }, include: { producer: true } }) : null;
  if (!claim || claim.status !== "pending" || (claim.expiresAt && claim.expiresAt < new Date())) {
    return (<><h1 className="mb-4 text-2xl font-bold">{t.confirmTitle}</h1><p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{t.errors.expired}</p></>);
  }
  if (claim.kind === "remove") {
    return (<><h1 className="mb-4 text-2xl font-bold">{t.removeHeading.replace("{name}", claim.producer.name)}</h1><ConfirmRemovalForm lang={lang} token={token} t={t} /></>);
  }
  const user = await db.user.findUnique({ where: { email: claim.email }, select: { passwordHash: true, emailVerifiedAt: true } });
  return (
    <>
      <h1 className="mb-4 text-2xl font-bold">{t.claimHeading.replace("{name}", claim.producer.name)}</h1>
      <ConfirmClaimForm lang={lang} token={token} t={t} needPassword={!user?.passwordHash || !user.emailVerifiedAt} email={claim.email} />
    </>
  );
}
