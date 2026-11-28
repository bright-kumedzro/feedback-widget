/* Outbound requests to URLs an owner typed in. The owner is trusted to sign in, not to aim our server at our network:
   https only, port 443, a real hostname (no IP literals, no localhost-style names), every DNS answer must be a public
   address, the connection is pinned to the address we vetted (no DNS rebinding), and redirects are never followed.
   FEEDBACK_ALLOW_LOCAL=1 (tests and the local e2e only) relaxes all of it so a capture server on localhost can be used. */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import https from 'node:https';
import http from 'node:http';

const local = () => process.env.FEEDBACK_ALLOW_LOCAL === '1';

let resolver = (host) => lookup(host, { all: true, verbatim: true });
export function __setResolver(fn) { resolver = fn || ((host) => lookup(host, { all: true, verbatim: true })); }
let transport = null;
export function __setTransport(fn) { transport = fn; }

export function privateV4(ip) {
  const [a, b, c] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 0 && c === 0) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) ||
    (a === 192 && b === 0 && c === 2) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
}
export function privateIp(ip) {
  const v = isIP(ip);
  if (v === 4) return privateV4(ip);
  if (v !== 6) return true;
  const x = ip.toLowerCase();
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(x) || /^::(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  if (m) return privateV4(m[1]);
  const mh = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(x);
  if (mh) { const n = (parseInt(mh[1], 16) << 16) | parseInt(mh[2], 16); return privateV4([n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255].join('.')); }
  const first = parseInt(x.split(':')[0] || '0', 16);
  return x === '::' || x === '::1' || (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00 ||
    x.startsWith('2001:db8') || x.startsWith('64:ff9b') || x.startsWith('100::') || x.startsWith('2002:');
}

const BAD_NAME = /(^|\.)(localhost|local|internal|localdomain|home|lan|corp)$/i;

/* Shape check, no network. Returns { ok, error?, url? }. */
export function checkUrl(input, kind = 'webhook') {
  let u;
  try { u = new URL(String(input).trim()); } catch { return { ok: false, error: 'That is not a valid URL.' }; }
  if (String(input).length > 500) return { ok: false, error: 'That URL is too long.' };
  if (u.username || u.password) return { ok: false, error: 'The URL must not contain a username or password.' };
  const host = u.hostname.toLowerCase();
  if (local() && /^(localhost|127\.0\.0\.1)$/.test(host) && /^https?:$/.test(u.protocol)) return { ok: true, url: u };
  if (u.protocol !== 'https:') return { ok: false, error: 'The URL must start with https://.' };
  if (u.port && u.port !== '443') return { ok: false, error: 'Only the standard HTTPS port is allowed.' };
  if (isIP(host) || host.startsWith('[') || /^\d+$/.test(host.split('.').pop())) return { ok: false, error: 'Use a hostname, not an IP address.' };
  if (!host.includes('.') || BAD_NAME.test(host)) return { ok: false, error: 'That hostname is not allowed.' };
  if (kind === 'slack' && !(host === 'hooks.slack.com' && u.pathname.startsWith('/services/'))) return { ok: false, error: 'Paste a Slack Incoming Webhook URL (https://hooks.slack.com/services/...).' };
  if (kind === 'discord' && !(['discord.com', 'discordapp.com'].includes(host) && u.pathname.startsWith('/api/webhooks/'))) return { ok: false, error: 'Paste a Discord webhook URL (https://discord.com/api/webhooks/...).' };
  return { ok: true, url: u };
}

/* Resolve and vet. Returns { ok, addresses } or { ok:false, error }. */
export async function vetHost(u) {
  if (local() && /^(localhost|127\.0\.0\.1)$/.test(u.hostname)) return { ok: true, addresses: [{ address: '127.0.0.1', family: 4 }] };
  let addrs;
  try { addrs = await resolver(u.hostname); } catch { return { ok: false, error: 'That hostname does not resolve.' }; }
  if (!addrs?.length) return { ok: false, error: 'That hostname does not resolve.' };
  if (addrs.some((a) => privateIp(a.address))) return { ok: false, error: 'That hostname points at a private or internal address.' };
  return { ok: true, addresses: addrs };
}

export async function validateUrl(input, kind) {
  const c = checkUrl(input, kind);
  if (!c.ok) return c;
  const v = await vetHost(c.url);
  return v.ok ? { ok: true, url: c.url.toString() } : v;
}

const MAX_BODY = 16_000, MAX_RESP = 2_000;

/* POST a body to a vetted URL. Never follows redirects. Resolves { status, text } or throws (timeout, refused, blocked). */
export async function safePost(urlStr, body, headers = {}, { timeoutMs = 5000 } = {}) {
  if (Buffer.byteLength(body) > MAX_BODY) throw new Error('payload too large');
  const c = checkUrl(urlStr);
  if (!c.ok) throw new Error('blocked url');
  const v = await vetHost(c.url);           // checked again at send time: DNS may have changed since the owner added it
  if (!v.ok) throw new Error('blocked address');
  const target = v.addresses[0];
  if (transport) {
    return withTimeout(transport({ url: c.url.toString(), body, headers, address: target.address }), timeoutMs);
  }
  const mod = c.url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = mod.request({
      method: 'POST', hostname: c.url.hostname, port: c.url.port || undefined, path: c.url.pathname + c.url.search,
      headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, timeout: timeoutMs,
      lookup: (_h, o, cb) => (o?.all ? cb(null, [{ address: target.address, family: target.family }]) : cb(null, target.address, target.family)),   // pin to the vetted address; TLS still checks the hostname
    }, (res) => {
      let text = '';
      res.on('data', (d) => { if (text.length < MAX_RESP) text += d; });
      res.on('end', () => resolve({ status: res.statusCode, text: text.slice(0, MAX_RESP) }));   // 3xx is returned as is, never followed
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.end(body);
  });
}

function withTimeout(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), ms); })]).finally(() => clearTimeout(t));
}
