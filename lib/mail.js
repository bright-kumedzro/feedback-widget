/* Email through Resend's REST API. No SDK. In tests and the dev server a stand-in replaces the network call. */
let mailer = null;
export function __setMailer(fn) { mailer = fn; }

/* A value safe to put in an email header: single line, bounded, and a plausible address. Returns null otherwise. */
export function headerEmail(v) {
  if (typeof v !== 'string' || v.length > 254 || /[\u0000-\u001f<>",;]/.test(v)) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? v : null;
}

export const FROM_ALERTS = () => process.env.FROM_EMAIL || 'Feedback <feedback@brightkumedzro.com>';
export const FROM_NOREPLY = () => process.env.FROM_NOREPLY || 'Feedback <no-reply@brightkumedzro.com>';

export async function sendMail({ to, subject, text, html, from, replyTo }) {
  const mail = { to, subject: String(subject).replace(/[\r\n]+/g, ' ').slice(0, 200), text, html, from: from || FROM_ALERTS(), replyTo: headerEmail(replyTo) || undefined };
  if (mailer) return mailer(mail);
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY not set');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: mail.from, to: [mail.to], subject: mail.subject, text, html, ...(mail.replyTo ? { reply_to: mail.replyTo } : {}) }),
  });
  if (!r.ok) throw new Error('resend ' + r.status);
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
