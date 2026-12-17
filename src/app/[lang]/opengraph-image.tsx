import { ImageResponse } from "next/og";
import { site } from "@/config/site";

// Share picture for every page that has none of its own (links in messengers, social networks and AI answers).
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = `${site.brand} — B2B marketplace`;

export default async function Image({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  const tagline = site.tagline[lang] ?? site.tagline.en;
  const cross = (k: number) => (
    <div key={k} style={{ position: "relative", width: 34, height: 34, display: "flex" }}>
      <div style={{ position: "absolute", left: 12, top: 0, width: 10, height: 34, background: "#e41f19" }} />
      <div style={{ position: "absolute", left: 0, top: 12, width: 34, height: 10, background: "#e41f19" }} />
    </div>
  );
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: 80, background: "#354369", color: "white" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
          <div style={{ display: "flex", flexWrap: "wrap", width: 132, gap: 15 }}>{Array.from({ length: 9 }).map((_, i) => cross(i))}</div>
          <div style={{ fontSize: 120, fontWeight: 700 }}>{site.brand}</div>
        </div>
        <div style={{ marginTop: 50, fontSize: 48, lineHeight: 1.2, maxWidth: 1000 }}>{tagline}</div>
        <div style={{ marginTop: 30, fontSize: 30, opacity: 0.8 }}>Wholesale · Cross-border · Delivered price · Tenders · Logistics</div>
      </div>
    ),
    size,
  );
}
