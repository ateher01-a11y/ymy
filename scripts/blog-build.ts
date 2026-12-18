/**
 * Publishes the SEO articles from content/blog: checks every language file, draws the covers and figures
 * into public/blog/{slug}/ and creates or updates the blog posts in the database.
 *
 * Publication is spread out: a new post (one topic in all languages) gets the next free slot, at most
 * BLOG_POSTS_PER_DAY posts a day (default 10, i.e. 100 language pages a day). Already scheduled or published
 * posts keep their date. A topic is published only when all 10 languages pass the checks.
 *
 *   npx tsx scripts/blog-build.ts            # draw pictures and write posts
 *   npx tsx scripts/blog-build.ts --check    # only check the files (no database)
 *   npx tsx scripts/blog-build.ts --images   # only draw pictures (no database)
 *   npx tsx scripts/blog-build.ts --check --only=slug1,slug2   # check some topics
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LANGS, checkArticle, readArticle, readPlan, type Article, type Lang } from "./blog-content";
import { renderCover, renderFigure } from "../src/lib/blog-figures";
import type { Prisma } from "@prisma/client";

const BRAND = process.env.BLOG_IMAGE_BRAND ?? "ymy.ru";
const PER_DAY = Math.max(1, Number(process.env.BLOG_POSTS_PER_DAY ?? 10));
const only = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const mode = process.argv.includes("--check") ? "check" : process.argv.includes("--images") ? "images" : "full";

const LABEL: Record<string, Record<Lang, string>> = {
  oil: { ru: "Нефтепродукты оптом", en: "Petroleum products", zh: "石油产品批发", de: "Mineralölprodukte", es: "Productos petrolíferos", it: "Prodotti petroliferi", fr: "Produits pétroliers", tr: "Petrol ürünleri", ar: "المنتجات النفطية", pt: "Derivados de petróleo" },
  industry: { ru: "Промышленные товары", en: "Industrial goods", zh: "工业品", de: "Industriegüter", es: "Bienes industriales", it: "Beni industriali", fr: "Biens industriels", tr: "Endüstriyel ürünler", ar: "السلع الصناعية", pt: "Bens industriais" },
  trade: { ru: "Оптовая торговля и ВЭД", en: "Wholesale and trade", zh: "批发与外贸", de: "Großhandel und Außenhandel", es: "Comercio mayorista", it: "Commercio all'ingrosso", fr: "Commerce de gros", tr: "Toptan ticaret", ar: "تجارة الجملة", pt: "Comércio atacadista" },
};

/** Body Markdown with figure marks replaced by picture links (the figure title is the alt text). */
function bodyWithFigures(a: Article, slug: string, lang: Lang) {
  return a.body.replace(/\[\[fig:(\d+)\]\]/g, (_, n) => {
    const f = a.figures[Number(n) - 1];
    return f ? `![${f.title.replace(/[[\]]/g, "")}](/blog/${slug}/fig-${n}-${lang}.svg)` : "";
  });
}

