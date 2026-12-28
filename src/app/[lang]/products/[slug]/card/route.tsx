import { ImageResponse } from "next/og";
import { site } from "@/config/site";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { getProductBySlug } from "@/lib/queries";
import { countryName, formatMoney, formatNumber } from "@/lib/money";
import { applyPromo } from "@/lib/pricing";
import { OG_FONT, ogFont } from "@/lib/og-font";

/**
 * Picture of a product that has no photo of its own: a card with the name, price, supplier and country.
 * Used as og:image / twitter:image, as the image of the schema.org Product (Google needs one for product rich results)
 * and on the page itself instead of a placeholder. 1200×630 for shares, ?f=sq gives 1200×1200.
 */
export async function GET(req: Request, { params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang, slug } = await params;
  const square = new URL(req.url).searchParams.get("f") === "sq";
  const l = hasLocale(lang) ? lang : "en";
  // Arabic needs shaping that the image renderer doesn't do: Arabic pages share the English card.
  const tl = l === "ar" ? "en" : l;
  const p = await getProductBySlug(decodeURIComponent(slug));
  if (!p || !p.published) return new Response("Not found", { status: 404 });
  const dict = await getDictionary(tl);
  const unit = (dict.lot.units as Record<string, string>)[p.unit] ?? p.unit;
  const first = p.priceTiers[0];
  const price = first ? `${formatMoney(applyPromo(Number(first.price), p), p.currency, tl)} / ${unit}` : "";
  const name = t(p.name, tl);
  const cat = t(p.category.name, tl);
  const moq = `${dict.catalog.moq}: ${formatNumber(p.moq, tl)} ${unit}${first ? ` · ${first.incoterm}` : ""}`;
  const who = `${p.company.name} · ${countryName(p.originCountry, tl)}`;
  const text = `${name}${cat}${price}${moq}${who}${site.brand}ymy.ru`;
  const family = OG_FONT[tl] ?? "Noto Sans";
  const [bold, regular] = await Promise.all([ogFont(family, text, 700), ogFont(family, text, 400)]);
  const size = square ? { width: 1200, height: 1200 } : { width: 1200, height: 630 };
  const nameSize = name.length > 60 ? (square ? 64 : 50) : square ? 80 : 60;
  const res = new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: square ? "90px 80px" : "56px 70px", background: "linear-gradient(135deg, #203883 0%, #364f9d 100%)", color: "white", fontFamily: bold ? "F" : undefined }}>
        <div style={{ display: "flex" }}>
          <div style={{ background: "#5fb2ff", color: "#203883", fontSize: 28, fontWeight: 700, padding: "8px 22px" }}>{cat}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: square ? 40 : 22 }}>
          <div style={{ display: "flex", fontSize: nameSize, fontWeight: 700, lineHeight: 1.15, maxWidth: 1060 }}>{name}</div>
          {price && <div style={{ display: "flex", fontSize: square ? 72 : 52, fontWeight: 700, color: "#ffd84d" }}>{price}</div>}
          <div style={{ display: "flex", fontSize: square ? 36 : 28, fontWeight: 400, opacity: 0.9 }}>{moq}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: square ? 34 : 28 }}>
          <div style={{ display: "flex", fontWeight: 400, maxWidth: 820 }}>{who}</div>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontWeight: 700 }}>
            <div style={{ width: 50, height: 6, background: "#e41f19" }} />
            ymy.ru
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        ...(bold ? [{ name: "F", data: bold, weight: 700 as const, style: "normal" as const }] : []),
        ...(regular ? [{ name: "F", data: regular, weight: 400 as const, style: "normal" as const }] : []),
      ],
    },
  );
  // Prices change: shares and search engines may keep the card for a day.
  res.headers.set("Cache-Control", "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400");
  return res;
}
