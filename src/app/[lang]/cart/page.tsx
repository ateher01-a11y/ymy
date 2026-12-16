import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "@/lib/i18n";
import { EmptyNote, PageTitle } from "@/components/site/blocks";

export default async function Cart({ params }: PageProps<"/[lang]/cart">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);
  return (
    <div>
      <PageTitle>{dict.site.cart}</PageTitle>
      <EmptyNote dict={dict} next />
    </div>
  );
}
