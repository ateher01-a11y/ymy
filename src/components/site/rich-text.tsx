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
        ) : b.kind === "table" ? (
          <div key={i} className="overflow-x-auto">
            <table className="min-w-full border-collapse text-[15px]">
              <thead>
                <tr>{b.rows[0].map((c, j) => <th key={j} className="border border-line bg-slate-50 px-3 py-1.5 text-start font-semibold text-black">{c}</th>)}</tr>
              </thead>
              <tbody>
                {b.rows.slice(1).map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k} className="border border-line px-3 py-1.5">{c}</td>)}</tr>)}
              </tbody>
            </table>
          </div>
        ) : b.kind === "ul" ? (
          <ul key={i} className="list-disc space-y-1 ps-6">{b.items.map((it, j) => <li key={j}>{it}</li>)}</ul>
        ) : (
          <p key={i} className="whitespace-pre-line">{b.text}</p>
        ),
      )}
    </div>
  );
}
