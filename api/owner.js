/* The dashboard API. One function, routed by path:
     GET    /api/owner/me
     GET    /api/owner/sites                      POST /api/owner/sites {name, domains}
     GET    /api/owner/sites/:id                  PATCH {name?, domains?, theme?, alert_email?}   DELETE
     GET    /api/owner/sites/:id/feedback?status=&rating=&before=&limit=
     GET    /api/owner/sites/:id/export.csv?status=&rating=
     PATCH  /api/owner/feedback/:id {status}      DELETE /api/owner/feedback/:id
     PATCH sites/:id also takes {active} (pause / resume); DELETE sites/:id needs {confirm: "<site name>"}
     GET/POST /api/owner/sites/:id/integrations {kind, url}     PATCH/DELETE /api/owner/integrations/:id {enabled}
     POST /api/owner/integrations/:id/test                      POST /api/owner/integrations/:id/secret (webhooks: new signing secret)
   Every route needs a valid session, and every query is scoped to sites the signed-in owner is a member of. */
import { randomBytes } from 'node:crypto';
import { db } from '../lib/db.js';
import { json, readBody, sameOriginJson, clean, hit } from '../lib/http.js';
import { getOwner } from '../lib/auth.js';
import { normDomains, sanitizeTheme, planOf, monthKey } from '../lib/site.js';
import { toCsv } from '../lib/csv.js';
import { validateUrl } from '../lib/ssrf.js';
import { KINDS, integrationsAllowed, newSecret, maskUrl, deliverOne, SAMPLE } from '../lib/deliver.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_SITES = 20;

export default async function handler(req, res) {
  try {
    const owner = await getOwner(req);
    if (!owner) return json(res, 401, { error: 'sign in' });
    const mutating = req.method !== 'GET' && req.method !== 'HEAD';
    if (mutating && !sameOriginJson(req)) return json(res, 403, { error: 'forbidden' });
    const q = await db();
    const path = ownerPath(req);
    const [a, id, b] = path;
    const m = req.method;

    if (a === 'me' && !id && m === 'GET') return json(res, 200, { email: owner.email });

    if (a === 'sites' && !id) {
      if (m === 'GET') return json(res, 200, { sites: await listSites(q, owner.id) });
      if (m === 'POST') return await createSite(q, owner, req, res);
    }
    if (a === 'sites' && id) {
      if (!UUID.test(id)) return json(res, 404, { error: 'not found' });
      if (!b) {
        if (m === 'GET') return await getSite(q, owner, id, res);
        if (m === 'PATCH') return await patchSite(q, owner, id, req, res);
        if (m === 'DELETE') {
          const s = await mySite(q, owner.id, id);
          if (!s) return json(res, 404, { error: 'not found' });
          if (readBody(req, 500)?.confirm !== s.name) return json(res, 400, { error: 'Type the site name to confirm.' });
          await q`DELETE FROM sites WHERE id = ${id} AND id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id})`;   // feedback and integrations cascade
          return json(res, 200, { ok: true });
        }
      }
      if (b === 'feedback' && m === 'GET') return await listFeedback(q, owner, id, req, res);
      if (b === 'export.csv' && m === 'GET') return await exportCsv(q, owner, id, req, res);
      if (b === 'integrations') {
        if (m === 'GET') return await listIntegrations(q, owner, id, res);
        if (m === 'POST') return await addIntegration(q, owner, id, req, res);
      }
    }
    if (a === 'integrations' && id && UUID.test(id)) {
      if (!b && m === 'PATCH') return await patchIntegration(q, owner, id, req, res);
      if (!b && m === 'DELETE') {
        const r = await q`DELETE FROM integrations WHERE id = ${id} AND site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id}) RETURNING id`;
        return r.length ? json(res, 200, { ok: true }) : json(res, 404, { error: 'not found' });
      }
      if (b === 'test' && m === 'POST') return await testIntegration(q, owner, id, res);
      if (b === 'secret' && m === 'POST') return await regenSecret(q, owner, id, res);
    }
    if (a === 'feedback' && id === 'bulk' && !b && m === 'POST') {   // {ids:[...], action:'done'|'new'|'delete'}, only rows on the owner's sites
      if ((await hit(q, 'bk:' + owner.id, 60)) > 60) return json(res, 429, { error: 'Slow down: too many bulk actions in a minute.' });
      const body = readBody(req, 6000);
      const ids = Array.isArray(body?.ids) ? body.ids.filter((x) => typeof x === 'string' && UUID.test(x)).slice(0, 100) : [];
      if (!ids.length || !['done', 'new', 'delete'].includes(body.action)) return json(res, 400, { error: 'bad request' });
      const r = body.action === 'delete'
        ? await q`DELETE FROM feedback WHERE id = ANY(${ids}::uuid[]) AND site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id}) RETURNING id`
        : await q`UPDATE feedback SET status = ${body.action} WHERE id = ANY(${ids}::uuid[]) AND site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id}) RETURNING id`;
      return json(res, 200, { count: r.length });
    }
    if (a === 'feedback' && id && !b && UUID.test(id)) {
      if (m === 'PATCH') {
        const status = readBody(req, 200)?.status;
        if (status !== 'new' && status !== 'done') return json(res, 400, { error: 'status' });
        const r = await q`UPDATE feedback SET status = ${status}
          WHERE id = ${id} AND site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id}) RETURNING id, status`;
        return r.length ? json(res, 200, r[0]) : json(res, 404, { error: 'not found' });
      }
      if (m === 'DELETE') {
        const r = await q`DELETE FROM feedback WHERE id = ${id} AND site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id}) RETURNING id`;
        return r.length ? json(res, 200, { ok: true }) : json(res, 404, { error: 'not found' });
      }
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    console.error('owner api error', e?.code || e?.message || 'unknown');
    return json(res, e?.code === 'NO_DB' || e?.code === 'NO_SECRET' ? 503 : 500, { error: 'unavailable' });
  }
}

const monthStart = () => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString(); };

