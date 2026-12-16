import type { Dictionary } from "@/lib/i18n";

/** Platform-generated timeline notes are "key|details"; render them in the reader's language. */
export function crmNote(body: string, c: Dictionary["crm"]) {
  if (!body.includes("|")) return body;
  const [key, rest] = body.split("|", 2);
  const label = c.events[key as keyof typeof c.events];
  if (!label) return body;
  if (key === "stage") return `${label} ${c.stages[rest as keyof typeof c.stages] ?? rest}`;
  if (key === "dealClosed") return label;
  return `${label} ${rest}`;
}

export function CrmNav({ lang, c, active }: { lang: string; c: Dictionary["crm"]; active: "board" | "tasks" | "new" }) {
  const cls = (on: boolean) => `rounded-full border px-3 py-1 text-sm ${on ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 bg-white"}`;
  return (
    <nav className="mb-6 flex flex-wrap gap-2">
      <a href={`/${lang}/crm`} className={cls(active === "board")}>{c.title}</a>
      <a href={`/${lang}/crm/tasks`} className={cls(active === "tasks")}>{c.tasks}</a>
      <a href={`/${lang}/crm/new`} className={cls(active === "new")}>+ {c.add}</a>
    </nav>
  );
}
