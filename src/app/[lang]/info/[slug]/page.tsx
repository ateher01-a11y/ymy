import { notFound } from "next/navigation";
import { Suspense } from "react";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { PageTitle } from "@/components/site/blocks";

const slugs = ["about", "contacts", "how", "requisites", "legal", "returns", "blog"] as const;
type Slug = (typeof slugs)[number];

export default function InfoPage({ params }: PageProps<"/[lang]/info/[slug]">) {
  return (
    <Suspense fallback={<div className="h-80" />}>
      <Info params={params} />
    </Suspense>
  );
}

async function Info({ params }: { params: PageProps<"/[lang]/info/[slug]">["params"] }) {
  const { lang, slug } = await params;
  if (!hasLocale(lang) || !(slugs as readonly string[]).includes(slug)) notFound();
  const dict = await getDictionary(lang);
  const page = dict.pages[slug as Slug];
  return (
    <article className="max-w-3xl">
      <PageTitle>{page.title}</PageTitle>
      <div className="space-y-4 text-[17px] leading-7 text-slate-700">
        {page.body.map((p) => <p key={p}>{p}</p>)}
      </div>
    </article>
  );
}
