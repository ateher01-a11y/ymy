"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";

export type SupportTexts = {
  open: string; title: string; subtitle: string; subtitleNoAi: string; hello: string; placeholder: string; send: string;
  typing: string; manager: string; you: string; callback: string; callbackTitle: string; name: string; contact: string;
  contactHint: string; need: string; submit: string; sent: string; error: string; rate: string; back: string; close: string;
  call: string; write: string; privacy: string;
};

type Msg = { id: string; role: string; text: string; at: string };
type Contacts = { phone: string | null; email: string | null; telegram: string | null; whatsapp: string | null; hours: string | null };

/** Links in a message: [text](https://…) and bare https://… become clickable; everything else stays text. */
function Rich({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  const re = /\[([^\]]{1,200})\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s)]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const href = m[2] ?? m[3];
    parts.push(<a key={m.index} href={href} className="text-brand underline" target={href.startsWith(location.origin) ? undefined : "_blank"} rel="noopener">{m[1] ?? m[3]}</a>);
    last = m.index + m[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts.map((p, i) => <Fragment key={i}>{typeof p === "string" ? p.replace(/\*\*/g, "") : p}</Fragment>)}</>;
}

/** Floating "Ask a question" button on every page: AI consultant chat, the operator's contacts, a call-back request. */
export function SupportWidget({ lang, t }: { lang: string; t: SupportTexts }) {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"chat" | "callback" | "sent">("chat");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [contacts, setContacts] = useState<Contacts | null>(null);
  const [ai, setAi] = useState(true);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const lastId = msgs.length ? msgs[msgs.length - 1].id : "";

  const add = useCallback((more: Msg[]) => setMsgs((cur) => {
    const seen = new Set(cur.map((m) => m.id));
    return [...cur, ...more.filter((m) => !seen.has(m.id))];
  }), []);

  const poll = useCallback(async (after: string) => {
    const r = await fetch(`/api/support${after ? `?after=${after}` : ""}`, { cache: "no-store" }).then((x) => x.json()).catch(() => null);
    if (!r) return;
    setContacts(r.contacts);
    setAi(r.ai);
    add(r.messages ?? []);
  }, [add]);

  // While open, check for a manager's answer every 8 s.
  useEffect(() => {
    if (!open) return;
    const h = setInterval(() => void poll(lastId), 8000);
    return () => clearInterval(h);
  }, [open, lastId, poll]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [msgs, busy, open]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setErr(null);
    setText("");
    const temp: Msg = { id: `tmp${Date.now()}`, role: "user", text: body, at: new Date().toISOString() };
    setMsgs((cur) => [...cur, temp]);
    const r = await fetch("/api/support", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: body, lang, page: location.pathname, after: lastId || undefined }) }).catch(() => null);
    const data = r ? await r.json().catch(() => null) : null;
    setMsgs((cur) => cur.filter((m) => m.id !== temp.id));
    if (!r?.ok || !data) {
      setErr(r?.status === 429 ? t.rate : t.error);
      setText(body);
    } else add(data.messages);
    setBusy(false);
  }

  async function callback(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/support/callback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...Object.fromEntries(fd), lang }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) setMode("sent");
    else setErr(t.error);
  }

  const field = "w-full border border-blue-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand";
  const c = contacts;
  return (
    <div className="fixed bottom-4 end-4 z-50 flex flex-col items-end print:hidden" data-testid="support-widget">
      {open && (
        <div className="mb-3 flex h-[min(560px,calc(100dvh-6rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden border border-line bg-white shadow-2xl" role="dialog" aria-label={t.title}>
          <div className="flex items-start justify-between gap-2 bg-brand px-4 py-3 text-white">
            <div>
              <div className="font-bold">{t.title}</div>
              <div className="text-xs text-white/80">{ai ? t.subtitle : t.subtitleNoAi}</div>
            </div>
            <button onClick={() => setOpen(false)} aria-label={t.close} className="text-xl leading-none">×</button>
          </div>
          {c && (c.phone || c.telegram || c.whatsapp || c.email) && (
            <div className="flex flex-wrap gap-2 border-b border-line bg-tile-light/50 px-3 py-2 text-xs" data-testid="support-contacts">
              {c.phone && <a href={`tel:${c.phone.replace(/[^\d+]/g, "")}`} className="border border-line bg-white px-2 py-1 hover:border-brand">📞 <bdi dir="ltr">{c.phone}</bdi></a>}
              {c.telegram && <a href={c.telegram} target="_blank" rel="noopener" className="border border-line bg-white px-2 py-1 hover:border-brand">Telegram</a>}
              {c.whatsapp && <a href={c.whatsapp} target="_blank" rel="noopener" className="border border-line bg-white px-2 py-1 hover:border-brand">WhatsApp</a>}
              {c.email && <a href={`mailto:${c.email}`} className="border border-line bg-white px-2 py-1 hover:border-brand">✉ {c.email}</a>}
              {c.hours && <span className="px-1 py-1 text-muted">{c.hours}</span>}
            </div>
          )}
          {mode === "chat" && (
            <>
              <div ref={list} className="flex-1 space-y-2 overflow-y-auto px-3 py-3 text-sm" data-testid="support-messages">
                <div className="max-w-[85%] whitespace-pre-line bg-tile-light px-3 py-2">{t.hello}</div>
                {msgs.map((m) => (
                  <div key={m.id} className={m.role === "user" ? "ms-auto max-w-[85%] whitespace-pre-line bg-brand px-3 py-2 text-white" : "max-w-[85%] whitespace-pre-line bg-tile-light px-3 py-2"} data-role={m.role}>
                    {m.role === "operator" && <div className="mb-1 text-xs font-semibold text-navy">{t.manager}</div>}
                    {m.role === "user" ? m.text : <Rich text={m.text} />}
                  </div>
                ))}
                {busy && <div className="text-xs text-muted" data-testid="support-typing">{t.typing}</div>}
                {err && <div className="bg-red-50 px-3 py-2 text-xs text-ymyred" role="alert">{err}</div>}
              </div>
              <div className="border-t border-line p-2">
                <form onSubmit={send} className="flex gap-2">
                  <textarea value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(e); } }} rows={2} maxLength={2000} placeholder={t.placeholder} aria-label={t.placeholder} className={`${field} resize-none`} data-testid="support-input" />
                  <button disabled={busy || !text.trim()} className="bg-brand px-3 text-sm text-white disabled:opacity-50" data-testid="support-send">{t.send}</button>
                </form>
                <button onClick={() => { setMode("callback"); setErr(null); }} className="mt-2 w-full border border-brand py-1.5 text-sm text-brand hover:bg-brand hover:text-white" data-testid="support-callback-open">📞 {t.callback}</button>
              </div>
            </>
          )}
          {mode === "callback" && (
            <form onSubmit={callback} className="flex-1 space-y-3 overflow-y-auto p-4 text-sm" data-testid="support-callback">
              <div className="font-semibold text-navy">{t.callbackTitle}</div>
              <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
              <label className="block">{t.name}<input name="name" required minLength={2} maxLength={120} className={field} /></label>
              <label className="block">{t.contact}<input name="contact" required minLength={5} maxLength={200} placeholder={t.contactHint} className={field} /></label>
              <label className="block">{t.need}<textarea name="message" rows={3} maxLength={2000} className={field} /></label>
              {err && <div className="bg-red-50 px-3 py-2 text-xs text-ymyred" role="alert">{err}</div>}
              <button disabled={busy} className="w-full bg-brand py-2 text-white disabled:opacity-60" data-testid="support-callback-send">{t.submit}</button>
              <p className="text-xs text-muted">{t.privacy}</p>
              <button type="button" onClick={() => setMode("chat")} className="text-brand hover:underline">← {t.back}</button>
            </form>
          )}
          {mode === "sent" && (
            <div className="flex-1 space-y-3 p-4 text-sm">
              <p className="border border-emerald-300 bg-emerald-50 px-4 py-3 text-emerald-800" role="status" data-testid="support-callback-sent">{t.sent}</p>
              <button onClick={() => setMode("chat")} className="text-brand hover:underline">← {t.back}</button>
            </div>
          )}
        </div>
      )}
      <button onClick={() => { if (!open) void poll(""); setOpen(!open); }} className="flex items-center gap-2 rounded-full bg-brand px-5 py-3 text-white shadow-lg hover:bg-[#003eff]" aria-expanded={open} data-testid="support-open">
        <span aria-hidden="true">💬</span><span className="text-sm font-medium">{t.open}</span>
      </button>
    </div>
  );
}
