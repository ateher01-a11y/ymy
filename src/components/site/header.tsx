import Link from "next/link";
import { Suspense } from "react";
import { UserMenu } from "@/components/user-menu";
import { Logo } from "@/components/site/logo";
import { RegionPicker } from "@/components/site/landed";
import { CurrencyPicker } from "@/components/site/fx";
import { categoryChildren, goodsTree, productCounts } from "@/lib/goods";
import { getCounts } from "@/lib/cart";
import { getCurrentUser } from "@/lib/auth";
import { unreadCount } from "@/lib/chat";
import { localeNames, locales, t, type Dictionary, type Locale } from "@/lib/i18n";

/** Header of the old YMY.ru: dark top bar, logo + search + favorites/cart, dark menu bar with the catalog dropdown. */
export function SiteHeader({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const s = dict.site;
  const top = [
    [`/${lang}/info/about`, s.about],
    [`/${lang}/faq`, s.faq],
    [`/${lang}/info/contacts`, s.contacts],
  ] as const;
  const menu = [
    [`/${lang}/promos`, s.menu.promos],
    [`/${lang}/brands`, s.menu.brands],
    [`/${lang}/novelties`, s.menu.novelties],
    [`/${lang}/suppliers`, s.menu.suppliers],
    [`/${lang}/account/deals`, s.menu.orders],
    [`/${lang}/logistics`, s.menu.logistics],
  ] as const;
  /** Shown in the "More" drop-down on desktop, inline in the scrolling bar on phones. */
  const more = [
    [`/${lang}/producers`, dict.producers.title],
    [`/${lang}/freight/tenders`, dict.bx.ft.menu],
    [`/${lang}/track`, dict.bx.track.menu],
    [`/${lang}/exchanges`, s.menu.exchanges],
    [`/${lang}/assistant`, `✨ ${dict.assistant.menu}`],
  ] as const;

  return (
    <header className="relative z-30 print:hidden">
      {/* Top bar */}
      <div className="bg-navy text-white">
        <div className="mx-auto flex max-w-[1150px] flex-wrap items-center gap-x-4 gap-y-0 px-4 md:gap-x-8">
          <Suspense fallback={<span className="py-2 text-[12px]">{s.region}: <span className="border-b border-dashed">{s.worldwide}</span></span>}>
            <RegionPicker lang={lang} dict={dict} />
          </Suspense>
          <Suspense fallback={null}>
            <CurrencyPicker lang={lang} dict={dict} />
          </Suspense>
          <nav className="hidden gap-7 md:flex">
            {top.map(([href, label]) => (
              <Link key={href} href={href} className="py-2 text-[12px] font-medium hover:underline">{label}</Link>
            ))}
          </nav>
          <div className="ms-auto flex min-w-0 flex-wrap items-center justify-end gap-x-4 gap-y-0 md:gap-x-6">
            <Suspense fallback={<span className="inline-block h-8 w-32" />}>
              <UserMenu lang={lang} dict={dict} />
            </Suspense>
            <details className="relative">
              <summary className="cursor-pointer list-none py-2 text-[12px] font-medium text-white">🌐 {localeNames[lang]} ▾</summary>
              <ul className="absolute end-0 z-40 mt-1 w-40 border border-line bg-white py-1 text-slate-800 shadow-lg">
                {locales.map((l) => (
                  <li key={l}>
                    <Link href={`/${l}`} lang={l} className={`block px-3 py-1.5 text-sm hover:bg-tile-light ${l === lang ? "font-semibold text-brand" : ""}`}>
                      {localeNames[l]}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </div>
      </div>

      {/* Logo, search, favorites, cart */}
      <div className="bg-white">
        <div className="mx-auto flex max-w-[1150px] flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 md:gap-6 md:py-5">
          <Logo href={`/${lang}`} tagline={s.brandTagline} compact />
          <form action={`/${lang}/search`} className="relative order-3 flex w-full md:order-none md:w-auto md:flex-1 md:max-w-[520px]">
            <img src="/img/lupa.png" alt="" className="pointer-events-none absolute start-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2" />
            <input
              name="q"
              type="search"
              placeholder={s.searchPlaceholder}
              className="w-full border border-blue-300 bg-[#EDEFF4] py-3 pe-36 ps-11 text-sm outline-none focus:border-brand"
            />
            <select name="t" aria-label={s.scope.all} className="absolute end-0 top-0 h-full border-s border-blue-300 bg-transparent px-3 text-sm text-muted outline-none">
              {(["all", "catalog", "rfq", "logistics", "suppliers"] as const).map((k) => (
                <option key={k} value={k}>{s.scope[k]}</option>
              ))}
            </select>
          </form>
          <div className="ms-auto flex items-center gap-4 md:gap-5">
            <Suspense fallback={<CountIcons lang={lang} dict={dict} />}>
              <HeaderCounts lang={lang} dict={dict} />
            </Suspense>
            <Link href={`/${lang}/account`} title={s.cabinet}>
              <img src="/img/accaunt.png" alt={s.cabinet} className="w-[27px]" />
            </Link>
          </div>
        </div>
      </div>

      {/* Menu bar */}
      <div className="border-y border-[#c3cadb] bg-navy text-white">
        <div className="mx-auto flex max-w-[1150px] items-center gap-5 px-4 md:gap-8">
          <details className="group shrink-0">
            <summary className="flex cursor-pointer list-none items-center gap-3 py-[15px] text-[18px] font-bold md:w-[200px]">
              <img src="/img/bars.png" alt="" className="w-[22px]" />
              {s.catalogButton}
            </summary>
            <div className="absolute inset-x-0 top-full z-40 max-h-[75vh] overflow-y-auto border-b border-line bg-white text-slate-900 shadow-xl">
              <div className="mx-auto flex max-w-[1150px] flex-col gap-6 px-4 py-5 md:flex-row md:gap-10 md:py-6">
                <div className="grid shrink-0 grid-cols-2 gap-3 md:flex md:w-[200px] md:flex-col">
                  {[
                    [`/${lang}/hits`, "/img/m1.png", s.menu.hits],
                    [`/${lang}/promos`, "/img/m2.png", s.menu.promos],
                    [`/${lang}/novelties`, "/img/m3.png", s.menu.novelties],
                    [`/${lang}/compare`, "/img/m1.png", dict.bx.compare.title],
                    [`/${lang}/cart/quick`, "/img/m2.png", dict.bx.quick.title],
                    [`/${lang}/hs`, "/img/m3.png", dict.bx.ref.hsTitle],
                  ].map(([href, icon, label]) => (
                    <Link key={href} href={href} className="flex items-center gap-3 font-medium hover:text-brand">
                      <img src={icon} alt="" className="h-6 w-6" /> {label}
                    </Link>
                  ))}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="mb-3 text-xs font-bold tracking-wider text-muted">{s.categoriesTitle}</div>
                  <Suspense fallback={<div className="h-24" />}>
                    <CatalogMenu lang={lang} />
                  </Suspense>
                </div>
              </div>
            </div>
          </details>
          <nav className="flex flex-1 items-center gap-7 overflow-x-auto text-[15px] font-medium [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {menu.map(([href, label]) => (
              <Link key={href} href={href} className="shrink-0 py-[15px] hover:text-sky">{label}</Link>
            ))}
            <Link href={`/${lang}/rfq`} className="relative flex shrink-0 items-center gap-1 py-[15px] hover:text-sky">
              {s.menu.auction}
              <img src="/img/star2.png" alt="" className="h-4 w-4" />
            </Link>
            {more.map(([href, label]) => (
              <Link key={href} href={href} className="shrink-0 py-[15px] hover:text-sky md:hidden">{label}</Link>
            ))}
          </nav>
          <details className="group/more relative hidden shrink-0 md:block">
            <summary className="flex cursor-pointer list-none items-center gap-1.5 py-[15px] text-[15px] font-medium hover:text-sky">
              {s.more}
              <span className="text-[10px] transition group-open/more:rotate-180">▼</span>
            </summary>
            <div className="absolute right-0 top-full z-40 min-w-[240px] border border-line bg-white py-2 text-slate-900 shadow-xl">
              {more.map(([href, label]) => (
                <Link key={href} href={href} className="block px-4 py-2 text-[15px] hover:bg-tile-light hover:text-brand" {...(href.endsWith("/assistant") ? { "data-testid": "nav-assistant" } : {})}>{label}</Link>
              ))}
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}

/** All sections with their groups; the goods themselves are one click further. */
async function CatalogMenu({ lang }: { lang: Locale }) {
  const [tree, counts] = await Promise.all([goodsTree(), productCounts()]);
  return (
    <ul className="gap-x-8 text-sm min-[420px]:columns-2 lg:columns-3" data-testid="catalog-menu">
      {tree.sections.map((c) => (
        <li key={c.id} className="mb-4 break-inside-avoid">
          <Link href={`/${lang}/catalog/${c.slug}`} className="flex gap-2 font-medium hover:text-brand">
            <span aria-hidden>{c.icon}</span>
            <span>{t(c.name, lang)} {counts.get(c.slug) ? <span className="text-xs font-normal text-slate-400">{counts.get(c.slug)}</span> : null}</span>
          </Link>
          <ul className="ms-7 mt-1 space-y-0.5 text-[13px] text-slate-600">
            {categoryChildren(tree, c.slug).map((g) => <li key={g.id}><Link href={`/${lang}/catalog/${g.slug}`} prefetch={false} className="hover:text-brand">{t(g.name, lang)}</Link></li>)}
          </ul>
        </li>
      ))}
    </ul>
  );
}

async function HeaderCounts({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const [c, user] = await Promise.all([getCounts(), getCurrentUser()]);
  const companyId = user?.memberships[0]?.companyId;
  const messages = companyId ? await unreadCount(companyId).catch(() => 0) : 0;
  return <CountIcons lang={lang} dict={dict} cart={c.cart} favorites={c.favorites} messages={messages} />;
}

/** Favorites star with the count inside it and the cart with a blue badge, as on the old site. */
function CountIcons({ lang, dict, cart = 0, favorites = 0, messages = 0 }: { lang: Locale; dict: Dictionary; cart?: number; favorites?: number; messages?: number }) {
  const s = dict.site;
  return (
    <>
      <Link href={`/${lang}/messages`} className="relative text-[26px] leading-none text-navy" title={dict.bx.chat.title} data-testid="msg-count">
        <span aria-hidden>✉</span><span className="sr-only">{dict.bx.chat.title}</span>
        {messages > 0 && <span className="absolute -end-2 -top-1.5 h-[15px] min-w-[15px] rounded-full bg-ymyred px-1 text-center text-[11px] font-bold leading-[15px] text-white">{messages}</span>}
      </Link>
      <Link href={`/${lang}/favorites`} className="relative" title={s.favorites} data-testid="fav-count">
        <img src="/img/star1.png" alt={s.favorites} className="w-[29px]" />
        {favorites > 0 && <span className="absolute inset-x-0 top-[9px] text-center text-[11px] font-bold leading-none text-white">{favorites}</span>}
      </Link>
      <Link href={`/${lang}/cart`} className="relative" title={s.cart} data-testid="cart-count">
        <img src="/img/cart.png" alt={s.cart} className="w-[27px]" />
        <span className="absolute -end-1.5 -top-1.5 h-[15px] min-w-[15px] rounded-full bg-sky px-1 text-center text-[11px] font-bold leading-[15px] text-white">{cart}</span>
      </Link>
    </>
  );
}
