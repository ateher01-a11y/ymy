import { privateMeta } from "@/lib/seo";
import { notFound } from "next/navigation";
import { ForgotForm } from "@/components/auth-forms";
import { getDictionary, hasLocale } from "@/lib/i18n";

export const generateMetadata = privateMeta((d) => d.auth.reset.title);

export default async function ForgotPage({ params }: PageProps<"/[lang]/forgot">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-sm">
      <h1 className="mb-6 text-2xl font-bold">{dict.auth.reset.title}</h1>
      <ForgotForm lang={lang} t={dict.auth} contactsHref={`/${lang}/info/contacts`} />
    </div>
  );
}
