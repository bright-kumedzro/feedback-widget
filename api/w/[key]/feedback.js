/* Public submit: POST /api/w/:key/feedback. Called from any site; the site's own allow-list of domains is the check.
   The widget sends text/plain (a "simple" request, so no CORS preflight on slow connections); JSON is accepted too.
   Answers 204 on success. Abuse controls, cheapest first: origin, honeypot, form-open time, field limits, then rate
   limits (per site+visitor/hour, per site/day) and the plan's monthly cap (429 {error:'cap'}). */
import { db } from '../../../lib/db.js';
import { json, readBody, clean, hit, ipHash, saltedHash, APP_URL } from '../../../lib/http.js';
import { sendMail, esc } from '../../../lib/mail.js';
import { hostAllowed, originHost, planOf, monthKey, KEY } from '../../../lib/site.js';

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const FACES = ['', 'Very bad', 'Bad', 'Okay', 'Good', 'Great'];
const PER_VISITOR_HOUR = 10;

function cors(res, origin) {
  res.setHeader('Vary', 'Origin');
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
}

function pageUrl(s) {
  try { const u = new URL(String(s)); if (!/^https?:$/.test(u.protocol)) return ''; return (u.origin + u.pathname).slice(0, 500); } catch { return ''; }   // never the query or hash
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const key = String(req.query?.key || '');
  if (!['POST', 'OPTIONS'].includes(req.method)) return json(res, 405, { error: 'method' });
  if (!KEY.test(key)) return json(res, 404, { error: 'not found' });
  const from = originHost(req);

  if (key === 'demo') {   // the landing page's live demo: accepted and thrown away
    cors(res, from?.origin);
    return res.status(204).end();
  }
  try {
    const q = await db();
    const [site] = await q`SELECT id, name, domains, plan, alert_email FROM sites WHERE public_key = ${key}`;
    if (!site) return json(res, 404, { error: 'not found' });
    // the allow-list: empty means any origin (setup mode); otherwise the page's hostname must match
    if (site.domains.length && !(from && hostAllowed(site.domains, from.host))) return json(res, 403, { error: 'origin' });
    cors(res, from?.origin);
    if (req.method === 'OPTIONS') return res.status(204).end();

    const b = readBody(req, 8000);
    if (!b) return json(res, 400, { error: 'bad body' });
    if (b.hp) return res.status(204).end();                                   // honeypot: look successful, store nothing
    const t = Number(b.t);
    if (!Number.isFinite(t) || t < 1500) return json(res, 400, { error: 'too fast' });

    const message = clean(b.message, 2000);
    if (typeof b.message === 'string' && b.message.trim().length > 2000) return json(res, 400, { error: 'too long' });
    const rating = b.rating == null || b.rating === '' ? null : Number(b.rating);
    if (rating !== null && !(Number.isInteger(rating) && rating >= 1 && rating <= 5)) return json(res, 400, { error: 'rating' });
    if (rating === null && !message) return json(res, 400, { error: 'empty' });
    let email = clean(b.email, 254).toLowerCase() || null;
    if (email && !EMAIL.test(email)) return json(res, 400, { error: 'email' });

    const plan = planOf(site.plan);
    const ih = ipHash(req);
    if ((await hit(q, `fv:${site.id}:${ih}`, 3600)) > PER_VISITOR_HOUR) return json(res, 429, { error: 'rate' });
    if ((await hit(q, `fd:${site.id}`, 86400)) > plan.day) return json(res, 429, { error: 'rate' });
    const start = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
    const [{ n }] = await q`SELECT count(*)::int AS n FROM feedback WHERE site_id = ${site.id} AND created_at >= ${start}`;
    if (n >= plan.month) {                                                   // over the plan's cap: not stored, counted so the owner sees what was missed
      await hit(q, `cap:${site.id}:${monthKey()}`, 40 * 86400).catch(() => {});
      return json(res, 429, { error: 'cap' });
    }

    const row = {
      page: pageUrl(b.page), browser: clean(b.browser, 60), os: clean(b.os, 60), device: clean(b.device, 20),
      viewport: clean(b.viewport, 20), lang: clean(b.lang, 20),
    };
    const [f] = await q`INSERT INTO feedback (site_id, rating, message, email, page_url, browser, os, device, viewport, lang, created_at)
      VALUES (${site.id}, ${rating}, ${message}, ${email}, ${row.page}, ${row.browser}, ${row.os}, ${row.device}, ${row.viewport}, ${row.lang}, date_trunc('milliseconds', now()))
      RETURNING id`;

    if (site.alert_email) {
      try { await alert(q, site, { rating, message, email, ...row, id: f.id }); }
      catch (e) { console.error('alert error', e?.message); }               // a failed email never fails the submission
    }
    return res.status(204).end();
  } catch (e) {
    console.error('submit error', e?.code || e?.message);
    return json(res, 503, { error: 'unavailable' });
  }
}

async function alert(q, site, f) {
  const owners = await q`SELECT o.email FROM site_members m JOIN owners o ON o.id = m.owner_id WHERE m.site_id = ${site.id}`;
  const face = f.rating ? `${f.rating}/5 ${FACES[f.rating]}` : 'No rating';
  const link = `${APP_URL()}/app#/site/${site.id}`;
  const meta = [f.device, f.os, f.browser].filter(Boolean).join(' · ');
  const lines = [f.message || '(no message)', '', face + (f.email ? ` · ${f.email}` : ''), f.page, meta, '', `Open the inbox: ${link}`];
  const html = `<div style="font:15px/1.5 system-ui,sans-serif;max-width:520px">
    <p style="white-space:pre-wrap;font-size:16px;margin:0 0 12px">${esc(f.message || '(no message)')}</p>
    <p style="color:#555;margin:0 0 4px">${esc(face)}${f.email ? ' · ' + esc(f.email) : ''}</p>
    <p style="color:#777;font-size:13px;margin:0 0 16px">${esc(f.page)}<br>${esc(meta)}</p>
    <p><a href="${esc(link)}">Open the inbox</a></p></div>`;
  for (const o of owners) {
    await sendMail({ to: o.email, subject: `New feedback on ${site.name}: ${f.rating ? '★'.repeat(f.rating) : 'message'}`, text: lines.join('\n'), html, replyTo: f.email });
  }
}
