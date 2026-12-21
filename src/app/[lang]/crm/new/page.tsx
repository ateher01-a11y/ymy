import { privateMeta } from "@/lib/seo";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createContact } from "@/app/actions/crm";
import { CrmNav } from "@/components/crm-ui";
import { getDictionary, hasLocale, type Dictionary, type Locale } from "@/lib/i18n";
import { formOptions, requireCompany } from "@/lib/seller";

export const generateMetadata = privateMeta((d) => d.crm.add);

export default async function NewContactPage({ params }: PageProps<"/[lang]/crm/new">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <h1 className="text-2xl font-bold">{dict.crm.add}</h1>
      <div className="mt-4"><CrmNav lang={lang} c={dict.crm} active="new" /></div>
      <Suspense fallback={<div className="h-64 animate-pulse rounded-lg bg-slate-200" />}>
        <Form lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}

async function Form({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { company } = await requireCompany(lang);
  const { countries } = await formOptions(lang);
  const c = dict.crm;
  const input = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";
  return (
    <form action={createContact} className="grid max-w-2xl gap-4 rounded-lg border border-slate-200 bg-white p-6 sm:grid-cols-2">
      <input type="hidden" name="lang" value={lang} />
      <label className="text-sm sm:col-span-2">{c.name}<input name="name" required minLength={2} className={input} /></label>
      <label className="text-sm">{c.country}
        <select name="country" defaultValue={company.country} className={input}>{countries.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}</select>
      </label>
      <label className="text-sm">{c.contactPerson}<input name="contactPerson" className={input} /></label>
      <label className="text-sm">{c.email}<input name="email" type="email" className={input} /></label>
      <label className="text-sm">{c.phone}<input name="phone" className={input} /></label>
      <label className="text-sm sm:col-span-2">{c.tags}<input name="tags" className={input} /></label>
      <button className="w-fit rounded-md bg-blue-700 px-5 py-2.5 font-semibold text-white">{c.save}</button>
    </form>
  );
}