async function listSites(q, ownerId) {
  const sites = await q`SELECT s.id, s.name, s.public_key, s.domains, s.plan, s.active, s.created_at, (s.last_config_at IS NOT NULL) AS seen,
      (SELECT count(*)::int FROM feedback f WHERE f.site_id = s.id AND f.status = 'new') AS new_count,
      (SELECT count(*)::int FROM feedback f WHERE f.site_id = s.id) AS total,
      (SELECT round(avg(f.rating)::numeric, 1)::float FROM feedback f WHERE f.site_id = s.id AND f.rating IS NOT NULL) AS avg_rating,
      (SELECT f.message FROM feedback f WHERE f.site_id = s.id ORDER BY f.created_at DESC LIMIT 1) AS latest_message,
      (SELECT f.rating FROM feedback f WHERE f.site_id = s.id ORDER BY f.created_at DESC LIMIT 1) AS latest_rating,
      (SELECT f.created_at FROM feedback f WHERE f.site_id = s.id ORDER BY f.created_at DESC LIMIT 1) AS latest_at
    FROM sites s JOIN site_members m ON m.site_id = s.id WHERE m.owner_id = ${ownerId} ORDER BY s.created_at`;
  // 30-day series per site, oldest first, today last (UTC days)
  const days = [...Array(30)].map((_, i) => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10));
  const rows = await q`SELECT f.site_id, to_char(f.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD') AS d, count(*)::int AS n FROM feedback f
    WHERE f.created_at >= ${days[0] + 'T00:00:00Z'}::timestamptz AND f.site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${ownerId}) GROUP BY 1, 2`;
  return sites.map((s) => ({ ...s, series: days.map((d) => rows.find((r) => r.site_id === s.id && r.d === d)?.n || 0), installed: s.seen || s.total > 0 }));
}

async function mySite(q, ownerId, id) {
  const [s] = await q`SELECT s.id, s.name, s.public_key, s.domains, s.theme, s.plan, s.alert_email, s.active, s.created_at, (s.last_config_at IS NOT NULL) AS seen
    FROM sites s JOIN site_members m ON m.site_id = s.id WHERE s.id = ${id} AND m.owner_id = ${ownerId}`;
  return s || null;
}

async function createSite(q, owner, req, res) {
  const body = readBody(req, 2000);
  const name = clean(body?.name, 60);
  const domains = normDomains(body?.domains ?? []);
  if (!name) return json(res, 400, { error: 'Give the site a name.' });
  if (!domains) return json(res, 400, { error: 'Domains look wrong. Use hostnames like example.com or *.example.com.' });
  const [{ n }] = await q`SELECT count(*)::int AS n FROM site_members WHERE owner_id = ${owner.id}`;
  if (n >= MAX_SITES) return json(res, 400, { error: 'Site limit reached.' });
  const key = randomBytes(12).toString('base64url');
  const [s] = await q`INSERT INTO sites (owner_id, public_key, name, domains) VALUES (${owner.id}, ${key}, ${name}, ${domains}::text[])
    RETURNING id, name, public_key, domains, theme, plan, alert_email, active, created_at`;
  await q`INSERT INTO site_members (site_id, owner_id, role) VALUES (${s.id}, ${owner.id}, 'owner')`;
  return json(res, 201, s);
}

