import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Roboto } from "next/font/google";
import "../globals.css";
import { site } from "@/config/site";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { getDictionary, hasLocale, locales, rtlLocales } from "@/lib/i18n";

const sans = Roboto({ variable: "--font-sans", subsets: ["latin", "cyrillic"], weight: ["300", "400", "500", "700", "900"] });

export async function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const tagline = hasLocale(lang) ? site.tagline[lang] : site.tagline.en;
  return { title: { default: `${site.brand} — ${tagline}`, template: `%s · ${site.brand}` }, description: tagline };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <html lang={lang} dir={rtlLocales.has(lang) ? "rtl" : "ltr"} className={`${sans.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col bg-white text-slate-900">
        <SiteHeader lang={lang} dict={dict} />
        <main className="mx-auto w-full max-w-[1150px] flex-1 px-4 py-8">{children}</main>
        <SiteFooter lang={lang} dict={dict} />
      </body>
    </html>
  );
}