/** Topics in publishing order: the three groups take turns so every day mixes fuel, industry and trade. */
function interleave<T extends { cluster: string }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const x of items) groups.set(x.cluster, [...(groups.get(x.cluster) ?? []), x]);
  const out: T[] = [];
  const lists = [...groups.values()];
  for (let i = 0; out.length < items.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

async function main() {
  const plan = readPlan();
  const ready: { topic: (typeof plan)[number]; arts: Record<Lang, Article> }[] = [];
  let problems = 0;
  for (const topic of plan) {
    if (only && !only.includes(topic.slug)) continue;
    const arts = {} as Record<Lang, Article>;
    const errs: string[] = [];
    let present = 0;
    for (const l of LANGS) {
      let a: Article | null = null;
      try {
        a = readArticle(topic.slug, l);
      } catch (e) {
        errs.push(`${l}: bad JSON (${(e as Error).message})`);
      }
      if (!a) continue;
      present++;
      const e = checkArticle(a, l);
      if (e.length) errs.push(...e.map((x) => `${l}: ${x}`));
      arts[l] = a;
    }
    if (present === 0) continue;
    if (present < LANGS.length) errs.push(`only ${present}/${LANGS.length} languages`);
    if (errs.length) {
      problems++;
      console.log(`✗ ${topic.slug}\n  ${errs.join("\n  ")}`);
      continue;
    }
    ready.push({ topic, arts });
  }
  console.log(`Articles: ${ready.length} topics ready (${ready.length * LANGS.length} pages), ${problems} with problems, ${plan.length} planned`);
  if (mode === "check") process.exit(problems ? 1 : 0);

  for (const { topic, arts } of ready) {
    const dir = join(process.cwd(), "public/blog", topic.slug);
    mkdirSync(dir, { recursive: true });
    for (const l of LANGS) {
      const a = arts[l];
      writeFileSync(join(dir, `cover-${l}.svg`), renderCover({ title: a.title, label: LABEL[topic.cluster]?.[l] ?? "", cluster: topic.cluster, lang: l, brand: BRAND }));
      a.figures.forEach((f, i) => writeFileSync(join(dir, `fig-${i + 1}-${l}.svg`), renderFigure(f, l, BRAND)));
    }
  }
  console.log(`Pictures drawn for ${ready.length} topics`);
  if (mode === "images" || !process.env.DATABASE_URL) return;

  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  try {
    const existing = new Map((await db.post.findMany({ where: { slug: { in: ready.map((r) => r.topic.slug) } }, select: { slug: true, publishedAt: true } })).map((p) => [p.slug, p.publishedAt]));
    const last = await db.post.findFirst({ where: { topic: { not: null }, publishedAt: { not: null } }, orderBy: { publishedAt: "desc" }, select: { publishedAt: true } });
    // Slots: PER_DAY a day, evenly from 06:00 to 20:00 UTC; the first new post goes out now when nothing is scheduled ahead.
    let cursor = Math.max(Date.now(), (last?.publishedAt?.getTime() ?? 0) + 1);
    const step = (14 * 3_600_000) / PER_DAY;
    const nextSlot = (first: boolean) => {
      if (first && cursor <= Date.now()) return new Date(cursor);
      let t = cursor + step;
      const d = new Date(t);
      const h = d.getUTCHours() + d.getUTCMinutes() / 60;
      if (h >= 20 || h < 6) {
        const n = new Date(d);
        if (h >= 20) n.setUTCDate(n.getUTCDate() + 1);
        n.setUTCHours(6, 0, 0, 0);
        t = n.getTime();
      }
      cursor = t;
      return new Date(t);
    };
    let created = 0, updated = 0, first = true;
    for (const { topic, arts } of interleave(ready.map((r) => ({ ...r, cluster: r.topic.cluster })))) {
      const json = (pick: (a: Article, l: Lang) => unknown) => Object.fromEntries(LANGS.map((l) => [l, pick(arts[l], l)])) as Prisma.InputJsonObject;
      const data = {
        kind: "BLOG" as const,
        topic: topic.cluster,
        title: json((a) => a.title),
        excerpt: json((a) => a.description),
        body: json((a, l) => bodyWithFigures(a, topic.slug, l)),
        faq: json((a) => a.faq),
        keywords: json((a) => a.keywords),
        cover: `/blog/${topic.slug}/cover-{lang}.svg`,
        published: true,
      };
      if (existing.has(topic.slug)) {
        await db.post.update({ where: { slug: topic.slug }, data: { ...data, ...(existing.get(topic.slug) ? {} : { publishedAt: nextSlot(first) }) } });
        updated++;
      } else {
        await db.post.create({ data: { slug: topic.slug, ...data, publishedAt: nextSlot(first) } });
        created++;
      }
      first = false;
    }
    const lastSlot = await db.post.findFirst({ where: { topic: { not: null } }, orderBy: { publishedAt: "desc" }, select: { publishedAt: true } });
    console.log(`Blog posts: ${created} new, ${updated} updated; ${PER_DAY} a day, last goes out ${lastSlot?.publishedAt?.toISOString() ?? "—"}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
