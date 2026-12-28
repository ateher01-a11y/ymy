import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { Co2Calc, ContainerCalc, CustomsCalc, DemurrageCalc, UnitCalc, VolumeCalc } from "@/components/tools";
import { getDictionary, hasLocale, pageCopy } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/tools">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const t = (await getDictionary(lang)).bx.tools;
  const copy = await pageCopy(lang, "tools");
  return pageMeta({ lang, path: "/tools", title: copy.title ?? t.title, description: copy.description ?? t.intro });
}

export default async function ToolsPage({ params }: PageProps<"/[lang]/tools">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const t = dict.bx.tools;
  const copy = await pageCopy(lang, "tools");
  const modes: Record<string, string> = { ...dict.bx.track.modes };
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ label: t.title }]} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{copy.h1 ?? t.title}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{copy.intro ?? t.intro}</p>
        <p className="mt-2 flex flex-wrap gap-3 text-sm">
          <Link href={`/${lang}/freight`} className="text-brand hover:underline">{t.freightLink} →</Link>
          <Link href={`/${lang}/insurance`} className="text-brand hover:underline">{dict.bx.insurance.title} →</Link>
          <Link href={`/${lang}/catalog?calc=1`} className="text-brand hover:underline">{t.landedLink} →</Link>
          <Link href={`/${lang}/export`} className="text-brand hover:underline">{dict.bx.export.menu} →</Link>
          <Link href={`/${lang}/hs`} className="text-brand hover:underline">{dict.bx.ref.hsTitle} →</Link>
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ContainerCalc t={t} lang={lang} />
        <VolumeCalc t={t} lang={lang} />
        <CustomsCalc t={t} lang={lang} />
        <DemurrageCalc t={t} lang={lang} />
        <Co2Calc t={t} lang={lang} modes={modes} />
        <UnitCalc t={t} lang={lang} />
      </div>
      <p className="text-xs text-muted">{t.disclaimer}</p>
    </div>
  );
}
