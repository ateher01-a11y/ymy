/**
 * Publishes the SEO articles from content/blog: checks every language file, draws the covers and figures
 * into public/blog/{slug}/ and creates or updates the blog posts in the database.
 *
 * Publication is spread out: at most BLOG_POSTS_PER_DAY posts a day (one post = one topic in all 10 languages;
 * default 1, i.e. 10 language pages a day). Published posts keep their date; every post not yet live is
 * re-spread on each run, so changing the rate re-plans the queue. A topic is published only when all 10
 * languages pass the checks and its slug is listed in content/blog/approved.txt (texts rewritten to the
 * current WRITING.md and fact-checked); other not-yet-live topics are held back unpublished.
 *
 *   npx tsx scripts/blog-build.ts            # draw pictures and write posts
 *   npx tsx scripts/blog-build.ts --check    # only check the files (no database)
 *   npx tsx scripts/blog-build.ts --images   # only draw pictures (no database)
 *   npx tsx scripts/blog-build.ts --check --only=slug1,slug2   # check some topics
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LANGS, checkArticle, readArticle, readPlan, type Article, type Lang } from "./blog-content";
import { renderCover, renderFigure } from "../src/lib/blog-figures";
import type { Prisma } from "@prisma/client";

const BRAND = process.env.BLOG_IMAGE_BRAND ?? "ymy.ru";
const PER_DAY = Math.max(1, Number(process.env.BLOG_POSTS_PER_DAY ?? 1));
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

/** Slugs approved for publication, one per line in content/blog/approved.txt ("#" starts a comment). */
function readApproved() {
  const file = join(process.cwd(), "content/blog/approved.txt");
  if (!existsSync(file)) return new Set<string>();
  return new Set(readFileSync(file, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean));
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
    const now = Date.now();
    const topicPosts = await db.post.findMany({ where: { topic: { not: null } }, select: { slug: true, publishedAt: true } });
    const existing = new Map(topicPosts.map((p) => [p.slug, p.publishedAt]));
    const isLive = (d: Date | null | undefined) => !!d && d.getTime() <= now;
    // Everything not yet live is (re)scheduled, so changing BLOG_POSTS_PER_DAY re-spreads the queue.
    // Order: posts already in the queue keep their order, new topics follow in interleaved order.
    const ordered = interleave(ready.map((r) => ({ ...r, cluster: r.topic.cluster })));
    // Only topics listed in content/blog/approved.txt (rewritten and fact-checked) join the queue.
    // Topics not yet live and not approved are held back (unpublished) until they are approved.
    const approved = readApproved();
    const held = new Set(ordered.filter((r) => !isLive(existing.get(r.topic.slug)) && !approved.has(r.topic.slug)).map((r) => r.topic.slug));
    const queued = ordered.filter((r) => !isLive(existing.get(r.topic.slug)) && !held.has(r.topic.slug));
    const rank = (slug: string) => existing.get(slug)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    queued.sort((a, b) => rank(a.topic.slug) - rank(b.topic.slug));
    // Slots: PER_DAY a day, evenly from 06:00 to 20:00 UTC. Today's slots already used by live posts are skipped.
    const day0 = new Date(now);
    day0.setUTCHours(0, 0, 0, 0);
    const liveToday = topicPosts.filter((p) => isLive(p.publishedAt) && p.publishedAt!.getTime() >= day0.getTime()).length;
    const step = (14 * 3_600_000) / PER_DAY;
    const slots: Date[] = [];
    for (let d = 0, used = liveToday; slots.length < queued.length; d++, used = 0) {
      for (let k = used; k < PER_DAY && slots.length < queued.length; k++) {
        const t = day0.getTime() + d * 86_400_000 + 6 * 3_600_000 + k * step;
        if (t > now) slots.push(new Date(t));
      }
    }
    const slotOf = new Map(queued.map((r, i) => [r.topic.slug, slots[i]]));
    let created = 0, updated = 0;
    for (const { topic, arts } of ordered) {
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
        published: !held.has(topic.slug),
      };
      if (existing.has(topic.slug)) {
        const slot = slotOf.get(topic.slug);
        await db.post.update({ where: { slug: topic.slug }, data: { ...data, ...(slot ? { publishedAt: slot } : held.has(topic.slug) ? { publishedAt: null } : {}) } });
        updated++;
      } else {
        await db.post.create({ data: { slug: topic.slug, ...data, publishedAt: slotOf.get(topic.slug) ?? null } });
        created++;
      }
    }
    const lastSlot = await db.post.findFirst({ where: { topic: { not: null } }, orderBy: { publishedAt: "desc" }, select: { publishedAt: true } });
    console.log(`Blog posts: ${created} new, ${updated} updated, ${held.size} held back (not in approved.txt); ${PER_DAY} a day, last goes out ${lastSlot?.publishedAt?.toISOString() ?? "—"}`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
