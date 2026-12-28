import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RefNav } from "@/components/site/ref-nav";
import { INCOTERMS } from "@/data/incoterms";
import { getDictionary, hasLocale, pageCopy } from "@/lib/i18n";
import { pageMeta } from "@/lib/seo";
import { JsonLd } from "@/components/site/json-ld";
import { termSetLd } from "@/lib/structured-data";

export async function generateMetadata({ params }: PageProps<"/[lang]/incoterms">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const r = (await getDictionary(lang)).bx.ref;
  const copy = await pageCopy(lang, "incoterms");
  return pageMeta({ lang, path: "/incoterms", title: copy.title ?? r.incotermsTitle, description: copy.description ?? r.incotermsIntro });
}

export default async function IncotermsPage({ params }: PageProps<"/[lang]/incoterms">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  const r = dict.bx.ref;
  const copy = await pageCopy(lang, "incoterms");
  const who = (x: "buyer" | "seller") => (x === "seller" ? <span className="text-brand">{r.sellerShort}</span> : <span className="text-amber-700">{r.buyerShort}</span>);
  const txt = (x: (typeof INCOTERMS)[number]) => (lang === "ru" ? x.ru : x.en);
  return (
    <div className="space-y-6">
      <RefNav lang={lang} dict={dict} trail={[{ label: r.incotermsTitle }]} />
      <JsonLd data={termSetLd("/incoterms", lang, r.incotermsTitle, INCOTERMS.map((x) => ({ code: x.code, name: txt(x)[0], description: txt(x)[2], url: `/${lang}/incoterms#${x.code}` })))} />
      <div>
        <h1 className="text-2xl font-bold text-navy">{copy.h1 ?? r.incotermsTitle}</h1>
        <p className="mt-1 max-w-3xl text-slate-600">{copy.intro ?? r.incotermsIntro}</p>
      </div>
      <div className="overflow-x-auto border border-line bg-white" data-testid="incoterms-table">
        <table className="w-full text-sm">
          <thead className="bg-tile-light text-xs text-muted"><tr><th className="p-2 text-start">{r.rule}</th><th className="p-2 text-start">{r.transport}</th><th className="p-2 text-start">{r.exportClear}</th><th className="p-2 text-start">{r.carriage}</th><th className="p-2 text-start">{r.insurance}</th><th className="p-2 text-start">{r.importClear}</th><th className="p-2 text-start">{r.risk}</th></tr></thead>
          <tbody>{INCOTERMS.map((x) => (
            <tr key={x.code} className="border-t border-line align-top">
              <td className="p-2"><a href={`#${x.code}`} className="font-mono font-bold text-navy">{x.code}</a><div className="text-xs text-muted">{txt(x)[0]}</div></td>
              <td className="p-2">{x.any ? r.anyMode : r.seaOnly}</td>
              <td className="p-2">{who(x.exportClear)}</td>
              <td className="p-2">{who(x.carriage)}</td>
              <td className="p-2">{x.code === "CIF" || x.code === "CIP" ? who("seller") : r.optional}</td>
              <td className="p-2">{who(x.importClear)}</td>
              <td className="p-2 text-xs">{txt(x)[1]}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {INCOTERMS.map((x) => (
          <section key={x.code} id={x.code} className="scroll-mt-4 border border-line bg-white p-5">
            <h2 className="font-semibold"><span className="font-mono text-brand">{x.code}</span> · {txt(x)[0]}</h2>
            <p className="mt-1 text-sm text-slate-700">{txt(x)[2]}</p>
            <p className="mt-2 text-xs text-muted">{r.risk}: {txt(x)[1]}</p>
            <Link href={`/${lang}/catalog?incoterm=${x.code}`} className="mt-2 inline-block text-sm text-brand hover:underline">{r.goodsOn.replace("{code}", x.code)} →</Link>
          </section>
        ))}
      </div>
      <p className="text-xs text-muted">{r.incotermsNote}</p>
    </div>
  );
}