async function getSite(q, owner, id, res) {
  const s = await mySite(q, owner.id, id);
  if (!s) return json(res, 404, { error: 'not found' });
  const [u] = await q`SELECT count(*)::int AS month FROM feedback WHERE site_id = ${id} AND created_at >= ${monthStart()}`;
  const [missed] = await q`SELECT COALESCE(sum(n), 0)::int AS n FROM rate WHERE key = ${'cap:' + id + ':' + monthKey()}`;
  const [c] = await q`SELECT count(*) FILTER (WHERE status = 'new')::int AS new_count, count(*)::int AS total,
      round(avg(rating)::numeric, 1)::float AS avg_rating, max(created_at) AS last_at FROM feedback WHERE site_id = ${id}`;
  const { seen, ...site } = s;
  return json(res, 200, { ...site, ...c, installed: seen || c.total > 0, usage: { month: u.month, cap: planOf(s.plan).month, missed: missed.n } });
}

async function patchSite(q, owner, id, req, res) {
  const b = readBody(req, 4000);
  if (!b) return json(res, 400, { error: 'bad body' });
  const name = 'name' in b ? clean(b.name, 60) : null;
  if ('name' in b && !name) return json(res, 400, { error: 'Give the site a name.' });
  const domains = 'domains' in b ? normDomains(b.domains) : null;
  if ('domains' in b && !domains) return json(res, 400, { error: 'Domains look wrong. Use hostnames like example.com or *.example.com.' });
  let theme = null;
  if ('theme' in b) { theme = sanitizeTheme(b.theme); if (!theme) return json(res, 400, { error: 'Theme has an invalid value.' }); theme = JSON.stringify(theme); }
  const alert = typeof b.alert_email === 'boolean' ? b.alert_email : null;
  const active = typeof b.active === 'boolean' ? b.active : null;
  const r = await q`UPDATE sites SET name = COALESCE(${name}::text, name), domains = COALESCE(${domains}::text[], domains),
      theme = COALESCE(${theme}::jsonb, theme), alert_email = COALESCE(${alert}::boolean, alert_email),
      active = COALESCE(${active}::boolean, active)
    WHERE id = ${id} AND id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id})
    RETURNING id, name, public_key, domains, theme, plan, alert_email, active`;
  return r.length ? json(res, 200, r[0]) : json(res, 404, { error: 'not found' });
}

/* Vercel's filesystem routing only matches one segment for a catch-all, so vercel.json rewrites /api/owner/:path* to
   /api/owner?__path=:path*. Read that first; fall back to the URL (local tools, direct calls). */
function ownerPath(req) {
  const q = req.query?.__path;
  const raw = q != null ? [].concat(q).join('/') : new URL(req.url, 'http://x').pathname.replace(/^\/api\/owner\/?/, '');
  return raw.split('/').filter(Boolean);
}

function filters(req) {
  const qs = req.query || {};
  const u = { get: (k) => (qs[k] == null ? null : String(qs[k])) };
  const status = ['new', 'done'].includes(u.get('status')) ? u.get('status') : null;
  const r = u.get('rating');
  const rating = /^[1-5]$/.test(r || '') ? Number(r) : null;
  const before = u.get('before') && !isNaN(Date.parse(u.get('before'))) ? new Date(u.get('before')).toISOString() : null;
  const limit = Math.min(50, Math.max(1, parseInt(u.get('limit'), 10) || 30));
  const term = (u.get('q') || '').trim().slice(0, 80);
  const search = term ? '%' + term.replace(/[\\%_]/g, (c) => '\\' + c) + '%' : null;   // LIKE wildcards in the term are escaped
  return { status, rating, before, limit, search };
}

async function listFeedback(q, owner, id, req, res) {
  if (!(await mySite(q, owner.id, id))) return json(res, 404, { error: 'not found' });
  const { status, rating, before, limit, search } = filters(req);
  const items = await q`SELECT id, rating, message, email, page_url, browser, os, device, viewport, lang, status, created_at FROM feedback
    WHERE site_id = ${id} AND (${status}::text IS NULL OR status = ${status}) AND (${rating}::int IS NULL OR rating = ${rating})
      AND (${before}::timestamptz IS NULL OR created_at < ${before}::timestamptz)
      AND (${search}::text IS NULL OR message ILIKE ${search} OR email ILIKE ${search} OR page_url ILIKE ${search})
    ORDER BY created_at DESC LIMIT ${limit}`;
  const next = items.length === limit ? new Date(items[items.length - 1].created_at).toISOString() : null;
  return json(res, 200, { items, next });
}

