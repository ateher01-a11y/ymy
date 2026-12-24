import "server-only";

/**
 * Transactional e-mail through Resend (RESEND_API_KEY + MAIL_FROM, e.g. "YMY <noreply@ymy.ru>").
 * Returns false when mail is not set up or the provider refused, so callers can say so instead of pretending.
 */
export const mailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export async function sendMail(m: { to: string | string[]; subject: string; text: string; replyTo?: string }): Promise<boolean> {
  if (!mailConfigured()) return false;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: m.to, subject: m.subject, text: m.text, ...(m.replyTo ? { reply_to: m.replyTo } : {}) }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return Boolean(r?.ok);
}
