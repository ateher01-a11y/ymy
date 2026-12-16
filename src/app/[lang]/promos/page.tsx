import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { EmptyNote, PageTitle } from "@/components/site/blocks";

export default async function Promos({ params }: PageProps<"/[lang]/promos">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.site.menu.promos}</PageTitle>
      <EmptyNote dict={dict} next />
    </div>
  );
}
