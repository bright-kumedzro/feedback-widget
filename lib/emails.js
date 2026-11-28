/* The two transactional emails, in Bright Kumedzro's light system: table layout, inline styles, 560 px card on a light
   grey ground, ink text, one soft accent pill, no web fonts, no tracking. Every dynamic value goes through esc(). */
import { esc } from './mail.js';
import { APP_URL } from './http.js';

const FONT = "'Plus Jakarta Sans', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const INK = '#0c0c0c', BODY = '#3f3f46', MUTED = '#71717a', LINE = '#e4e4e7', GROUND = '#f4f4f5', ACCENT = '#33adff';
const FACES = ['', '😠', '🙁', '😐', '🙂', '😍'];
const NAMES = ['', 'Awful', 'Poor', 'Okay', 'Good', 'Love it'];
const RAMP = ['', '#f87171', '#fbbf24', '#a1a1aa', '#4ade80', '#33adff'];   // the one rating scale, as in the dashboard

function button(href, label) {
  // a padded link with a background works everywhere; the table cell carries the colour for clients that strip link styles
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px"><tr>
    <td align="center" bgcolor="${ACCENT}" style="background:${ACCENT};border-radius:999px">
      <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:15px 34px;font-family:${FONT};font-size:16px;font-weight:700;line-height:20px;color:#04121c;text-decoration:none;border-radius:999px">${esc(label)}</a>
    </td></tr></table>`;
}

function shell({ preheader, body, footer }) {
  const mark = `${APP_URL()}/email-mark.png`;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><title>Feedback by Bright Kumedzro</title></head>
<body style="margin:0;padding:0;background:${GROUND};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${GROUND};font-size:1px;line-height:1px">${esc(preheader)}${'&#847; &zwnj; '.repeat(30)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${GROUND}" style="background:${GROUND}"><tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px">
    <tr><td style="padding:0 4px 20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      <td style="vertical-align:middle"><img src="${esc(mark)}" width="40" height="40" alt="BK" style="display:block;border:0;border-radius:11px"></td>
      <td style="vertical-align:middle;padding-left:12px;font-family:${FONT};font-size:16px;line-height:18px;font-weight:700;color:${INK}">Feedback<br><a href="https://www.brightkumedzro.com" style="font-size:10px;line-height:14px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:${MUTED};text-decoration:none">by Bright Kumedzro</a></td>
    </tr></table></td></tr>
    <tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${LINE};border-radius:20px;padding:36px 32px;font-family:${FONT};color:${BODY};font-size:16px;line-height:26px">
      ${body}
    </td></tr>
    <tr><td style="padding:22px 8px 0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED}">${footer}</td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

export function signInEmail({ link, minutes = 15 }) {
  const subject = 'Your sign-in link';
  const text = `Feedback by Bright Kumedzro (https://www.brightkumedzro.com)

Sign in to Feedback:
${link}

The link works once and expires in ${minutes} minutes.
Didn’t ask for this? Ignore this email and nothing happens.
`;
  const html = shell({
    preheader: `Your sign-in link works once and expires in ${minutes} minutes.`,
    body: `<h1 style="margin:0 0 12px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:700;letter-spacing:-0.02em;color:${INK}">Sign in to Feedback</h1>
      <p style="margin:0;color:${BODY}">Press the button to finish signing in. Feedback is made by Bright Kumedzro.</p>
      ${button(link, 'Sign in')}
      <p style="margin:20px 0 0;font-size:14px;line-height:22px;color:${MUTED}">The link works once and expires in ${minutes} minutes. Didn’t ask for this? Ignore this email and nothing happens.</p>
      <p style="margin:24px 0 0;padding-top:20px;border-top:1px solid ${LINE};font-size:12px;line-height:18px;color:${MUTED}">Button not working? Copy this link into your browser:<br><a href="${esc(link)}" style="color:${MUTED};word-break:break-all">${esc(link)}</a></p>`,
    footer: `<a href="https://www.brightkumedzro.com" style="color:${MUTED}">Feedback by Bright Kumedzro</a>`,
  });
  return { subject, text, html };
}

const when = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';

export function alertEmail({ site, f, link, at = new Date() }) {
  const face = f.rating ? `${FACES[f.rating]} ${f.rating}/5 ${NAMES[f.rating]}` : 'No rating';
  const device = [f.device, f.os, f.browser].filter(Boolean).join(' · ');
  const subject = `New feedback on ${site.name}${f.rating ? ' ' + FACES[f.rating] : ''}`;
  const text = [
    `New feedback on ${site.name}`, '',
    face, '',
    f.message || '(no message)', '',
    f.page ? `Page: ${f.page}` : '', device ? `Device: ${device}` : '', `Time: ${when(at)}`,
    f.email ? `From: ${f.email} (reply to this email to answer them directly)` : 'No email left, so you cannot reply.',
    '', `Open inbox: ${link}`, '',
    'Turn these alerts off in the Integrations tab (Email alerts).', 'Feedback by Bright Kumedzro: https://www.brightkumedzro.com',
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');
  const row = (k, v) => (v ? `<tr><td style="padding:6px 16px 6px 0;font-size:13px;line-height:20px;color:${MUTED};white-space:nowrap;vertical-align:top">${k}</td><td style="padding:6px 0;font-size:14px;line-height:20px;color:${BODY};word-break:break-word">${esc(v)}</td></tr>` : '');
  const html = shell({
    preheader: `${f.rating ? face + ': ' : ''}${(f.message || 'No message').slice(0, 90)}`,
    body: `<p style="margin:0 0 6px;font-size:13px;line-height:20px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:${MUTED}">New feedback</p>
      <h1 style="margin:0 0 20px;font-family:${FONT};font-size:24px;line-height:30px;font-weight:700;letter-spacing:-0.02em;color:${INK}">${esc(site.name)}</h1>
      <p style="margin:0 0 16px"><span style="display:inline-block;padding:7px 16px;border-radius:999px;border:2px solid ${RAMP[f.rating] || LINE};font-size:17px;line-height:24px;font-weight:600;color:${INK}">${esc(face)}</span></p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${GROUND}" style="background:${GROUND};border-left:3px solid ${ACCENT};border-radius:10px;padding:16px 18px;font-size:16px;line-height:26px;color:${INK};white-space:pre-wrap;word-break:break-word">${esc(f.message || '(no message)')}</td></tr></table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0">${row('Page', f.page)}${row('Device', device)}${row('Time', when(at))}${row('From', f.email)}</table>
      ${f.email ? `<p style="margin:14px 0 0;font-size:14px;line-height:22px;color:${MUTED}">Hit Reply and your answer goes straight to ${esc(f.email)}.</p>` : `<p style="margin:14px 0 0;font-size:14px;line-height:22px;color:${MUTED}">They did not leave an email, so there is nobody to reply to.</p>`}
      ${button(link, 'Open inbox')}`,
    footer: `You get this because email alerts are on for ${esc(site.name)}. Turn them off in the site's Integrations tab (Email alerts).<br><a href="https://www.brightkumedzro.com" style="color:${MUTED}">Feedback by Bright Kumedzro</a>`,
  });
  return { subject, text, html };
}
