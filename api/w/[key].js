/* Public widget config: GET /api/w/:key -> { name, theme, badge }. Called from any site, so CORS is open and nothing
   about the owner is returned. `badge` is decided here, by the site's plan: the embed can't switch it off. */
import { db } from '../../lib/db.js';
import { json, hit, ipHash } from '../../lib/http.js';
import { KEY } from '../../lib/site.js';

const CONFIG_PER_MINUTE = 120;

export const DEMO = { name: 'Demo', theme: { color: '#33adff', position: 'bottom-right', label: 'Feedback', icon: 'face', faces: 'hand', radius: 14, mode: 'auto', title: 'Send feedback', nudge: 'subtle' }, badge: true };

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  const key = String(req.query?.key || new URL(req.url, 'http://x').pathname.split('/').pop());
  // 60 s, and no stale-while-revalidate: pausing a site must take effect within about a minute
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
  if (key === 'demo') return json(res, 200, DEMO);
  if (!KEY.test(key)) { res.setHeader('Cache-Control', 'public, max-age=60'); return json(res, 404, { error: 'not found' }); }
  try {
    const q = await db();
    // a query string defeats the CDN cache, so a generous per-visitor limit stands in front of the database (IPv6 by /64)
    if ((await hit(q, 'cf:' + ipHash(req), 60)) > CONFIG_PER_MINUTE) { res.setHeader('Cache-Control', 'no-store'); return json(res, 429, { error: 'rate' }); }
    const [s] = await q`SELECT name, theme, plan, active, (last_config_at IS NULL OR last_config_at < now() - interval '1 hour') AS stale FROM sites WHERE public_key = ${key}`;
    if (!s) { res.setHeader('Cache-Control', 'public, max-age=60'); return json(res, 404, { error: 'not found' }); }
    // remember that the snippet is live: written only when the stored time is over an hour old (the dashboard preview does not count)
    if (s.stale && !new URL(req.url, 'http://x').searchParams.has('preview')) await q`UPDATE sites SET last_config_at = now() WHERE public_key = ${key} AND (last_config_at IS NULL OR last_config_at < now() - interval '1 hour')`.catch(() => {});
    // paused: 410, so the widget (old and new versions alike) renders nothing. The dashboard preview asks with ?preview=1.
    if (!s.active && !new URL(req.url, 'http://x').searchParams.has('preview')) return json(res, 410, { error: 'paused' });
    return json(res, 200, { name: s.name, theme: s.theme || {}, badge: s.plan !== 'pro' });
  } catch (e) {
    console.error('config error', e?.code || e?.message);
    res.setHeader('Cache-Control', 'no-store');
    return json(res, 503, { error: 'unavailable' });
  }
}
