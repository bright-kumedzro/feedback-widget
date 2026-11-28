/* Public submit: POST /api/w/:key/feedback. Called from any site; the site's own allow-list of domains is the check.
   The widget sends text/plain (a "simple" request, so no CORS preflight on slow connections); JSON is accepted too.
   Answers 204 on success. Abuse controls, cheapest first: origin, honeypot, form-open time, field limits, then rate
   limits (per site+visitor/hour, per site/day) and the plan's monthly cap (429 {error:'cap'}).
   TODO before public sign-up opens: the site key is public and Origin is spoofable, so add BotID or Cloudflare Turnstile
   here. Until then the per-hour caps on alert emails and integrations (notify) limit what a flood can cost an owner. */
import { db } from '../../../lib/db.js';
import { json, readBody, clean, hit, ipHash, saltedHash, APP_URL } from '../../../lib/http.js';
import { sendMail } from '../../../lib/mail.js';
import { alertEmail } from '../../../lib/emails.js';
import { deliverAll } from '../../../lib/deliver.js';
import { background } from '../../../lib/bg.js';
import { hostAllowed, originHost, planOf, monthKey, pageUrl, KEY } from '../../../lib/site.js';

const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;
const PER_VISITOR_HOUR = 10;                  // per site and visitor bucket (IPv4 address or IPv6 /64)
const ALERTS_PER_SITE_HOUR = 10, HOOKS_PER_SITE_HOUR = 30, ALERTS_GLOBAL_HOUR = 300;   // see notify()

function cors(res, origin) {
  res.setHeader('Vary', 'Origin');
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '86400');
  }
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
    const [site] = await q`SELECT id, name, domains, plan, alert_email, active FROM sites WHERE public_key = ${key}`;
    if (!site) return json(res, 404, { error: 'not found' });
    // the allow-list: empty means any origin (setup mode); otherwise the page's hostname must match
    if (site.domains.length && !(from && hostAllowed(site.domains, from.host))) return json(res, 403, { error: 'origin' });
    cors(res, from?.origin);
    if (req.method === 'OPTIONS') return res.status(204).end();
    if (!site.active) return json(res, 410, { error: 'paused' });   // paused by the owner: nothing is accepted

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
      RETURNING id, rating, message, email, page_url, browser, os, device, viewport, lang, created_at`;

    // email alert and integrations run side by side after the response (waitUntil on Vercel); neither can fail the submission
    await background(() => notify(q, site, f, { rating, message, email, ...row, id: f.id }), 'notify');
    return res.status(204).end();
  } catch (e) {
    console.error('submit error', e?.code || e?.message);
    return json(res, 503, { error: 'unavailable' });
  }
}

/* Stored feedback is always kept; only the pushes are capped, so a flood can't fill an owner's inbox or burn the shared Resend
   quota: alert emails 10/h per site and 300/h overall, integrations 30/h per site. */
async function notify(q, site, f, alertFields) {
  const withinCap = async (key, limit) => (await hit(q, key, 3600)) <= limit;
  await Promise.allSettled([
    site.alert_email && (await withinCap(`am:${site.id}`, ALERTS_PER_SITE_HOUR)) && (await withinCap('ag:all', ALERTS_GLOBAL_HOUR))
      ? alert(q, site, alertFields).catch((e) => console.error('alert error', e?.message)) : null,
    (await withinCap(`im:${site.id}`, HOOKS_PER_SITE_HOUR)) ? deliverAll(q, site, f) : null,
  ]);
}

async function alert(q, site, f) {
  const owners = await q`SELECT o.email FROM site_members m JOIN owners o ON o.id = m.owner_id WHERE m.site_id = ${site.id}`;
  const mail = alertEmail({ site, f: { ...f, page: f.page }, link: `${APP_URL()}/app#/site/${site.id}` });
  for (const o of owners) await sendMail({ to: o.email, ...mail, replyTo: f.email });
}
