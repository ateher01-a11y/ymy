import "server-only";
import { db } from "@/lib/db";

/** Verification levels shown on supplier pages, in the catalog and in the dossier. */
export const LEVELS = [0, 1, 2, 3] as const;

/**
 * Level actually earned: 1 = registration documents checked (verified), 2 = + on-site visit by the operator
 * or a partner (set by admin), 3 = + independent factory audit with a report. Never above what the data supports.
 */
export function trustLevel(c: { verified: boolean; verifyLevel: number; auditReportUrl: string | null }) {
  if (!c.verified) return 0;
  if (c.verifyLevel >= 3 && c.auditReportUrl) return 3;
  return Math.max(1, Math.min(c.verifyLevel, 2));
}

/** How the company answers in the messenger: share of threads it answered and median hours to the first answer. */
export async function responseStats(companyId: string) {
  const convs = await db.conversation.findMany({
    where: { members: { some: { companyId } }, messages: { some: { companyId: { not: companyId } } } },
    select: { messages: { select: { companyId: true, createdAt: true }, orderBy: { createdAt: "asc" } } },
    take: 300,
    orderBy: { updatedAt: "desc" },
  });
  const hours: number[] = [];
  let asked = 0;
  for (const c of convs) {
    const first = c.messages.find((m) => m.companyId !== companyId);
    if (!first) continue;
    asked++;
    const reply = c.messages.find((m) => m.companyId === companyId && m.createdAt > first.createdAt);
    if (reply) hours.push((reply.createdAt.getTime() - first.createdAt.getTime()) / 3_600_000);
  }
  hours.sort((a, b) => a - b);
  return { asked, answered: hours.length, rate: asked ? hours.length / asked : null, medianHours: hours.length ? hours[Math.floor(hours.length / 2)] : null };
}

/** Video links that can be embedded: YouTube, Rutube, VK Video, Vimeo; anything else opens as a link. */
export function embedUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    const h = u.hostname.replace(/^www\./, "");
    if (h === "youtube.com" && u.searchParams.get("v")) return `https://www.youtube.com/embed/${u.searchParams.get("v")}`;
    if (h === "youtu.be") return `https://www.youtube.com/embed${u.pathname}`;
    if (h === "rutube.ru") { const id = u.pathname.split("/").filter(Boolean).pop(); return id ? `https://rutube.ru/play/embed/${id}` : null; }
    if (h === "vimeo.com") return `https://player.vimeo.com/video${u.pathname}`;
    if (h === "vk.com" || h === "vkvideo.ru") return raw;
    // 360° tours: Kuula, Matterport, Momento360 and similar give an embeddable page themselves.
    if (["kuula.co", "my.matterport.com", "momento360.com", "panoee.com", "roundme.com"].includes(h)) return raw;
    return null;
  } catch {
    return null;
  }
}

/** Payment discipline as a buyer: share of closed deals paid in full, from the platform's own records. */
export async function buyerDiscipline(companyId: string) {
  const deals = await db.deal.findMany({ where: { buyerId: companyId, status: { in: ["CLOSED", "DELIVERED", "IN_TRANSIT", "PRODUCTION"] } }, select: { payments: { select: { status: true } } }, take: 500 });
  const paid = deals.filter((d) => d.payments.some((p) => ["CONFIRMED", "HELD", "RELEASED"].includes(p.status))).length;
  return { deals: deals.length, paid };
}
