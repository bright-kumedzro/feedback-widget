import { createHash, createHmac } from 'node:crypto';
import { isIP } from 'node:net';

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
/* The rate-limit bucket for an address: IPv4 as is, IPv6 by its /64 (a single subscriber gets a whole /64, so rotating
   addresses inside it must not buy a fresh limit). IPv4-mapped IPv6 (::ffff:1.2.3.4) counts as that IPv4 address. */
export function ipBucket(ip) {
  let x = String(ip || '').trim().toLowerCase().replace(/%.*$/, '').replace(/^\[|\]$/g, '');
  if (!x) return 'unknown';
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  if (mapped) x = mapped[1];
  const v = isIP(x);
  if (v === 4) return x;
  if (v !== 6) return x.slice(0, 64);
  let tail = [];
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  if (dotted) { const [a, b, c, d] = dotted[1].split('.').map(Number); tail = [((a << 8) | b).toString(16), ((c << 8) | d).toString(16)]; x = x.slice(0, -dotted[1].length) + tail.join(':'); }
  const [head, rest] = x.split('::');
  const h = head ? head.split(':') : [];
  const r = rest === undefined ? [] : rest ? rest.split(':') : [];
  const groups = rest === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - r.length)).fill('0'), ...r];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
export const ipHash = (req) => saltedHash(ipBucket(clientIp(req)), 'ip');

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
