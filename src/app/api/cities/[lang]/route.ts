import { hasLocale } from "@/lib/i18n";
import { cityGroups } from "@/lib/city-groups";

/** Delivery cities and ports for the city pickers, grouped by country, in the page language. */
export async function GET(_req: Request, { params }: RouteContext<"/api/cities/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) return Response.json({ error: "unknown language" }, { status: 404 });
  return Response.json(cityGroups(lang), { headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" } });
}
