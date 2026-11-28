/* Outbound requests to URLs an owner typed in. The owner is trusted to sign in, not to aim our server at our network:
   https only, port 443, a real hostname (no IP literals, no localhost-style names), every DNS answer must be a public
   address, the connection is pinned to the address we vetted (no DNS rebinding), and redirects are never followed.
   FEEDBACK_ALLOW_LOCAL=1 (tests and the local e2e only) relaxes all of it so a capture server on localhost can be used;
   it is ignored on Vercel and whenever NODE_ENV is production. */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import https from 'node:https';
import http from 'node:http';

const local = () => process.env.FEEDBACK_ALLOW_LOCAL === '1' && !process.env.VERCEL && process.env.NODE_ENV !== 'production';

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
/* Eight 16-bit groups of an IPv6 address (handles :: and a dotted IPv4 tail), or null. */
function groups6(x) {
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(x);
  if (dotted) { const [p, q, r, t] = dotted[1].split('.').map(Number); x = x.slice(0, -dotted[1].length) + ((p << 8) | q).toString(16) + ':' + ((r << 8) | t).toString(16); }
  const [head, rest, extra] = x.split('::');
  if (extra !== undefined) return null;
  const h = head ? head.split(':') : [], r = rest ? rest.split(':') : [];
  const g = rest === undefined ? h : [...h, ...new Array(Math.max(0, 8 - h.length - r.length)).fill('0'), ...r];
  const n = g.map((p) => parseInt(p, 16));
  return n.length === 8 && n.every((v) => v >= 0 && v <= 0xffff) ? n : null;
}

export function privateIp(ip) {
  const v = isIP(ip);
  if (v === 4) return privateV4(ip);
  if (v !== 6) return true;
  const g = groups6(ip.toLowerCase().replace(/%.*$/, ''));
  if (!g) return true;
  const v4 = (hi, lo) => privateV4([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
  const zero = (n) => g.slice(0, n).every((x) => x === 0);
  if (zero(6)) return true;                                                    // ::, ::1 and the whole IPv4-compatible ::/96 (::7f00:1)
  if (zero(5) && g[5] === 0xffff) return v4(g[6], g[7]);                       // IPv4-mapped ::ffff:a.b.c.d
  if (zero(4) && g[4] === 0xffff && g[5] === 0) return true;                   // ::ffff:0:0:0/96 (SIIT)
  if (g[0] === 0x64 && g[1] === 0xff9b) return true;                           // 64:ff9b::/32 NAT64 (and local-use 64:ff9b:1::/48)
  if (g[0] === 0x100 && g[1] === 0 && g[2] === 0 && g[3] === 0) return true;   // 100::/64 discard
  return (g[0] & 0xfe00) === 0xfc00 ||     // fc00::/7 unique local
    (g[0] & 0xffc0) === 0xfe80 ||          // fe80::/10 link local
    (g[0] & 0xffc0) === 0xfec0 ||          // fec0::/10 site local (deprecated)
    (g[0] & 0xff00) === 0xff00 ||          // ff00::/8 multicast
    (g[0] === 0x2001 && g[1] === 0) ||     // 2001::/32 Teredo
    (g[0] === 0x2001 && g[1] === 0xdb8) || // 2001:db8::/32 documentation
    g[0] === 0x2002;                       // 2002::/16 6to4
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
    let done = false, deadline;
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(deadline); fn(v); };
    const req = mod.request({
      method: 'POST', hostname: c.url.hostname, port: c.url.port || undefined, path: c.url.pathname + c.url.search,
      headers: { ...headers, 'Content-Length': Buffer.byteLength(body) }, timeout: timeoutMs,
      lookup: (_h, o, cb) => (o?.all ? cb(null, [{ address: target.address, family: target.family }]) : cb(null, target.address, target.family)),   // pin to the vetted address; TLS still checks the hostname
    }, (res) => {
      let text = '', bytes = 0;
      res.on('data', (d) => {
        bytes += d.length;
        if (text.length < MAX_RESP) text += d;
        if (bytes > MAX_RESP) { finish(resolve, { status: res.statusCode, text: text.slice(0, MAX_RESP) }); res.destroy(); req.destroy(); }   // never read more than we keep
      });
      res.on('end', () => finish(resolve, { status: res.statusCode, text: text.slice(0, MAX_RESP) }));   // 3xx is returned as is, never followed
      res.on('error', (e) => finish(reject, e));
    });
    // the socket timeout above only fires on an idle socket; a server that trickles one byte at a time never goes idle, so the whole exchange gets a hard deadline
    deadline = setTimeout(() => { const e = new Error('timeout'); finish(reject, e); req.destroy(e); }, timeoutMs);
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e) => finish(reject, e));
    req.end(body);
  });
}

function withTimeout(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error('timeout')), ms); })]).finally(() => clearTimeout(t));
}
