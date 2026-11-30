/* Free sites keep 50 feedback a month; past that the submit endpoint answers 429 {error:'cap'} (the widget still
   says "Thanks!") and the dashboard shows how many were missed. 'pro' is the paid plan, set by hand until payments exist. */
export const PLANS = {
  free: { month: 50, day: 300 },
  pro: { month: 10000, day: 3000 },
};
export const planOf = (p) => PLANS[p] || PLANS.free;

const HOST = /^(\*\.)?[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/;

/* "https://Example.com:8080/path, *.shop.example.com" -> ['example.com', '*.shop.example.com']. Returns null if anything is invalid. */
export function normDomains(input) {
  const raw = Array.isArray(input) ? input : typeof input === 'string' ? input.split(/[\s,;]+/) : null;
  if (!raw || raw.length > 30) return null;
  const out = [];
  for (let d of raw) {
    if (typeof d !== 'string') return null;
    d = d.trim().toLowerCase();
    if (!d) continue;
    d = d.replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '');
    if (d.length > 253 || !HOST.test(d)) return null;
    if (!out.includes(d)) out.push(d);
  }
  return out;
}

export function hostAllowed(domains, host) {
  if (!domains || domains.length === 0) return true;   // empty = allow any, while setting up
  host = String(host || '').toLowerCase();
  return domains.some((d) => (d.startsWith('*.') ? host.endsWith(d.slice(1)) && host.length > d.length - 1 : host === d));
}

export function originHost(req) {
  for (const h of [req.headers.origin, req.headers.referer]) {
    if (!h || h === 'null') continue;
    try { const u = new URL(h); return { origin: u.origin, host: u.hostname }; } catch {}
  }
  return null;
}

export const DEFAULT_THEME = { color: '#33adff', colorDark: '', font: '', position: 'bottom-right', label: 'Feedback', icon: 'face', faces: 'hand', radius: 14, mode: 'auto', title: 'Send feedback', nudge: 'subtle', teaser: '' };
export const FACES = ['hand', 'clean', 'emoji', 'none'];
export const ICONS = ['face', 'chat', 'smile', 'none'];
export const NUDGES = ['off', 'subtle', 'playful'];
export const POSITIONS = ['bottom-right', 'bottom-left', 'top-right', 'top-left'];

/* Only known keys, with known shapes, ever reach the database (and from there, every visitor's browser). null = invalid. */
export function sanitizeTheme(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  const o = {};
  const hex = (v) => {   // #rgb or #rrggbb only, returned as lowercase #rrggbb; null if it is anything else
    let c = String(v).trim().toLowerCase();
    if (/^#[0-9a-f]{3}$/.test(c)) c = '#' + [...c.slice(1)].map((x) => x + x).join('');
    return /^#[0-9a-f]{6}$/.test(c) ? c : null;
  };
  if ('color' in t) { const c = hex(t.color); if (!c) return null; o.color = c; }
  if ('colorDark' in t) {   // optional brand colour for dark mode; '' means "use color"
    if (t.colorDark === '' || t.colorDark == null) o.colorDark = '';
    else { const c = hex(t.colorDark); if (!c) return null; o.colorDark = c; }
  }
  if ('faces' in t) { if (!FACES.includes(t.faces)) return null; o.faces = t.faces; }
  if ('font' in t) {
    const f = String(t.font).trim();
    if (f && !/^[A-Za-z0-9 ]{1,40}$/.test(f)) return null;
    o.font = f;
  }
  if ('position' in t) { if (!POSITIONS.includes(t.position)) return null; o.position = t.position; }
  if ('label' in t) { const l = String(t.label).replace(/[\u0000-\u001f]/g, '').trim(); if (l.length > 24) return null; o.label = l; }
  if ('title' in t) { const l = String(t.title).replace(/[\u0000-\u001f]/g, '').trim(); if (l.length > 60) return null; o.title = l; }
  if ('teaser' in t) { const l = String(t.teaser).replace(/[\u0000-\u001f]/g, '').trim(); if (l.length > 40) return null; o.teaser = l; }   // plain text: the widget only ever sets it with textContent; '' means the default
  if ('nudge' in t) { if (!NUDGES.includes(t.nudge)) return null; o.nudge = t.nudge; }
  if ('icon' in t) { if (!ICONS.includes(t.icon)) return null; o.icon = t.icon; }
  if ('radius' in t) { const r = Number(t.radius); if (!Number.isInteger(r) || r < 0 || r > 28) return null; o.radius = r; }
  if ('mode' in t) { if (!['light', 'dark', 'auto'].includes(t.mode)) return null; o.mode = t.mode; }
  return o;
}

export const monthKey = () => new Date().toISOString().slice(0, 7);   // UTC month, for caps and counters
export const KEY = /^[A-Za-z0-9_-]{6,40}$/;   // a site's public key

/* A path segment that looks like a secret (a reset or magic-link token, an API key, a UUID, a long hex id) is replaced
   before the page URL is stored: >= 20 chars of [A-Za-z0-9_-] mixing letters and digits, or hex / UUID of 16+. */
const UUID_SEG = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function secretLike(seg) {
  let s = seg;
  try { s = decodeURIComponent(seg); } catch { /* keep the raw segment */ }
  if (UUID_SEG.test(s) || /^[0-9a-f]{16,}$/i.test(s)) return true;
  return s.length >= 20 && /^[A-Za-z0-9_-]+$/.test(s) && /[A-Za-z]/.test(s) && /\d/.test(s);
}

/* The page a visitor was on, as origin + path only (never the query or hash), with secret-looking path segments redacted. */
export function pageUrl(s) {
  try {
    const u = new URL(String(s));
    if (!/^https?:$/.test(u.protocol)) return '';
    const path = u.pathname.split('/').map((p) => (secretLike(p) ? ':redacted' : p)).join('/');
    return (u.origin + path).slice(0, 500);
  } catch { return ''; }
}
