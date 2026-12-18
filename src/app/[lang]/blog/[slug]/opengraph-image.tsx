import { ImageResponse } from "next/og";
import { site } from "@/config/site";
import { getDictionary, hasLocale, t } from "@/lib/i18n";
import { getPost } from "@/lib/content";

// Share picture of an article (PNG: messengers and social networks don't show the SVG cover).
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `${site.brand} blog`;

const FONT: Record<string, string> = { zh: "Noto Sans SC", ar: "Noto Sans Arabic" };

/** A font cut down to the characters of the text (Google Fonts serves TTF to server requests). */
async function font(family: string, text: string) {
  try {
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@700&text=${encodeURIComponent(text)}`)).text();
    const url = /src: url\((.+?)\) format\('(opentype|truetype)'\)/.exec(css)?.[1];
    return url ? await (await fetch(url)).arrayBuffer() : null;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: Promise<{ lang: string; slug: string }> }) {
  const { lang, slug } = await params;
  const l = hasLocale(lang) ? lang : "en";
  const p = await getPost(decodeURIComponent(slug), { preview: true });
  // Arabic needs shaping that the image renderer doesn't do: Arabic articles share the English title.
  const tl = l === "ar" ? "en" : l;
  const title = p ? t(p.title, tl) : site.brand;
  const dict = await getDictionary(tl);
  const label = p?.topic ? (dict.content.topics as Record<string, string>)[p.topic] : dict.content.blog;
  const text = `${title}${label}${site.brand}ymy.ru`;
  const family = FONT[tl] ?? "Noto Sans";
  const data = await font(family, text);
  const size_ = title.length > 70 ? 50 : 58;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "64px 70px", background: "linear-gradient(135deg, #203883 0%, #364f9d 100%)", color: "white", fontFamily: data ? "F" : undefined }}>
        <div style={{ display: "flex" }}>
          <div style={{ background: "#5fb2ff", color: "#203883", fontSize: 26, fontWeight: 700, padding: "8px 22px" }}>{label}</div>
        </div>
        <div style={{ display: "flex", fontSize: size_, fontWeight: 700, lineHeight: 1.18, maxWidth: 1000 }}>{title}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div style={{ width: 60, height: 6, background: "#e41f19" }} />
          <div style={{ fontSize: 30, fontWeight: 700 }}>ymy.ru</div>
        </div>
      </div>
    ),
    { ...size, ...(data ? { fonts: [{ name: "F", data, weight: 700 as const, style: "normal" as const }] } : {}) },
  );
}
