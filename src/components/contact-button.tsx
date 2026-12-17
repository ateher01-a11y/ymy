import Link from "next/link";
import { startChat } from "@/app/actions/chat";
import type { Dictionary, Locale } from "@/lib/i18n";

/** "Write a message" box: opens a messenger thread with the company about this page's subject. */
export function ContactButton({ lang, dict, to, subject, contextType, contextId, label, signedIn, compact = false }: {
  lang: Locale; dict: Dictionary; to: string; subject: string; contextType: string; contextId: string; label?: string; signedIn: boolean; compact?: boolean;
}) {
  const c = dict.bx.chat;
  if (!signedIn) {
    return <Link href={`/${lang}/login`} className="inline-block border border-brand px-4 py-2 text-sm text-brand hover:bg-brand hover:text-white" data-testid="contact-login">✉ {label ?? c.write}</Link>;
  }
  return (
    <details className={`border border-line text-sm ${compact ? "px-3 py-2" : "px-4 py-3"}`} data-testid="contact-box">
      <summary className="cursor-pointer font-medium text-brand">✉ {label ?? c.write}</summary>
      <form action={startChat} className="mt-3 space-y-2">
        <input type="hidden" name="lang" value={lang} />
        <input type="hidden" name="to" value={to} />
        <input type="hidden" name="subject" value={subject} />
        <input type="hidden" name="contextType" value={contextType} />
        <input type="hidden" name="contextId" value={contextId} />
        <textarea name="body" required rows={3} placeholder={c.placeholder} className="w-full border border-blue-300 px-3 py-2" data-testid="contact-body" />
        <p className="text-xs text-muted">{c.hint}</p>
        <button className="bg-brand px-5 py-2 text-white" data-testid="contact-send">{c.send}</button>
      </form>
    </details>
  );
}
