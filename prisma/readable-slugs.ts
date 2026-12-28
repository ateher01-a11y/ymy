/**
 * Runs on every deployment (scripts/deploy-db.ts): gives every product a human-readable URL built from its Russian name
 * ("fanera-berezovaya-2500x1250-12mm-2-3-bb-cp-pl432") and keeps the previous slug in oldSlugs, so old links answer
 * with a 301 (proxy.ts). Also writes plywood grades the way the Russian market reads them (GOST 3916.1: BB = II, CP = III).
 * Idempotent: a product whose slug is already right is not touched.
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { entitySlug, productSlug, slugTail } from "../src/lib/slug";

// Export grades of birch plywood → GOST 3916.1 grades (face/back), for Russian names of the demo catalog.
const RU_GRADES: [RegExp, string][] = [
  [/(\d+ мм) B\/BB\b/, "$1, сорт I/II (B/BB)"],
  [/(\d+ мм) BB\/CP\b/, "$1, сорт II/III (BB/CP)"],
];

function withRuGrade(name: Record<string, string>) {
  const ru = name.ru;
  if (!ru || /сорт/.test(ru)) return null;
  const next = RU_GRADES.reduce((s, [re, to]) => s.replace(re, to), ru);
  return next === ru ? null : { ...name, ru: next };
}

export async function applyReadableSlugs(db: PrismaClient) {
  const list = await db.product.findMany({ select: { id: true, slug: true, oldSlugs: true, name: true, attributes: true }, orderBy: { createdAt: "asc" } });
  const taken = new Set(list.map((p) => p.slug));
  let n = 0;
  for (const p of list) {
    const data: Prisma.ProductUpdateInput = {};
    let name = (p.name ?? {}) as Record<string, string>;
    const graded = withRuGrade(name);
    if (graded) {
      name = graded;
      data.name = graded;
      // The same grade in the characteristics.
      if (Array.isArray(p.attributes)) data.attributes = (p.attributes as { key: string; value: string }[]).map((a) => ({ ...a, value: RU_GRADES.reduce((s, [re, to]) => s.replace(re, to), a.value) }));
    }
    let slug = productSlug(name, slugTail(p.slug) ?? p.id.slice(-6));
    if (slug !== p.slug) {
      for (let i = 2; taken.has(slug); i++) slug = `${productSlug(name, slugTail(p.slug) ?? p.id.slice(-6))}-${i}`;
      taken.add(slug);
      data.slug = slug;
      data.oldSlugs = [...new Set([...p.oldSlugs.filter((s) => s !== slug), p.slug])];
    }
    if (Object.keys(data).length) {
      await db.product.update({ where: { id: p.id }, data });
      n++;
    }
  }
  return n;
}

/** Supplier pages and tenders: readable slugs from the name / title (the id keeps working and redirects). */
export async function applyEntitySlugs(db: PrismaClient) {
  let n = 0;
  for (const c of await db.company.findMany({ where: { slug: null }, select: { id: true, name: true } })) {
    await db.company.update({ where: { id: c.id }, data: { slug: entitySlug(c.name, c.id.slice(-6)) } });
    n++;
  }
  for (const r of await db.rfq.findMany({ where: { slug: null }, select: { id: true, title: true } })) {
    await db.rfq.update({ where: { id: r.id }, data: { slug: entitySlug(r.title, r.id.slice(-6)) } });
    n++;
  }
  return n;
}
