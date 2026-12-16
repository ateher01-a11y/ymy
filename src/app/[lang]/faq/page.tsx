import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { Faq, PageTitle } from "@/components/site/blocks";

export default async function FaqPage({ params }: PageProps<"/[lang]/faq">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.site.faqTitle}</PageTitle>
      <Faq items={dict.site.faqItems} />
    </div>
  );
}
