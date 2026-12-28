import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { notFound, permanentRedirect } from "next/navigation";
import { ClaimForm } from "@/components/producer-forms";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { privateMeta } from "@/lib/seo";
import { urlKey } from "@/lib/slug";

export const generateMetadata = privateMeta((d) => d.producers.claimTitle);

export default function ClaimPage({ params }: PageProps<"/[lang]/producers/[slug]/claim">) {
  return (
    <div className="mx-auto max-w-lg">
      <Suspense fallback={<div className="h-96 animate-pulse bg-slate-100" />}><Claim params={params} /></Suspense>
    </div>
  );
}

async function Claim({ params }: { params: PageProps<"/[lang]/producers/[slug]/claim">["params"] }) {
  await connection();
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const [dict, p, user] = await Promise.all([getDictionary(lang), db.producer.findUnique({ where: { slug }, include: { company: { select: { id: true, slug: true } } } }), getCurrentUser()]);
  if (!p || p.hidden) notFound();
  if (p.company) permanentRedirect(`/${lang}/companies/${urlKey(p.company)}`);
  const t = dict.producers;
  return (
    <>
      <Link href={`/${lang}/producers/${p.slug}`} className="text-sm text-muted hover:text-brand">← {p.name}</Link>
      <h1 className="mb-2 mt-2 text-2xl font-bold">{t.claimHeading.replace("{name}", p.name)}</h1>
      <p className="mb-6 text-sm text-slate-600">{t.claimIntro.replace("{domain}", p.domain ?? "—")}</p>
      <ClaimForm lang={lang} slug={p.slug} domain={p.domain} t={t} defaults={user ? { name: user.name ?? "", email: user.email } : undefined} />
    </>
  );
}
