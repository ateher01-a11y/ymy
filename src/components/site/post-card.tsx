import Link from "next/link";
import { t, type Dictionary, type Locale } from "@/lib/i18n";
import type { PostCardRow } from "@/lib/content";
import { coverFor } from "@/lib/post-cover";

/** Article tile of the old blog: picture, date, title, short text. */
export function PostCard({ p, lang, dict }: { p: PostCardRow; lang: Locale; dict: Dictionary }) {
  return (
    <Link href={`/${lang}/blog/${p.slug}`} className="group flex flex-col border border-line bg-white transition hover:border-brand hover:shadow-md" data-testid="post-card">
      <div className="flex h-44 items-center justify-center overflow-hidden bg-tile-light text-6xl">
        {p.cover ? <img src={coverFor(p.cover, lang)!} alt="" loading="lazy" className="h-full w-full object-cover" /> : <span aria-hidden="true">{p.emoji ?? "📰"}</span>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="mb-2 flex items-center gap-2 text-xs text-muted">
          <span className="bg-tile px-1.5 py-0.5 text-navy">{dict.content.kinds[p.kind]}</span>
          {p.publishedAt && new Intl.DateTimeFormat(lang, { dateStyle: "medium" }).format(p.publishedAt)}
        </div>
        <h3 className="text-[18px] font-medium leading-snug text-navy group-hover:text-brand">{t(p.title, lang)}</h3>
        {p.excerpt && <p className="mt-2 line-clamp-3 text-sm text-slate-600">{t(p.excerpt, lang)}</p>}
        <span className="mt-auto pt-4 text-sm text-brand">{dict.content.read} →</span>
      </div>
    </Link>
  );
}
