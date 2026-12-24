import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Oswald, Roboto } from "next/font/google";
import "../globals.css";
import { site } from "@/config/site";
import { SiteHeader } from "@/components/site/header";
import { SiteFooter } from "@/components/site/footer";
import { SupportWidget } from "@/components/site/support-widget";
import { getDictionary, hasLocale, locales, rtlLocales } from "@/lib/i18n";
import { clip, siteBase } from "@/lib/seo";
import { JsonLd } from "@/components/site/json-ld";
import { MetrikaPageviews } from "@/components/site/metrika";
import { METRIKA_ID, METRIKA_SCRIPT } from "@/lib/metrika";
import { organizationLd, websiteLd } from "@/lib/structured-data";

const sans = Roboto({ variable: "--font-sans", subsets: ["latin", "cyrillic"], weight: ["300", "400", "500", "700", "900"] });
/** Condensed caps for ship-name lettering (home tiles, vessel map). */
const hull = Oswald({ variable: "--font-hull-src", subsets: ["latin", "cyrillic"], weight: ["500", "700"] });

export async function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const tagline = site.tagline[lang] ?? site.tagline.en;
  const dict = await getDictionary(lang);
  // No canonical here: each page sets its own (a layout-level canonical would point every page at the home page).
  return {
    description: clip(dict.seo.home.description),
    openGraph: { siteName: site.brand, type: "website", locale: lang },
    metadataBase: new URL(siteBase()),
    title: { default: `${site.brand} — ${tagline}`, template: `%s · ${site.brand}` },
    applicationName: site.brand,
    category: "business",
    formatDetection: { telephone: false },
    // Search console ownership checks, set in the environment: Google, Yandex Webmaster, Bing.
    verification: {
      google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
      yandex: process.env.YANDEX_VERIFICATION || undefined,
      other: process.env.BING_SITE_VERIFICATION ? { "msvalidate.01": process.env.BING_SITE_VERIFICATION } : undefined,
    },
    other: { "llms-txt": `${siteBase()}/llms.txt`, "mcp-server": `${siteBase()}/api/mcp` },
  };
}

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = await getDictionary(lang);

  return (
    <html lang={lang} dir={rtlLocales.has(lang) ? "rtl" : "ltr"} className={`${sans.variable} ${hull.variable} h-full antialiased`}>
      <head>
        <script id="yandex-metrika" dangerouslySetInnerHTML={{ __html: METRIKA_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col bg-white text-slate-900">
        <noscript>
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element -- counter pixel for visitors without scripts */}
            <img src={`https://mc.yandex.ru/watch/${METRIKA_ID}`} style={{ position: "absolute", left: -9999 }} alt="" />
          </div>
        </noscript>
        <MetrikaPageviews />
        <JsonLd data={[organizationLd(lang), websiteLd(lang)]} />
        <SiteHeader lang={lang} dict={dict} />
        <main className="mx-auto w-full max-w-[1150px] flex-1 px-4 py-8">{children}</main>
        <SiteFooter lang={lang} dict={dict} />
        <SupportWidget lang={lang} t={dict.support} />
      </body>
    </html>
  );
}
