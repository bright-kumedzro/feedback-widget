/* Public widget config: GET /api/w/:key -> { name, theme, badge }. Called from any site, so CORS is open and nothing
   about the owner is returned. `badge` is decided here, by the site's plan: the embed can't switch it off. */
import { db } from '../../lib/db.js';
import { json } from '../../lib/http.js';
import { KEY } from '../../lib/site.js';

export const DEMO = { name: 'Demo', theme: { color: '#33adff', position: 'bottom-right', label: 'Feedback', icon: 'chat', radius: 14, mode: 'auto', title: 'Send feedback' }, badge: true };

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'GET') return json(res, 405, { error: 'method' });
  const key = String(req.query?.key || new URL(req.url, 'http://x').pathname.split('/').pop());
  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, stale-while-revalidate=3600');
  if (key === 'demo') return json(res, 200, DEMO);
  if (!KEY.test(key)) { res.setHeader('Cache-Control', 'public, max-age=60'); return json(res, 404, { error: 'not found' }); }
  try {
    const q = await db();
    const [s] = await q`SELECT name, theme, plan FROM sites WHERE public_key = ${key}`;
    if (!s) { res.setHeader('Cache-Control', 'public, max-age=60'); return json(res, 404, { error: 'not found' }); }
    return json(res, 200, { name: s.name, theme: s.theme || {}, badge: s.plan !== 'pro' });
  } catch (e) {
    console.error('config error', e?.code || e?.message);
    res.setHeader('Cache-Control', 'no-store');
    return json(res, 503, { error: 'unavailable' });
  }
}