async function exportCsv(q, owner, id, req, res) {
  const s = await mySite(q, owner.id, id);
  if (!s) return json(res, 404, { error: 'not found' });
  const { status, rating, search } = filters(req);
  const rows = await q`SELECT id, rating, message, email, page_url, browser, os, device, viewport, lang, status, created_at FROM feedback
    WHERE site_id = ${id} AND (${status}::text IS NULL OR status = ${status}) AND (${rating}::int IS NULL OR rating = ${rating})
      AND (${search}::text IS NULL OR message ILIKE ${search} OR email ILIKE ${search} OR page_url ILIKE ${search})
    ORDER BY created_at DESC LIMIT 10000`;
  const file = 'feedback-' + (s.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'site') + '.csv';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).end(toCsv(rows));
}

// ---- integrations. A webhook's signing secret is returned once (on create or regenerate); URLs only ever come back masked.
const MAX_INTEGRATIONS = 10;
const shape = (i) => ({ id: i.id, kind: i.kind, url: maskUrl(i.url), enabled: i.enabled, last_status: i.last_status, last_at: i.last_at, last_error: i.last_error, created_at: i.created_at });

async function listIntegrations(q, owner, siteId, res) {
  const s = await mySite(q, owner.id, siteId);
  if (!s) return json(res, 404, { error: 'not found' });
  const list = await q`SELECT id, kind, url, enabled, last_status, last_at, last_error, created_at FROM integrations WHERE site_id = ${siteId} ORDER BY created_at`;
  return json(res, 200, { integrations: list.map(shape), allowed: integrationsAllowed(s.plan) });
}

async function addIntegration(q, owner, siteId, req, res) {
  const s = await mySite(q, owner.id, siteId);
  if (!s) return json(res, 404, { error: 'not found' });
  if (!integrationsAllowed(s.plan)) return json(res, 403, { error: 'Integrations are part of the Pro plan.' });
  const b = readBody(req, 2000);
  if (!b || !KINDS.includes(b.kind)) return json(res, 400, { error: 'Pick webhook, Slack or Discord.' });
  const v = await validateUrl(b.url, b.kind);
  if (!v.ok) return json(res, 400, { error: v.error });
  const [{ n }] = await q`SELECT count(*)::int AS n FROM integrations WHERE site_id = ${siteId}`;
  if (n >= MAX_INTEGRATIONS) return json(res, 400, { error: 'Integration limit reached for this site.' });
  const secret = b.kind === 'webhook' ? newSecret() : null;
  const [i] = await q`INSERT INTO integrations (site_id, kind, url, secret) VALUES (${siteId}, ${b.kind}, ${v.url}, ${secret})
    RETURNING id, kind, url, enabled, last_status, last_at, last_error, created_at`;
  return json(res, 201, { ...shape(i), secret });
}

async function myIntegration(q, owner, id) {
  const [i] = await q`SELECT i.id, i.kind, i.url, i.secret, i.site_id, s.name AS site_name, s.plan FROM integrations i JOIN sites s ON s.id = i.site_id
    WHERE i.id = ${id} AND i.site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id})`;
  return i || null;
}

async function patchIntegration(q, owner, id, req, res) {
  const enabled = readBody(req, 200)?.enabled;
  if (typeof enabled !== 'boolean') return json(res, 400, { error: 'enabled must be true or false' });
  const r = await q`UPDATE integrations SET enabled = ${enabled} WHERE id = ${id} AND site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id})
    RETURNING id, kind, url, enabled, last_status, last_at, last_error, created_at`;
  return r.length ? json(res, 200, shape(r[0])) : json(res, 404, { error: 'not found' });
}

async function testIntegration(q, owner, id, res) {
  const i = await myIntegration(q, owner, id);
  if (!i) return json(res, 404, { error: 'not found' });
  if ((await hit(q, 'ts:' + owner.id, 60)) > 5) return json(res, 429, { error: 'Slow down: 5 test sends a minute.' });   // each one is an outbound request from our servers
  const out = await deliverOne(i, { id: i.site_id, name: i.site_name }, SAMPLE(), { event: 'feedback.test', retryDelayMs: 200 });
  await q`UPDATE integrations SET last_status = ${out.ok ? 'ok' : 'failed'}, last_at = now(), last_error = ${out.ok ? null : out.error} WHERE id = ${id}`;
  return json(res, 200, out);
}

async function regenSecret(q, owner, id, res) {
  const secret = newSecret();
  const r = await q`UPDATE integrations SET secret = ${secret} WHERE id = ${id} AND kind = 'webhook' AND site_id IN (SELECT site_id FROM site_members WHERE owner_id = ${owner.id}) RETURNING id`;
  return r.length ? json(res, 200, { secret }) : json(res, 404, { error: 'not found' });
}
