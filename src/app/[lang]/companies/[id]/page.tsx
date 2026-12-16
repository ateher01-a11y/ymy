import { Suspense } from "react";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { ProductCard, VerifiedBadge } from "@/components/cards";
import { db } from "@/lib/db";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { countryName } from "@/lib/money";

// The company id is only known at request time, so the whole page streams inside <Suspense>.
export default function CompanyPage({ params }: PageProps<"/[lang]/companies/[id]">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
      <Company params={params} />
    </Suspense>
  );
}

async function Company({ params }: { params: PageProps<"/[lang]/companies/[id]">["params"] }) {
  await connection();
  const { lang, id } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const c = await db.company.findUnique({
    where: { id },
    include: {
      products: { where: { published: true }, include: { company: true, category: true, priceTiers: { orderBy: { minQty: "asc" } } } },
      reviewsGot: { where: { hidden: false }, include: { author: true }, orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
  if (!c || c.blocked) notFound();
  const about = t(c.description, lang);

  return (
    <div className="space-y-8">
      <header className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{c.name}</h1>
          {c.verified && <VerifiedBadge label={dict.account.verified} />}
        </div>
        <div className="mt-1 text-slate-600">
          {dict.auth.types[c.type]} · {[c.city, countryName(c.country, lang)].filter(Boolean).join(", ")}
        </div>
        <div className="mt-3 flex flex-wrap gap-6 text-sm text-slate-600">
          <span>{dict.account.rating}: {c.rating ? Number(c.rating).toFixed(1) : dict.account.noRating}</span>
          <span>{dict.account.deals}: {c.dealsDone}</span>
          {c.website && <a href={c.website} rel="nofollow noopener" target="_blank" className="text-blue-700">{c.website}</a>}
        </div>
        {about && <p className="mt-4 whitespace-pre-line text-slate-700">{about}</p>}
      </header>
      <section>
        <h2 className="mb-4 text-xl font-bold">{dict.reviews.title}</h2>
        {c.reviewsGot.length === 0 ? (
          <p className="text-sm text-slate-500">{dict.reviews.none}</p>
        ) : (
          <div className="space-y-3">
            {c.reviewsGot.map((r) => (
              <div key={r.id} className="rounded-lg border border-slate-200 bg-white p-4 text-sm">
                <div><span className="text-amber-500">{"★".repeat(r.score)}{"☆".repeat(5 - r.score)}</span> · {dict.reviews.from} {r.author.name} · {new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(r.createdAt)}</div>
                {r.comment && <p className="mt-1 text-slate-700">{r.comment}</p>}
              </div>
            ))}
          </div>
        )}
      </section>
      {c.products.length > 0 && (
        <section>
          <h2 className="mb-4 text-xl font-bold">{dict.account.products}</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {c.products.map((p) => <ProductCard key={p.id} p={p} lang={lang} dict={dict} />)}
          </div>
        </section>
      )}
    </div>
  );
}
