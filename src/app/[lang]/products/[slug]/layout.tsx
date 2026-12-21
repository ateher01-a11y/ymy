import type { Metadata } from "next";
import { siteBase } from "@/lib/seo";

/**
 * og:type of every product page. Next.js metadata knows no Open Graph type "product" (openGraph.type would throw), so it goes
 * in as a plain meta tag; this layout's `other` replaces the root layout's, which is why the root's two entries are repeated.
 */
export const metadata: Metadata = {
  other: { "og:type": "product", "llms-txt": `${siteBase()}/llms.txt`, "mcp-server": `${siteBase()}/api/mcp` },
};

export default function ProductLayout({ children }: { children: React.ReactNode }) {
  return children;
}
