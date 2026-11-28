/* The two transactional emails, in Bright Kumedzro's light system: table layout, inline styles, 560 px card on a light
   grey ground, ink text, brand blue for actions, no web fonts, no tracking, one image (the logo). Each email leads with
   one clear next step. Every dynamic value goes through esc(). */
import { esc } from './mail.js';
import { APP_URL } from './http.js';

const FONT = "'Plus Jakarta Sans', -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const INK = '#0c0c0c', BODY = '#3f3f46', MUTED = '#71717a', LINE = '#e4e4e7', GROUND = '#f4f4f5', ACCENT = '#33adff';
const FACES = ['', '😠', '🙁', '😐', '🙂', '😍'];
const NAMES = ['', 'Awful', 'Poor', 'Okay', 'Good', 'Love it'];
const RAMP = ['', '#f87171', '#fbbf24', '#a1a1aa', '#4ade80', '#33adff'];   // the one rating scale, as in the dashboard
const TINT = ['', '#fef2f2', '#fffbeb', '#f4f4f5', '#f0fdf4', '#eff8ff'];   // the same scale, as soft backgrounds
const HEAD = ['New message', 'Someone is unhappy', 'Someone had a rough time', 'Mixed feelings', 'Someone liked it', 'Someone loved it'];

const p = (html, style = '') => `<p style="margin:0;${style}">${html}</p>`;

function button(href, label, { primary = true } = {}) {
  // a padded link with a background works everywhere; the table cell carries the colour for clients that strip link styles
  const bg = primary ? ACCENT : '#ffffff', fg = primary ? '#04121c' : INK, border = primary ? ACCENT : LINE;
  return `<td align="center" bgcolor="${bg}" style="background:${bg};border:1px solid ${border};border-radius:999px">
      <a href="${esc(href)}" target="_blank" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:15px;font-weight:700;line-height:20px;color:${fg};text-decoration:none;border-radius:999px">${esc(label)}</a></td>`;
}
const buttons = (...cells) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 4px"><tr>${cells.filter(Boolean).join('<td style="width:10px">&nbsp;</td>')}</tr></table>`;

const chip = (text, bg = GROUND, fg = BODY) => `<span style="display:inline-block;margin:0 6px 6px 0;padding:5px 12px;border-radius:999px;background:${bg};font-size:13px;line-height:18px;font-weight:600;color:${fg};white-space:nowrap">${text}</span>`;

// numbered next steps: a small blue disc with the number, then a bold lead and a quiet line
function steps(items) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${items.map(([lead, line], i) => `<tr>
      <td width="34" style="width:34px;padding:10px 0;vertical-align:top"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td align="center" bgcolor="${ACCENT}" style="width:24px;height:24px;background:${ACCENT};border-radius:999px;font-family:${FONT};font-size:12px;line-height:24px;font-weight:800;color:#04121c">${i + 1}</td></tr></table></td>
      <td style="padding:10px 0;vertical-align:top;font-family:${FONT};font-size:15px;line-height:22px;color:${BODY}"><strong style="color:${INK}">${lead}</strong>${line ? `<br><span style="font-size:14px;color:${MUTED}">${line}</span>` : ''}</td>
    </tr>`).join('')}</table>`;
}

// a soft panel with a small uppercase label and an optional priority chip
const panel = (label, inner, { bg = GROUND, badge = '' } = {}) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0"><tr><td bgcolor="${bg}" style="background:${bg};border-radius:16px;padding:18px 20px 10px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td style="font-family:${FONT};font-size:12px;line-height:18px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${MUTED}">${label}</td>
        ${badge ? `<td align="right">${badge}</td>` : ''}
      </tr></table>
      ${inner}
    </td></tr></table>`;

