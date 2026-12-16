import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Geist } from "next/font/google";
import "../globals.css";
import { site } from "@/config/site";
import { Suspense } from "react";
import { UserMenu } from "@/components/user-menu";
import { getDictionary, hasLocale, localeNames, locales, rtlLocales } from "@/lib/i18n";

const sans = Geist({ variable: "--font-sans", subsets: ["latin", "cyrillic"] });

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
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-6xl items-center gap-6 px-4 py-3">
            <Link href={`/${lang}`} className="text-xl font-bold tracking-tight text-blue-700">
              {site.brand}
            </Link>
            <nav className="flex gap-5 text-sm font-medium text-slate-700">
              <Link href={`/${lang}/catalog`} className="hover:text-blue-700">{dict.nav.catalog}</Link>
              <Link href={`/${lang}/rfq`} className="hover:text-blue-700">{dict.nav.rfq}</Link>
              <Link href={`/${lang}/logistics`} className="hover:text-blue-700">{dict.nav.logistics}</Link>
            </nav>
            <div className="ms-auto flex items-center gap-3 text-sm">
              <details className="relative">
                <summary className="cursor-pointer list-none rounded border border-slate-300 px-2 py-1 text-slate-600 hover:bg-slate-100">
                  🌐 {localeNames[lang]}
                </summary>
                <ul className="absolute end-0 z-10 mt-1 w-40 rounded-md border border-slate-200 bg-white py-1 shadow-lg">
                  {locales.map((l) => (
                    <li key={l}>
                      <Link href={`/${l}`} lang={l} className={`block px-3 py-1.5 hover:bg-slate-100 ${l === lang ? "font-semibold text-blue-700" : ""}`}>
                        {localeNames[l]}
                      </Link>
                    </li>
                  ))}
                </ul>
              </details>
              <Suspense fallback={<span className="inline-block h-8 w-40" />}>
                <UserMenu lang={lang} dict={dict} />
              </Suspense>
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8">{children}</main>
        <footer className="border-t border-slate-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-6 text-xs text-slate-500">
            © {site.brand} · {site.tagline[lang]} · {dict.footer.demo}
            {" · "}
            <Link href={`/${lang}/developers`} className="hover:text-blue-700">{dict.footer.api}</Link>
          </div>
        </footer>
      </body>
    </html>
  );
}
