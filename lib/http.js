import { createHash, createHmac } from 'node:crypto';

export const APP_URL = () => (process.env.APP_URL || 'https://feedback.brightkumedzro.com').replace(/\/$/, '');
export const sha256 = (s) => createHash('sha256').update(s).digest('hex');

export function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw Object.assign(new Error('SESSION_SECRET not set'), { code: 'NO_SECRET' });
  return s;
}

/* A salted hash of something personal (an IP, an email) for rate-limit keys. The salt rotates daily and is derived from
   SESSION_SECRET, so keys can't be reversed or linked across days, and the raw value is never stored. */
export function saltedHash(value, scope = '') {
  const day = new Date().toISOString().slice(0, 10);
  const salt = createHmac('sha256', secret()).update('salt:' + day).digest();
  return createHmac('sha256', salt).update(scope + '|' + value).digest('hex').slice(0, 32);
}

export function clientIp(req) {
  const h = req.headers || {};
  const x = (h['x-real-ip'] || h['x-forwarded-for'] || req.socket?.remoteAddress || '').toString();
  return x.split(',')[0].trim() || 'unknown';
}
export const ipHash = (req) => saltedHash(clientIp(req), 'ip');

export function json(res, code, obj) {
  if (!res.getHeader?.('Cache-Control')) res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.status(code).end(JSON.stringify(obj));
}

/* Body as an object. Vercel parses JSON for us; text/plain (what the widget sends, to skip CORS preflights) arrives as a string. */
export function readBody(req, max = 10_000) {
  let b = req.body;
  if (b == null) return null;
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') {
    if (b.length > max) return null;
    try { b = JSON.parse(b); } catch { return null; }
  } else if (JSON.stringify(b).length > max) return null;
  return b && typeof b === 'object' && !Array.isArray(b) ? b : null;
}

/* CSRF for the dashboard API: a JSON content type (cross-site forms can't send one without a preflight) and an Origin whose host is ours. */
export function sameOriginJson(req) {
  if (!/^application\/json/i.test(req.headers['content-type'] || '')) return false;
  const origin = req.headers.origin;
  if (!origin) return false;
  let host;
  try { host = new URL(origin).host; } catch { return false; }
  const mine = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().split(',')[0].trim();
  let app = ''; try { app = new URL(APP_URL()).host; } catch {}
  return host === mine || host === app;
}

/* Fixed-window counter. Returns the new count; callers compare against their limit. */
export async function hit(q, key, windowSec) {
  const start = new Date(Math.floor(Date.now() / (windowSec * 1000)) * windowSec * 1000);
  const [r] = await q`INSERT INTO rate (key, window_start, n) VALUES (${key}, ${start.toISOString()}, 1)
    ON CONFLICT (key, window_start) DO UPDATE SET n = rate.n + 1 RETURNING n`;
  if (Math.random() < 0.01) await q`DELETE FROM rate WHERE window_start < now() - interval '40 days'`.catch(() => {});
  return r.n;
}

export const clean = (s, max) => (typeof s === 'string' ? s.replace(/\u0000/g, '').trim().slice(0, max) : '');
