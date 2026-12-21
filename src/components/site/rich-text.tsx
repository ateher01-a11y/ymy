import { parseRich } from "@/lib/rich-text";

/** A description in the site's small markup (see lib/rich-text). Headings sit under the section's own h2. */
export function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-4 text-[17px] leading-7 text-slate-700">
      {parseRich(text).map((b, i) =>
        b.kind === "h" ? (
          <h3 key={i} className="pt-2 text-[22px] font-normal leading-tight text-black">{b.text}</h3>
        ) : b.kind === "sub" ? (
          <h4 key={i} className="pt-1 text-[17px] font-semibold text-black">{b.text}</h4>
        ) : b.kind === "ul" ? (
          <ul key={i} className="list-disc space-y-1 ps-6">{b.items.map((it, j) => <li key={j}>{it}</li>)}</ul>
        ) : (
          <p key={i} className="whitespace-pre-line">{b.text}</p>
        ),
      )}
    </div>
  );
}
