import Link from "next/link";
import { JsonLd } from "@/components/site/json-ld";
import { breadcrumbLd } from "@/lib/structured-data";

/** Path to the page, the same in the visible links and in schema.org BreadcrumbList. The last item is the page itself, not a link. */
export function Breadcrumbs({ items, className = "", ld = true }: { items: { name: string; url: string }[]; className?: string; ld?: boolean }) {
  return (
    <nav aria-label="breadcrumb" className={`text-sm text-muted ${className}`}>
      {ld && <JsonLd data={breadcrumbLd(items)} />}
      {items.map((x, i) =>
        i < items.length - 1 ? (
          <span key={x.url}><Link href={x.url} className="hover:underline">{x.name}</Link> / </span>
        ) : (
          <span key={x.url} aria-current="page" className="text-slate-700">{x.name}</span>
        ),
      )}
    </nav>
  );
}
