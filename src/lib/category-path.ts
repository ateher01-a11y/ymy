import "server-only";
import { db } from "@/lib/db";

/** Section, group and kind of goods down to this slug, the slug's own category last (the tree is at most three levels deep). */
export async function categoryPath(slug: string) {
  const c = await db.category.findUnique({ where: { slug }, include: { parent: { include: { parent: true } } } });
  return c ? [c.parent?.parent, c.parent, c].filter((x) => x != null) : [];
}