function shell({ preheader, body, footer, stripe = ACCENT }) {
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
    <tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${LINE};border-top:4px solid ${stripe};border-radius:20px;padding:32px 32px 30px;font-family:${FONT};color:${BODY};font-size:16px;line-height:26px">
      ${body}
    </td></tr>
    <tr><td style="padding:22px 8px 0;font-family:${FONT};font-size:13px;line-height:20px;color:${MUTED}">${footer}</td></tr>
  </table>
</td></tr></table>
</body></html>`;
}

const eyebrow = (t) => p(esc(t), `margin:0 0 8px;font-size:12px;line-height:18px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${MUTED}`);
const h1 = (html) => `<h1 style="margin:0 0 10px;font-family:${FONT};font-size:26px;line-height:32px;font-weight:800;letter-spacing:-0.02em;color:${INK}">${html}</h1>`;
const brandFooter = `<a href="https://www.brightkumedzro.com" style="color:${MUTED}">Feedback by Bright Kumedzro</a>`;

/* Sign-in: one button. First-timers also get the three steps that follow, so the email doubles as a welcome. */
export function signInEmail({ link, minutes = 15, firstTime = false }) {
  const subject = 'Your sign-in link';
  const text = [
    'Feedback by Bright Kumedzro (https://www.brightkumedzro.com)', '',
    'Sign in to Feedback:', link, '',
    `The link works once and expires in ${minutes} minutes.`,
    'Didn’t ask for this? Ignore this email and nothing happens. Nobody can sign in without this link.',
    ...(firstTime ? ['', 'What happens next:', '1. Add your site (its name and web address).', '2. Paste one line of code before </body> on your site.', '3. Feedback lands in your inbox, and in your email if you want it.'] : []),
  ].join('\n') + '\n';
  const html = shell({
    preheader: `Tap to sign in. The link works once and expires in ${minutes} minutes.`,
    body: `${eyebrow(firstTime ? 'Welcome' : 'Sign in')}
      ${h1(firstTime ? 'You’re one tap away' : 'Here’s your sign-in link')}
      ${p('Press the button to finish signing in to Feedback.', `color:${BODY}`)}
      ${buttons(button(link, 'Sign in to Feedback'))}
      <div style="margin:14px 0 0">${chip(`⏱&nbsp; Expires in ${minutes} minutes`)}${chip('🔒&nbsp; Works once')}</div>
      ${firstTime ? panel('What happens next', steps([
        ['Add your site', 'Just its name and web address.'],
        ['Paste one line of code', 'Before &lt;/body&gt; on your site. It ticks itself off the moment it loads.'],
        ['Watch feedback arrive', 'In your inbox, and by email if you want it.'],
      ]), { bg: TINT[5] }) : ''}
      ${panel('Didn’t ask for this?', p('Ignore this email and nothing happens. Nobody can sign in without this link.', `padding:6px 0 10px;font-size:14px;line-height:22px;color:${BODY}`))}
      ${p(`Button not working? Copy this link into your browser:<br><a href="${esc(link)}" style="color:${MUTED};word-break:break-all">${esc(link)}</a>`, `margin:24px 0 0;font-size:12px;line-height:18px;color:${MUTED}`)}`,
    footer: brandFooter,
  });
  return { subject, text, html };
}

const when = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
const firstName = (email) => {
  const n = String(email || '').split('@')[0].split(/[._+-]/)[0].replace(/\d+/g, '');
  return n.length >= 2 && n.length <= 20 ? n[0].toUpperCase() + n.slice(1).toLowerCase() : '';
};

/* What to do about this piece of feedback: a priority and two or three steps, chosen by rating and by whether
   the visitor left an email. Kept in one place so the HTML and plain-text parts say the same thing. */
function nextSteps(f) {
  const r = f.rating || 0, canReply = !!f.email;
  const priority = r && r <= 2 ? ['Needs attention', '#b91c1c', '#fee2e2'] : r >= 4 ? ['Nice one', '#15803d', '#dcfce7'] : ['Worth a look', '#3f3f46', '#e4e4e7'];
  const out = [];
  if (canReply) {
    if (r && r <= 2) out.push(['Reply today', 'Hit Reply: it goes straight to them. A quick answer often wins people back.']);
    else if (r >= 4) out.push(['Say thanks', 'Hit Reply, and ask if you can quote them on your site.']);
    else out.push(['Ask what would make it better', 'Hit Reply: it goes straight to them.']);
  }
  if (f.page && r && r <= 3) out.push(['Check the page they were on', 'Try what they tried, on the same kind of device.']);
  if (r >= 4 && !canReply) out.push(['Keep what worked', 'Note what they liked, so the next change doesn’t lose it.']);
  out.push(['Mark it done', canReply ? 'Once it’s handled, so your inbox shows what’s left.' : 'They left no email, so there’s nobody to reply to. Mark it done once you’ve acted on it.']);
  return { priority, steps: out };
}

export function alertEmail({ site, f, link, at = new Date() }) {
  const r = f.rating || 0;
  const face = r ? `${FACES[r]} ${r}/5 ${NAMES[r]}` : 'No rating';
  const device = [f.device, f.os, f.browser].filter(Boolean).join(' · ');
  const { priority, steps: todo } = nextSteps(f);
  const subject = `New feedback on ${site.name}${r ? ' ' + FACES[r] : ''}`;
  const text = [
    `New feedback on ${site.name}`, '',
    face, '',
    f.message || '(no message)', '',
    f.page ? `Page: ${f.page}` : '', device ? `Device: ${device}` : '', `Time: ${when(at)}`,
    f.email ? `From: ${f.email} (reply to this email to answer them directly)` : 'No email left, so you cannot reply.',
    '', `What to do next (${priority[0]}):`, ...todo.map(([lead, line], i) => `${i + 1}. ${lead}. ${line}`),
    '', `Open inbox: ${link}`, '',
    'Turn these alerts off in the Integrations tab (Email alerts).', 'Feedback by Bright Kumedzro: https://www.brightkumedzro.com',
  ].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n');

  const row = (k, v, href) => (v ? `<tr><td style="padding:5px 16px 5px 0;font-size:13px;line-height:20px;color:${MUTED};white-space:nowrap;vertical-align:top">${k}</td><td style="padding:5px 0;font-size:14px;line-height:20px;color:${BODY};word-break:break-word">${href ? `<a href="${esc(href)}" style="color:${BODY}">${esc(v)}</a>` : esc(v)}</td></tr>` : '');
  const pageHref = /^https?:\/\//i.test(f.page || '') ? f.page : null;
  const name = firstName(f.email);
  const replyHref = f.email ? `mailto:${f.email}?subject=${encodeURIComponent(`Re: your feedback on ${site.name}`)}` : null;
  const badge = chip(priority[0], priority[2], priority[1]);

  const html = shell({
    stripe: RAMP[r] || ACCENT,
    preheader: `${r ? face + ': ' : ''}${(f.message || 'No message').slice(0, 90)}`,
    body: `${eyebrow(`New feedback · ${site.name}`)}
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 18px"><tr>
        <td style="vertical-align:middle;font-size:40px;line-height:44px;padding-right:14px">${r ? FACES[r] : '💬'}</td>
        <td style="vertical-align:middle"><div style="font-family:${FONT};font-size:24px;line-height:30px;font-weight:800;letter-spacing:-0.02em;color:${INK}">${HEAD[r]}</div>
          <div style="font-size:14px;line-height:20px;color:${MUTED}">${r ? `Rated ${r}/5, ${NAMES[r]}` : 'No rating given'}</div></td>
      </tr></table>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${GROUND}" style="background:${GROUND};border-left:3px solid ${RAMP[r] || ACCENT};border-radius:10px;padding:16px 18px;font-size:16px;line-height:26px;color:${INK};white-space:pre-wrap;word-break:break-word">${esc(f.message || '(no message)')}</td></tr></table>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0">${row('From', f.email)}${row('Page', f.page, pageHref)}${row('Device', device)}${row('Time', when(at))}</table>
      ${panel('What to do next', steps(todo.map(([lead, line]) => [esc(lead), esc(line)])), { bg: TINT[r] || GROUND, badge })}
      ${buttons(replyHref && button(replyHref, name ? `Reply to ${name}` : 'Reply'), button(link, 'Open inbox', { primary: !replyHref }))}`,
    footer: `You get this because email alerts are on for ${esc(site.name)}. Turn them off in the site's Integrations tab (Email alerts).<br>${brandFooter}`,
  });
  return { subject, text, html };
}
