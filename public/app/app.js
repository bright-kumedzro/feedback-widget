// The dashboard. Plain JS, no framework. Feedback is untrusted input: everything from the server goes through textContent
// or setAttribute via h(), never innerHTML. The only innerHTML is the static icon markup below.
import { SCALE } from './scale.js';
import { faceSvg, EMOJI } from './faces.js';

const $app = document.getElementById('app');
const DEFAULT_THEME = { color: '#33adff', colorDark: '', font: '', position: 'bottom-right', label: 'Feedback', icon: 'face', faces: 'hand', radius: 14, mode: 'auto', title: 'Send feedback', nudge: 'subtle', teaser: '' };
const SWATCHES = ['#33adff', '#7c3aed', '#16a34a', '#f59e0b', '#ef4444', '#ec4899', '#0c0c0c', '#f4f4f5'];
const FONTS = ['Inter', 'Plus Jakarta Sans', 'DM Sans', 'Poppins', 'Nunito', 'Work Sans', 'Manrope', 'Outfit', 'Space Grotesk', 'Sora', 'Lexend', 'Rubik', 'Raleway', 'Montserrat', 'Lora', 'Merriweather', 'Playfair Display', 'DM Serif Display', 'Caveat', 'JetBrains Mono'];

// ---------- tiny helpers
function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (['value', 'checked', 'disabled', 'selected'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}
const P = {   // static icon paths (24 grid, stroked)
  check: '<path d="m5 12 5 5 9-10"/>', undo: '<path d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5"/>', reply: '<path d="M9 14 4 9l5-5M4 9h10a6 6 0 0 1 6 6v3"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/>', link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1"/>',
  desktop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>', mobile: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>', tablet: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M11 18h2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
  ext: '<path d="M14 4h6v6M20 4 10 14M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/>', up: '<path d="m6 15 6-6 6 6"/>', down: '<path d="m6 9 6 6 6-6"/>', logout: '<path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.7 7L3 21l2-5.3A8 8 0 1 1 21 12z"/>', smile: '<circle cx="12" cy="12" r="9.5"/><path d="M8 14.5a5 5 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/>', keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
  chev: '<path d="m6 9 6 6 6-6"/>',
};
const ic = (n, cls = 'ic') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', cls); s.setAttribute('aria-hidden', 'true'); s.innerHTML = P[n]; return s; };   // eslint-disable-line
const BRAND = { slack: 'M5.04 15.16a2.53 2.53 0 0 1-2.52 2.53A2.53 2.53 0 0 1 0 15.16a2.53 2.53 0 0 1 2.52-2.52h2.52zm1.27 0a2.53 2.53 0 0 1 2.52-2.52 2.53 2.53 0 0 1 2.53 2.52v6.32A2.53 2.53 0 0 1 8.83 24a2.53 2.53 0 0 1-2.52-2.52zM8.83 5.04a2.53 2.53 0 0 1-2.52-2.52A2.53 2.53 0 0 1 8.83 0a2.53 2.53 0 0 1 2.53 2.52v2.52zm0 1.27a2.53 2.53 0 0 1 2.53 2.52 2.53 2.53 0 0 1-2.53 2.53H2.52A2.53 2.53 0 0 1 0 8.83a2.53 2.53 0 0 1 2.52-2.52zM18.96 8.83a2.53 2.53 0 0 1 2.52-2.52A2.53 2.53 0 0 1 24 8.83a2.53 2.53 0 0 1-2.52 2.53h-2.52zm-1.27 0a2.53 2.53 0 0 1-2.52 2.53 2.53 2.53 0 0 1-2.53-2.53V2.52A2.53 2.53 0 0 1 15.17 0a2.53 2.53 0 0 1 2.52 2.52zM15.17 18.96a2.53 2.53 0 0 1 2.52 2.52A2.53 2.53 0 0 1 15.17 24a2.53 2.53 0 0 1-2.53-2.52v-2.52zm0-1.27a2.53 2.53 0 0 1-2.53-2.52 2.53 2.53 0 0 1 2.53-2.53h6.31A2.53 2.53 0 0 1 24 15.17a2.53 2.53 0 0 1-2.52 2.52z',
  discord: 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z',
  whatsapp: 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z' };
const brandIcon = (k) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path d="${BRAND[k]}"/>`; return s; };   // eslint-disable-line
const markSvg = () => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 32 32'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<rect width="32" height="32" rx="9" fill="#0c0c0c" stroke="#2e2e2e"/><rect x="5.5" y="6.5" width="21" height="15" rx="5.5" fill="#f1f1ef"/><path fill="#33adff" d="M9 20h6.5L10.4 26.2a.9.9 0 0 1-1.6-.5z"/><circle cx="11.5" cy="14" r="1.7" fill="#0c0c0c"/><circle cx="16" cy="14" r="1.7" fill="#0c0c0c"/><circle cx="20.5" cy="14" r="1.7" fill="#0c0c0c"/>'; return s; };   // eslint-disable-line
const lockup = (href = '#/') => h('a', { class: 'lockup', href, 'aria-label': 'Feedback by Bright Kumedzro' }, markSvg(), h('span', {}, h('b', {}, 'Feedback'), h('small', {}, 'by Bright Kumedzro')));
const themeBtn = () => { const b = h('button', { class: 'iconbtn theme-toggle', type: 'button', 'data-theme-toggle': '', 'aria-label': window.fbTheme ? window.fbTheme.label() : 'Switch to light mode' }); const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic i-sun'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'; const m = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); m.setAttribute('viewBox', '0 0 24 24'); m.setAttribute('class', 'ic i-moon'); m.setAttribute('aria-hidden', 'true'); m.innerHTML = '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'; b.append(s, m); return b; };
// illustrations: Storyset files live in /illus (placeholders until the owner drops the real ones in), decorative and lazy
// Two <img>s (dark art in /illus, light originals in /illus/light); CSS shows the one for the current theme, and the hidden one is lazy + display:none so it is never fetched.
const illus = (name, size = 200) => ['dark', 'light'].map((v) => h('img', { class: 'illus il-' + v, src: v === 'dark' ? `/illus/${name}.svg` : `/illus/light/${name}.svg`, alt: '', width: size, height: Math.round(size * 0.75), loading: 'lazy', decoding: 'async' }));

// which picture and headline an error gets: offline, rate limited (HTTP 429) or the generic one
const stateArt = (x) => (x.offline ? 'offline' : x.status === 429 ? 'too-many' : 'error');
const stateTitle = (x) => (x.offline ? 'You are offline' : x.status === 429 ? 'Slow down a little' : 'Something went wrong');

// ---------- data + chrome
const S = { me: null, sites: [], site: null };
let pendingDeletes = new Map(), poll = null, cleanup = [];
const onRoute = (fn) => cleanup.push(fn);

async function api(path, { method = 'GET', body, keepalive } = {}) {
  let r;
  try {
    r = await fetch('/api/owner/' + path, { method, credentials: 'same-origin', keepalive, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  } catch { throw Object.assign(new Error('You look offline. Check your connection and try again.'), { offline: true }); }
  if (r.status === 401) { S.me = null; route(); throw new Error('signed out'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Slow down a little. Wait about a minute, then try again.' : data.error || 'Something went wrong. Try again.'), { status: r.status });
  return data;
}
function toast(text, { action, onAction, ms = 2600 } = {}) {
  const t = h('div', { class: 'toast', role: 'status' }, text, action ? h('button', { type: 'button', onclick: () => { onAction?.(); t.remove(); } }, action) : null);
  document.getElementById('toasts').append(t);
  const timer = setTimeout(() => t.remove(), ms);
  t.addEventListener('remove', () => clearTimeout(timer));
  return t;
}
const rtf = (iso) => {
  const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  if (s < 86400 * 7) return Math.floor(s / 86400) + ' d ago';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};
const dayKey = (iso) => { const d = new Date(iso), t = new Date(); const a = new Date(d.getFullYear(), d.getMonth(), d.getDate()), b = new Date(t.getFullYear(), t.getMonth(), t.getDate()); const diff = Math.round((b - a) / 864e5); return diff === 0 ? 'Today' : diff === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' }); };
const domainOf = (s) => (s.domains || []).find((d) => !d.startsWith('*.') && d !== 'localhost') || (s.domains || [])[0] || '';
const hue = (str) => { let n = 0; for (const c of str) n = (n * 31 + c.charCodeAt(0)) % 360; return n; };
function mono(site, cls = '') {
  const el = h('span', { class: 'mono ' + cls, style: { '--t': `hsl(${hue(site.name)} 80% 66%)` }, 'aria-hidden': 'true' }, [...site.name.trim()][0]?.toUpperCase() || '?');
  const d = (site.domains || []).find((x) => !x.startsWith('*.') && x.includes('.') && x !== 'localhost');
  if (d && /^[a-z0-9.-]+$/.test(d)) { const im = new Image(); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.crossOrigin = null; im.onload = () => { if (im.naturalWidth > 8) { el.textContent = ''; el.append(im); } }; im.src = `https://${d}/favicon.ico`; }
  return el;
}
const face = (n, sm) => { const s = SCALE[n]; return h('span', { class: 'face' + (sm ? ' sm' : '') + (s ? '' : ' none'), style: s ? { '--c': s.color } : {}, title: s ? s.word : 'No rating', role: 'img', 'aria-label': s ? `${s.n} of 5, ${s.word}` : 'No rating' }, s ? s.face : '·'); };
const statusOf = (s) => (s.active === false ? ['paused', 'Paused'] : !s.total ? ['wait', 'Waiting for first feedback'] : ['live', 'Live']);
const statusPill = (s) => { const [k, t] = statusOf(s); return h('span', { class: 'status ' + k }, h('i'), t); };
const avg = (s) => (s.avg_rating ? h('span', { class: 'v' }, face(Math.round(s.avg_rating), true), s.avg_rating.toFixed(1)) : h('span', { class: 'v', style: { color: 'var(--mute)' } }, '-'));

function flushPending() { for (const [, p] of pendingDeletes) { clearTimeout(p.timer); p.run(true); } pendingDeletes = new Map(); }
addEventListener('pagehide', flushPending);
function nav() { flushPending(); clearInterval(poll); poll = null; cleanup.forEach((f) => f()); cleanup = []; document.querySelectorAll('.drawer,.scrim,.modal').forEach((e) => e.remove()); }

// ---------- shell
function shell(content, active) {
  const sites = S.sites;
  const sideList = h('div', { class: 'navl' }, h('div', { class: 'lbl' }, 'Sites'),
    sites.map((s) => h('a', { href: '#/site/' + s.id, 'aria-current': active === s.id ? 'page' : null }, mono(s), h('span', { class: 'nm' }, s.name), s.active === false ? h('i', { class: 'pdot', title: 'Paused' }) : null, s.new_count ? h('span', { class: 'badge' }, s.new_count) : null)),
    h('a', { href: '#/new', id: 'add-site-link', onclick: (e) => { S.addFrom = 'add-site-link'; if (S.view === 'home') { e.preventDefault(); openAdd(); } } }, h('span', { class: 'mono', style: { '--t': 'var(--soft)' } }, '+'), h('span', { class: 'nm' }, 'Add site')));
  const side = h('aside', { class: 'side' }, lockup(),
    h('nav', { class: 'navl', 'aria-label': 'Main' }, h('a', { href: '#/', 'aria-current': active === 'home' ? 'page' : null }, ic('grid'), h('span', { class: 'nm' }, 'Overview'))),
    sideList,
    h('div', { class: 'acct' }, h('span', { class: 'em', title: S.me.email }, S.me.email), themeBtn(), h('button', { class: 'iconbtn', id: 'logout', type: 'button', 'data-tip': 'Sign out', 'aria-label': 'Sign out', onclick: signOut }, ic('logout'))),
    h('p', { class: 'byline' }, h('a', { href: 'https://www.brightkumedzro.com', target: '_blank', rel: 'noopener' }, 'Feedback by Bright Kumedzro'), ' · Illustrations by ', h('a', { href: 'https://storyset.com', target: '_blank', rel: 'noopener' }, 'Storyset')));
  const cur = sites.find((s) => s.id === active);
  let menu = null;
  const sw = h('button', { class: 'btn sm', type: 'button', id: 'switcher', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => {
    if (menu) { menu.remove(); menu = null; sw.setAttribute('aria-expanded', 'false'); return; }
    menu = h('div', { class: 'menu', role: 'menu' }, h('a', { class: 'sheet-row', href: '#/' }, ic('grid'), 'Overview'), sites.map((s) => h('a', { class: 'sheet-row', href: '#/site/' + s.id }, mono(s), s.name, s.new_count ? h('span', { class: 'badge', style: { marginLeft: 'auto' } }, s.new_count) : null)),
      h('a', { class: 'sheet-row', href: '#/new', onclick: (e) => { S.addFrom = 'switcher'; if (S.view === 'home') { e.preventDefault(); openAdd(); } } }, ic('plus'), 'Add site'), h('button', { class: 'sheet-row', type: 'button', onclick: signOut }, ic('logout'), 'Sign out'),
      h('p', { class: 'small muted', style: { margin: '8px 10px 2px' } }, h('a', { href: 'https://www.brightkumedzro.com', target: '_blank', rel: 'noopener' }, 'Feedback by Bright Kumedzro'), ' · Illustrations by ', h('a', { href: 'https://storyset.com', target: '_blank', rel: 'noopener' }, 'Storyset')));
    sw.parentElement.append(menu); sw.setAttribute('aria-expanded', 'true');
    menu.addEventListener('click', () => { menu?.remove(); menu = null; });
  } }, cur ? cur.name : 'Menu', ic('chev'));
  const top = h('header', { class: 'topbar' }, lockup(), h('div', { class: 'row', style: { gap: '6px', flexWrap: 'nowrap' } }, themeBtn(), h('div', { class: 'switcher' }, sw)));
  $app.replaceChildren(h('div', { class: 'shell' }, side, h('div', {}, top, h('main', { class: 'main', id: 'main' }, content))));
}
async function signOut() {
  flushPending();
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  S.me = null; S.sites = []; location.hash = ''; route();
}

// ---------- sign in
function signIn(err) {
  const params = new URLSearchParams(location.search);
  const expired = params.get('error');
  const email = h('input', { type: 'email', id: 'email', required: true, autocomplete: 'email', placeholder: 'you@example.com' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Email me a sign-in link');
  const msg = h('p', { class: 'err', role: 'alert' }, err || '');
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); btn.disabled = true; msg.textContent = '';
    try {
      const r = await fetch('/api/auth/request', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.value }) });
      if (r.status === 429) { $app.replaceChildren(h('div', { class: 'center', id: 'rate-limited' }, illus('too-many', 240), h('h1', {}, 'Slow down a little. ', h('span', { class: 'rest' }, 'That was a lot of sign-in requests. Wait a few minutes, then try again.')), h('p', { style: { marginTop: '24px' } }, h('button', { class: 'btn primary', type: 'button', onclick: () => signIn() }, 'Try again')))); return; }
      if (!r.ok) throw new Error('Check the email address and try again.');
      $app.replaceChildren(sent(email.value));
    } catch (x) { msg.textContent = x.message; btn.disabled = false; }
  } }, h('div', { class: 'field' }, h('label', { class: 'f', for: 'email' }, 'Your email'), email), btn, msg);
  $app.replaceChildren(h('div', { class: 'center' }, lockup('/'),
    expired ? illus('link-expired') : null,
    h('h1', {}, expired ? 'That link has run out. ' : 'Sign in. ', h('span', { class: 'rest' }, expired ? 'Sign-in links work once and last 15 minutes. Ask for a fresh one.' : 'No password: we email you a link.')),
    h('div', { class: 'card' }, form)));
  if (expired) history.replaceState(null, '', '/app');
}
const sent = (address) => h('div', { class: 'center' }, lockup('/'), h('h1', {}, 'Check your email. ', h('span', { class: 'rest' }, `If ${address} can sign in, a link is on its way. It works once and expires in 15 minutes.`)),
  h('p', { style: { marginTop: '24px' } }, h('button', { class: 'btn', type: 'button', onclick: () => signIn() }, 'Use a different email')));

// ---------- confirm dialog: one shared, styled replacement for the browser's native confirm box; resolves true only on the primary button
function confirmDialog({ title, text, confirmLabel, danger = false, trigger = document.activeElement }) {
  return new Promise((resolve) => {
    let done = false;
    const cancel = h('button', { class: 'btn', type: 'button', id: 'cfm-cancel' }, 'Cancel');
    const ok = h('button', { class: 'btn primary' + (danger ? ' danger' : ''), type: 'button', id: 'cfm-ok' }, confirmLabel);
    const scrim = h('div', { class: 'scrim' });
    const modal = h('div', { class: 'modal cfm', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'cfm-title', 'aria-describedby': 'cfm-text' },
      h('h2', { id: 'cfm-title' }, title), h('p', { id: 'cfm-text', class: 'muted' }, text), h('div', { class: 'cfm-actions' }, cancel, ok));
    const finish = (val, restore = true) => {
      if (done) return; done = true;
      document.removeEventListener('keydown', onKey, true);
      scrim.remove(); modal.remove(); $app.inert = false; $app.removeAttribute('aria-hidden');
      if (restore && trigger && trigger.isConnected) trigger.focus();
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); return; }
      if (e.key !== 'Tab') return;
      if (!modal.contains(document.activeElement)) { e.preventDefault(); cancel.focus(); }
      else if (e.shiftKey && document.activeElement === cancel) { e.preventDefault(); ok.focus(); }
      else if (!e.shiftKey && document.activeElement === ok) { e.preventDefault(); cancel.focus(); }
    };
    scrim.addEventListener('click', () => finish(false));
    cancel.addEventListener('click', () => finish(false));
    ok.addEventListener('click', () => finish(true));
    document.addEventListener('keydown', onKey, true);
    onRoute(() => finish(false, false));
    document.body.append(scrim, modal);
    $app.inert = true; $app.setAttribute('aria-hidden', 'true');
    cancel.focus();
  });
}

// ---------- add site: a focused two-step dialog over the overview (also opened by the #/new route)
//   step 1: name + web address (more options closed); step 2: the snippet and a live "Connected" tick. The site is only created on Continue.
const hostOf = (v) => { v = String(v || '').trim(); if (!v) return ''; try { return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(v) ? v : 'https://' + v).hostname.toLowerCase().replace(/\.$/, ''); } catch { return ''; } };
const goodHost = (x) => x === 'localhost' || (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(x) && !/^[\d.]+$/.test(x));
let addM = null;
function closeAdd({ refresh = false } = {}) {
  if (!addM) return;
  const { scrim, modal, onKey, timer } = addM, back = S.addFrom;
  addM = null;
  clearInterval(timer); document.removeEventListener('keydown', onKey, true);
  scrim.remove(); modal.remove(); $app.inert = false; $app.removeAttribute('aria-hidden');
  if (location.hash === '#/new') history.replaceState(null, '', '#/');
  const go = () => (document.getElementById(back) || document.getElementById('add-btn') || document.getElementById('switcher'))?.focus();
  if (refresh) overview().then(go); else go();
}
function openAdd() {
  if (addM) return;
  if (location.hash !== '#/new') history.pushState(null, '', '#/new');
  const scrim = h('div', { class: 'scrim', onclick: () => closeAdd() });
  const body = h('div');
  const modal = h('div', { class: 'modal addm', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'addm-title' });
  const closeBtn = h('button', { class: 'iconbtn x', type: 'button', id: 'addm-close', 'aria-label': 'Close', onclick: () => closeAdd({ refresh: !!addM.site }) }, ic('x'));
  const stepper = (n) => h('p', { class: 'stepper', 'aria-label': 'Step ' + n + ' of 2' }, h('b', { class: n === 1 ? 'on' : '' }, '1 Add'), h('span', {}, '·'), h('b', { class: n === 2 ? 'on' : '' }, '2 Install'));
  modal.append(closeBtn, body);
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAdd({ refresh: !!addM?.site }); return; }
    if (e.key !== 'Tab') return;
    const f = [...modal.querySelectorAll('a[href],button:not(:disabled),input,select,textarea,summary,[tabindex="0"]')].filter((x) => x.offsetParent !== null);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (!modal.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  addM = { scrim, modal, onKey, timer: null, site: null };
  document.addEventListener('keydown', onKey, true);
  onRoute(() => { if (addM) { const m = addM; addM = null; clearInterval(m.timer); document.removeEventListener('keydown', m.onKey, true); $app.inert = false; $app.removeAttribute('aria-hidden'); } });
  document.body.append(scrim, modal);
  $app.inert = true; $app.setAttribute('aria-hidden', 'true');

  const stepOne = () => {
    const name = h('input', { type: 'text', id: 'sname', maxlength: 60, placeholder: 'My shop', required: true, autocomplete: 'off' });
    const web = h('input', { type: 'text', id: 'sweb', placeholder: 'myshop.com', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', inputmode: 'url' });
    const more = h('input', { type: 'text', id: 'sdomains', placeholder: 'myshop.com, www.myshop.com, *.myshop.com', autocomplete: 'off', spellcheck: 'false' });
    const err = h('p', { class: 'err', role: 'alert' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Continue');
    web.addEventListener('blur', () => { const x = hostOf(web.value); if (x && web.value.trim() !== x) web.value = x; });   // a pasted full URL shrinks to its hostname
    const form = h('form', { novalidate: true, onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      const nm = name.value.trim();
      if (!nm) { err.textContent = 'Give the site a name, so you can tell your sites apart.'; name.focus(); return; }
      let domains = '';
      if (more.value.trim()) domains = more.value;
      else if (web.value.trim()) {
        const x = hostOf(web.value);
        if (!goodHost(x)) { err.textContent = 'That does not look like a web address. Try something like myshop.com.'; web.focus(); return; }
        domains = [x, x === 'localhost' ? null : x.startsWith('www.') ? x.slice(4) : 'www.' + x].filter(Boolean).join(', ');
      }
      btn.disabled = true;
      try { const site = await api('sites', { method: 'POST', body: { name: nm, domains } }); addM.site = site; await loadSites(); stepTwo(site); }
      catch (x) { err.textContent = x.message; btn.disabled = false; }
    } },
      h('div', { class: 'field' }, h('label', { class: 'f', for: 'sname' }, 'Name'), name),
      h('div', { class: 'field' }, h('label', { class: 'f', for: 'sweb' }, 'Web address'), web, h('div', { class: 'hint' }, 'Only this site can send feedback. Leave it empty to accept feedback from anywhere while you set up.')),
      h('details', { class: 'more' }, h('summary', {}, 'More options'),
        h('div', { class: 'field', style: { marginTop: '12px' } }, h('label', { class: 'f', for: 'sdomains' }, 'Several domains'), more, h('div', { class: 'hint' }, 'Hostnames separated by commas; *.example.com covers subdomains. This replaces the web address above.'))),
      err, h('div', { class: 'row', style: { marginTop: '8px' } }, btn, h('button', { class: 'btn', type: 'button', id: 'addm-cancel', onclick: () => closeAdd() }, 'Cancel')));
    body.replaceChildren(stepper(1), h('h2', { id: 'addm-title' }, 'Add a site'), h('p', { class: 'muted', style: { margin: '6px 0 20px' } }, 'Two quick steps, and nothing else to set up.'), form);
    name.focus();
  };
  const stepTwo = (site) => {
    const dom = domainOf(site);
    const status = h('p', { class: 'live wait', id: 'install-status', role: 'status' }, h('i'), h('span', {}, 'Waiting for your site…'));
    const tick = () => { status.className = 'live ok'; status.querySelector('span').textContent = 'Connected ✓'; };
    body.replaceChildren(stepper(2), h('h2', { id: 'addm-title' }, 'Install it'), h('p', { class: 'muted', style: { margin: '6px 0 14px' } }, 'Paste this just before </body> on every page.'),
      codeBlock(snippetFor(site)), status,
      h('div', { class: 'row', style: { marginTop: '18px' } }, h('button', { class: 'btn primary', type: 'button', id: 'addm-done', onclick: () => { closeAdd(); location.hash = '#/site/' + site.id; } }, 'Done'),
        dom ? h('a', { class: 'btn', href: 'https://' + dom, target: '_blank', rel: 'noopener' }, 'Open ' + dom) : null));
    addM.timer = setInterval(async () => { try { const s2 = await api('sites/' + site.id); if (s2.installed) { clearInterval(addM?.timer); tick(); } } catch { /* keep waiting */ } }, 3000);
    body.querySelector('.code .btn').focus();
  };
  stepOne();
}
async function loadSites() { S.sites = (await api('sites')).sites; }

// ---------- checklist (ticks itself)
function snippetFor(site) { return `<script src="${location.origin}/w.js" data-site="${site.public_key}" async></script>`; }
function codeBlock(text) {
  return h('div', { class: 'code' }, text, h('button', { class: 'btn sm', type: 'button', onclick: async (e) => { const b = e.currentTarget; try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1600); } catch { toast('Select the line and copy it'); } } }, 'Copy'));
}
function checklist(site) {
  const root = h('div', { class: 'card', id: 'checklist' });
  const draw = (s) => {
    const done = [true, !!s.installed, s.total > 0];
    const dom = domainOf(s);
    root.replaceChildren(
      h('h3', {}, done.every(Boolean) ? 'You are all set' : `Get ${s.name} live`),
      h('div', { class: 'check', style: { marginTop: '8px' } },
        h('div', { class: 'it done' }, h('span', { class: 'dot' }, ic('check')), h('div', {}, h('h3', {}, 'Add your site'), h('p', {}, `${s.name} is added.`))),
        h('div', { class: 'it' + (done[1] ? ' done' : ''), 'data-step': 'install' }, h('span', { class: 'dot' }, ic('check')), h('div', {}, h('h3', {}, 'Install the snippet'),
          done[1] ? h('p', {}, 'The widget loaded on your site.') : h('div', {}, h('p', {}, 'Paste this before </body> on your site. This ticks by itself the first time the widget loads.'), codeBlock(snippetFor(s))))),
        h('div', { class: 'it' + (done[2] ? ' done' : ''), 'data-step': 'first' }, h('span', { class: 'dot' }, ic('check')), h('div', {}, h('h3', {}, 'Get your first feedback'),
          done[2] ? h('p', {}, 'Your first message is in the inbox.') : h('p', {}, 'Open your site, press the button and send a test message. ', dom ? h('a', { href: 'https://' + dom, target: '_blank', rel: 'noopener' }, 'Open ' + dom) : null)))));
  };
  draw(site);
  if (!(site.installed && site.total > 0)) {
    poll = setInterval(async () => { try { const s = await api('sites/' + site.id); if (s.installed !== site.installed || s.total !== site.total) { Object.assign(site, s); draw(site); await loadSites(); } } catch {} }, 4000);
  }
  return root;
}

// ---------- overview
function bars(series) {
  const max = Math.max(1, ...series), W = 132, H = 34, w = W / series.length;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('class', 'bars'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `Last 30 days: ${series.reduce((a, b) => a + b, 0)} messages`);
  svg.innerHTML = series.map((n, i) => { const hh = n ? Math.max(4, (n / max) * (H - 2)) : 2; return `<rect x="${(i * w + 1).toFixed(1)}" y="${(H - hh).toFixed(1)}" width="${(w - 2).toFixed(1)}" height="${hh.toFixed(1)}" rx="1.5" class="${i === series.length - 1 && n ? 'today' : n ? 'on' : ''}"/>`; }).join('');
  return svg;
}
function siteCard(s) {
  return h('a', { class: 'scard', href: '#/site/' + s.id, 'data-site': s.id },
    h('div', { class: 'top' }, mono(s), h('div', { class: 't' }, h('b', {}, s.name), h('small', {}, domainOf(s) || 'Accepts feedback from anywhere')), statusPill(s)),
    h('div', { class: 'nums' }, h('div', { class: 'k' }, h('div', {}, h('div', { class: 'v' }, s.new_count, s.new_count ? h('span', { class: 'badge' }, 'new') : null), h('div', { class: 'l' }, 'NEW')), h('div', {}, avg(s), h('div', { class: 'l' }, 'AVG RATING'))), bars(s.series)),
    s.total ? h('div', { class: 'last' }, face(s.latest_rating, true), h('span', { class: 't' }, s.latest_message || 'No message'), h('time', {}, rtf(s.latest_at))) : h('div', { class: 'last none' }, 'Nothing yet. Messages will show up here.'));
}
async function overview() {
  await loadSites();
  S.view = 'home';
  const sites = S.sites;
  const add = (id) => (e) => { S.addFrom = id; e?.preventDefault?.(); openAdd(); };
  shell(h('div', {},
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, sites.length ? 'Your sites. ' : 'Welcome. ', h('span', { class: 'rest' }, sites.length ? 'Open one to read feedback or change its widget.' : 'Add your first site to get the embed line.'))),
      sites.length ? h('button', { class: 'btn primary', type: 'button', id: 'add-btn', onclick: add('add-btn') }, ic('plus'), 'Add site') : null),
    h('div', { style: { display: 'grid', gap: '16px' } },
      !sites.length ? h('div', { class: 'empty', id: 'empty-sites' }, illus('no-sites', 220), h('button', { class: 'btn primary', type: 'button', id: 'add-btn', onclick: add('add-btn') }, ic('plus'), 'Add your first site')) : null,
      sites.length ? h('div', { class: 'sgrid' }, sites.map(siteCard), h('button', { class: 'addcard', type: 'button', id: 'add-card', onclick: add('add-card') }, ic('plus'), 'Add another site')) : null)), 'home');
}

// ---------- site shell
const TABS = [['', 'Inbox'], ['widget', 'Widget'], ['integrations', 'Integrations'], ['settings', 'Settings']];
async function siteView(id, tab) {
  const [site] = await Promise.all([api('sites/' + id), S.sites.length ? null : loadSites()]);
  S.site = site; S.view = 'site';
  const u = site.usage, dom = domainOf(site);
  const body = h('div');
  shell(h('div', {},
    h('div', { class: 'shead' }, mono(site, 'lg'), h('div', { class: 't' }, h('h1', {}, site.name, statusPill(site)),
      h('div', { class: 'dom' }, dom ? h('a', { href: 'https://' + dom, target: '_blank', rel: 'noopener' }, dom, ic('ext')) : h('span', {}, 'Accepts feedback from anywhere'))),
      site.active === false ? h('button', { class: 'btn primary', id: 'resume', type: 'button', onclick: async () => { try { await api('sites/' + id, { method: 'PATCH', body: { active: true } }); toast('Resumed. The button returns within a minute.'); route(); } catch (x) { toast(x.message); } } }, 'Resume') : null),
    site.active === false ? h('div', { class: 'pausebar' }, illus('paused', 64), h('div', { class: 'grow' }, 'This site is paused: the button is hidden for visitors and no feedback is accepted.')) : null,
    u.missed > 0 ? h('div', { class: 'pausebar', id: 'missed-note', role: 'status' }, h('div', { class: 'grow' }, `${u.missed} ${u.missed === 1 ? 'message was' : 'messages were'} dropped this month because the monthly limit was reached.`)) : null,
    h('div', { class: 'statrow', id: 'stats' }, [
      ['THIS MONTH', h('span', { class: 'v' }, `${u.month}`, h('span', { class: 'muted small', style: { fontWeight: 500 } }, ` / ${u.cap}`))], ['NEW', h('span', { class: 'v', id: 'stat-new' }, site.new_count)],
      ['AVG RATING', avg(site)], ['LAST FEEDBACK', h('span', { class: 'v' }, site.last_at ? rtf(site.last_at) : '-')],
    ].map(([l, v]) => h('div', { class: 'k' }, v, h('div', { class: 'l' }, l)))),
    h('nav', { class: 'tabs', 'aria-label': 'Site sections' }, TABS.map(([k, label]) => h('a', { href: `#/site/${id}${k ? '/' + k : ''}`, 'aria-current': k === tab ? 'page' : null }, label))),
    body), id);
  if (tab === 'widget') widgetTab(body, site);
  else if (tab === 'integrations') await integrationsTab(body, site);
  else if (tab === 'settings') settingsTab(body, site);
  else await inboxTab(body, site);
}

// ---------- inbox
async function inboxTab(body, site) {
  const f = { status: '', rating: '', q: '' };
  let items = [], next = null, sel = new Set(), cur = -1, drawerId = null, loading = true;
  const list = h('div', { class: 'list', id: 'list' });
  const bulkHost = h('div');
  const more = h('div', { style: { marginTop: '14px', textAlign: 'center' } });
  const qs = (extra = {}) => new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v)).toString();

  const statusChips = [['', 'All'], ['new', 'New'], ['done', 'Done']].map(([v, l]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(f.status === v), 'data-status': v, onclick: () => { f.status = v; chips(); load(true); } }, l, v === 'new' ? h('span', { class: 'n' }, site.new_count) : null));
  const ratingChips = [5, 4, 3, 2, 1].map((n) => h('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', 'data-rating': n, 'aria-label': `Rating ${SCALE[n].word}`, title: SCALE[n].word, onclick: () => { f.rating = f.rating === String(n) ? '' : String(n); chips(); load(true); } }, h('span', { class: 'f' }, SCALE[n].face)));
  const chips = () => { statusChips.forEach((c) => c.setAttribute('aria-pressed', String(f.status === c.dataset.status))); ratingChips.forEach((c) => c.setAttribute('aria-pressed', String(f.rating === c.dataset.rating))); };
  const search = h('input', { type: 'search', id: 'search', placeholder: 'Search', 'aria-label': 'Search feedback' });
  let st; search.addEventListener('input', () => { clearTimeout(st); st = setTimeout(() => { f.q = search.value.trim(); load(true); }, 250); });
  const exp = h('a', { class: 'btn sm', id: 'export', href: '#', download: '' }, 'Export CSV');
  const selAll = h('input', { type: 'checkbox', class: 'selall', 'aria-label': 'Select all', onchange: (e) => { sel = e.target.checked ? new Set(items.map((i) => i.id)) : new Set(); renderList(); } });
  const toolbar = h('div', { class: 'toolbar' }, selAll, h('div', { class: 'chips' }, statusChips), h('span', { class: 'sep' }), h('div', { class: 'chips' }, ratingChips), h('label', { class: 'search' }, ic('search'), search), h('span', { class: 'grow' }), h('button', { class: 'iconbtn', type: 'button', 'data-tip': 'Keyboard shortcuts', 'aria-label': 'Keyboard shortcuts', onclick: helpModal }, ic('keyboard')), exp);

  const refreshCounts = async () => { try { const s = await api('sites/' + site.id); site.new_count = s.new_count; document.getElementById('stat-new').textContent = s.new_count; const n = statusChips[1].querySelector('.n'); if (n) n.textContent = s.new_count; loadSites(); } catch {} };

  async function mutate(ids, action) {
    try { await api('feedback/bulk', { method: 'POST', body: { ids, action } }); } catch (x) { toast(x.message); return false; }
    if (action !== 'delete') for (const it of items) if (ids.includes(it.id)) it.status = action;
    refreshCounts(); return true;
  }
  async function setStatus(ids, to) {
    const ok = await mutate(ids, to); if (!ok) return;
    if (f.status && f.status !== to) items = items.filter((i) => !ids.includes(i.id));
    sel = new Set([...sel].filter((x) => items.some((i) => i.id === x))); renderList(); if (drawerId) openDrawer(drawerId, true);
  }
  function softDelete(ids) {
    const removed = items.filter((i) => ids.includes(i.id));
    items = items.filter((i) => !ids.includes(i.id)); sel = new Set(); cur = Math.min(cur, items.length - 1);
    if (drawerId && ids.includes(drawerId)) closeDrawer();
    renderList();
    const key = Math.random().toString(36).slice(2);
    const run = async (quiet) => { pendingDeletes.delete(key); try { await api('feedback/bulk', { method: 'POST', body: { ids, action: 'delete' }, keepalive: true }); if (!quiet) refreshCounts(); } catch (x) { if (!quiet) toast(x.message); } };
    const timer = setTimeout(() => run(false), 6000);
    pendingDeletes.set(key, { timer, run });
    toast(`${removed.length} deleted`, { action: 'Undo', ms: 6000, onAction: () => { clearTimeout(timer); pendingDeletes.delete(key); items = [...items, ...removed].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)); renderList(); } });
  }

  const deviceIc = (d) => ic(d === 'mobile' ? 'mobile' : d === 'tablet' ? 'tablet' : 'desktop');
  const pathOf = (u) => { try { const x = new URL(u); return x.pathname + (x.pathname === '/' ? '' : ''); } catch { return u; } };
  function rowEl(it, idx) {
    const el = h('div', { class: 'fbrow' + (it.status === 'new' ? ' new' : ' done') + (idx === cur ? ' focus' : ''), tabindex: 0, role: 'button', 'data-id': it.id, 'aria-label': `${it.rating ? SCALE[it.rating].word + ', ' : ''}${it.message || 'No message'}`, onclick: () => { cur = idx; openDrawer(it.id); }, onkeydown: (e) => { if (e.key === 'Enter' && e.target === el) { e.preventDefault(); openDrawer(it.id); } } },
      h('label', { class: 'chk', onclick: (e) => e.stopPropagation() }, h('input', { type: 'checkbox', checked: sel.has(it.id), 'aria-label': 'Select', onchange: (e) => { e.target.checked ? sel.add(it.id) : sel.delete(it.id); renderBulk(); el.classList.toggle('sel', e.target.checked); } })),
      face(it.rating),
      h('div', {}, h('p', { class: 'msg' + (it.message ? '' : ' none') }, it.message || 'No message'),
        h('div', { class: 'meta' }, it.page_url ? h('span', { title: it.page_url }, ic('link'), h('span', { class: 'tx' }, pathOf(it.page_url))) : null,
          it.device ? h('span', {}, deviceIc(it.device), h('span', { class: 'tx' }, [it.device, it.browser].filter(Boolean).join(' · '))) : null,
          h('span', {}, ic('clock'), h('time', { datetime: it.created_at, title: new Date(it.created_at).toLocaleString() }, rtf(it.created_at))),
          it.email ? h('span', {}, ic('mail'), h('span', { class: 'tx' }, it.email)) : null)),
      h('div', { class: 'acts', onclick: (e) => e.stopPropagation() },
        h('button', { class: 'iconbtn', type: 'button', 'data-tip': it.status === 'done' ? 'Mark new' : 'Mark done', 'aria-label': it.status === 'done' ? 'Mark as new' : 'Mark as done', onclick: () => setStatus([it.id], it.status === 'done' ? 'new' : 'done') }, ic(it.status === 'done' ? 'undo' : 'check')),
        it.email ? h('a', { class: 'iconbtn', href: replyHref(it, site), 'data-tip': 'Reply by email', 'aria-label': 'Reply by email' }, ic('reply')) : null,
        h('button', { class: 'iconbtn danger', type: 'button', 'data-tip': 'Delete', 'aria-label': 'Delete', onclick: () => softDelete([it.id]) }, ic('trash'))));
    return el;
  }
  function renderBulk() {
    if (!sel.size) { bulkHost.replaceChildren(); selAll.checked = false; return; }
    selAll.checked = sel.size === items.length;
    bulkHost.replaceChildren(h('div', { class: 'bulk', id: 'bulk' }, `${sel.size} selected`,
      h('button', { class: 'btn sm', type: 'button', id: 'bulk-done', onclick: () => setStatus([...sel], 'done') }, ic('check'), 'Mark done'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => setStatus([...sel], 'new') }, 'Mark new'),
      h('button', { class: 'btn sm danger', type: 'button', id: 'bulk-del', onclick: () => softDelete([...sel]) }, ic('trash'), 'Delete'),
      h('button', { class: 'btn sm', type: 'button', onclick: () => { sel = new Set(); renderList(); } }, 'Clear')));
  }
  function renderList() {
    list.replaceChildren();
    if (loading) { for (let i = 0; i < 5; i++) list.append(h('div', { class: 'skrow' }, h('div', { class: 'skel', style: { width: '40px', height: '40px', borderRadius: '50%' } }), h('div', {}, h('div', { class: 'skel', style: { height: '14px', width: `${60 + i * 7}%`, marginBottom: '10px' } }), h('div', { class: 'skel', style: { height: '11px', width: '34%' } })))); renderBulk(); return; }
    if (!items.length) {
      const filtered = f.status || f.rating || f.q;
      list.append(h('div', { class: 'empty', id: 'empty' }, illus(filtered ? 'no-results' : 'no-feedback', 200),
        h('h3', {}, filtered ? 'Nothing matches' : 'No feedback yet'),
        h('p', {}, filtered ? 'Try a different search or clear the filters.' : 'Here is how to test your widget: open your site, press the button, pick a face and send a message. It lands here in a second.'),
        filtered ? h('button', { class: 'btn', type: 'button', onclick: () => { f.status = f.rating = f.q = ''; search.value = ''; chips(); load(true); } }, 'Clear filters')
          : h('div', { class: 'row', style: { justifyContent: 'center' } }, domainOf(site) ? h('a', { class: 'btn primary', href: 'https://' + domainOf(site), target: '_blank', rel: 'noopener' }, 'Open your site') : null, h('a', { class: 'btn', href: `#/site/${site.id}/widget` }, 'Get the embed line'))));
      renderBulk(); return;
    }
    let last = '';
    items.forEach((it, idx) => { const k = dayKey(it.created_at); if (k !== last) { list.append(h('div', { class: 'day' }, k)); last = k; } list.append(rowEl(it, idx)); });
    list.classList.toggle('sel-mode', sel.size > 0);
    renderBulk();
  }
  async function load(reset) {
    if (reset) { items = []; next = null; loading = true; sel = new Set(); cur = -1; renderList(); }
    try {
      const r = await api(`sites/${site.id}/feedback?${qs(next ? { before: next } : {})}`);
      loading = false; items = items.concat(r.items); next = r.next;
    } catch (x) { loading = false; if (x.message !== 'signed out') { list.replaceChildren(h('div', { class: 'empty' }, illus(stateArt(x), 200), h('h3', {}, stateTitle(x)), h('p', {}, x.message), h('button', { class: 'btn', type: 'button', onclick: () => load(true) }, 'Try again'))); } return; }
    exp.href = `/api/owner/sites/${site.id}/export.csv?${qs()}`;
    more.replaceChildren(...(next ? [h('button', { class: 'btn', type: 'button', onclick: () => load(false) }, 'Load more')] : []));
    renderList();
  }

  // drawer
  function closeDrawer() { drawerId = null; document.querySelectorAll('.drawer,.scrim').forEach((e) => e.remove()); }
  function openDrawer(id, keep) {
    const i = items.findIndex((x) => x.id === id); if (i < 0) return;
    const it = items[i]; drawerId = id; cur = i;
    document.querySelectorAll('.drawer,.scrim').forEach((e) => e.remove());
    const dl = [['Page', safeHref(it.page_url) ? h('a', { href: safeHref(it.page_url), target: '_blank', rel: 'noopener noreferrer' }, it.page_url) : (it.page_url || '-')], ['Email', it.email ? h('a', { href: replyHref(it, site) }, it.email) : 'Not left'], ['Device', it.device || '-'], ['Browser', it.browser || '-'], ['System', it.os || '-'], ['Screen', it.viewport || '-'], ['Language', it.lang || '-'], ['Received', new Date(it.created_at).toLocaleString()]];
    const sc = SCALE[it.rating];
    const d = h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Feedback details' },
      h('header', {}, h('span', { class: 'small muted' }, `${i + 1} of ${items.length}`), h('span', { class: 'row', style: { gap: '2px' } },
        h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Previous', 'data-tip': 'Previous (k)', onclick: () => items[i - 1] && openDrawer(items[i - 1].id) }, ic('up')), h('button', { class: 'iconbtn', type: 'button', 'aria-label': 'Next', 'data-tip': 'Next (j)', onclick: () => items[i + 1] && openDrawer(items[i + 1].id) }, ic('down')),
        h('button', { class: 'iconbtn', type: 'button', id: 'drawer-close', 'aria-label': 'Close', 'data-tip': 'Close (Esc)', onclick: closeDrawer }, ic('x')))),
      h('div', { class: 'body' }, h('div', { class: 'row' }, face(it.rating), h('div', {}, h('div', { class: 'word', style: sc ? { '--c': sc.color } : {} }, sc ? sc.word : 'No rating'), h('span', { class: 'status ' + (it.status === 'new' ? 'wait' : 'live') }, h('i'), it.status === 'new' ? 'New' : 'Done'))),
        h('p', { class: 'big-msg', id: 'drawer-msg' }, it.message || 'No message'), h('dl', {}, dl.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]))),
      h('footer', {}, it.email ? h('a', { class: 'btn primary', href: replyHref(it, site), id: 'drawer-reply' }, ic('reply'), 'Reply') : null,
        h('button', { class: 'btn', type: 'button', id: 'drawer-done', onclick: () => setStatus([it.id], it.status === 'done' ? 'new' : 'done') }, ic(it.status === 'done' ? 'undo' : 'check'), it.status === 'done' ? 'Mark new' : 'Mark done'),
        h('button', { class: 'btn danger', type: 'button', onclick: () => softDelete([it.id]) }, ic('trash'), 'Delete')));
    document.body.append(h('div', { class: 'scrim', onclick: closeDrawer }), d);
    if (!keep) d.querySelector('#drawer-close').focus();
    renderList();
  }
  function helpModal() {
    if (document.querySelector('.modal')) return;
    const rows = [['j / k', 'Next / previous message'], ['Enter', 'Open message'], ['e', 'Mark done / new'], ['x', 'Select'], ['#', 'Delete (with undo)'], ['Esc', 'Close'], ['?', 'This help']];
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Keyboard shortcuts' }, h('h3', {}, 'Keyboard shortcuts'), h('dl', {}, rows.flatMap(([k, d]) => [h('dt', {}, k.split(' / ').map((x) => h('kbd', {}, x))), h('dd', {}, d)])), h('div', { style: { marginTop: '18px' } }, h('button', { class: 'btn sm', type: 'button', onclick: () => m.remove() }, 'Close')));
    document.body.append(m); m.querySelector('button').focus();
  }
  const keys = (e) => {
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
    const modal = document.querySelector('.modal');
    if (e.key === 'Escape') { if (modal) modal.remove(); else if (drawerId) closeDrawer(); return; }
    if (modal) return;
    const move = (d) => { if (!items.length) return; cur = Math.max(0, Math.min(items.length - 1, (cur < 0 ? (d > 0 ? -1 : items.length) : cur) + d)); if (drawerId) openDrawer(items[cur].id, true); else { renderList(); const el = list.querySelector(`[data-id="${items[cur].id}"]`); el?.focus(); el?.scrollIntoView({ block: 'nearest' }); } };
    const it = items[cur];
    if (e.key === 'j' || e.key === 'ArrowDown' && !e.target.closest('select')) { e.preventDefault(); move(1); }
    else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === '?') helpModal();
    else if (it && e.key === 'e') setStatus([it.id], it.status === 'done' ? 'new' : 'done');
    else if (it && e.key === '#') softDelete([it.id]);
    else if (it && e.key === 'x') { sel.has(it.id) ? sel.delete(it.id) : sel.add(it.id); renderList(); list.querySelector(`[data-id="${it.id}"]`)?.focus(); }
    else if (it && e.key === 'Enter' && !drawerId && document.activeElement === document.body) openDrawer(it.id);
  };
  addEventListener('keydown', keys); onRoute(() => removeEventListener('keydown', keys));

  body.append(toolbar, bulkHost, list, more);
  if (site.total === 0 && !site.installed) body.prepend(h('div', { style: { marginBottom: '16px' } }, checklist(Object.assign({}, site, { name: site.name }))));
  renderList();
  await load(true);
}
const safeHref = (u) => (/^https?:\/\//i.test(u) ? u : null);   // page URLs become links only when they are http(s)
const replyHref = (it, site) => `mailto:${encodeURIComponent(it.email).replace(/%40/g, '@')}?subject=${encodeURIComponent('Re: your feedback on ' + site.name)}&body=${encodeURIComponent(`\n\n> ${(it.message || '').slice(0, 300).replace(/\n/g, '\n> ')}`)}`;

// ---------- widget tab
function lum(hex) { const n = parseInt(hex.slice(1), 16), a = [n >> 16, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * a[0] + .7152 * a[1] + .0722 * a[2]; }
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };

const HOST_CSS = ':root { --feedback-offset: 56px; }      /* lift the button and panel above your own bar */\n:root { --feedback-launcher: hidden; }  /* hide the button while your own sheet is open */';
function widgetTab(body, site) {
  const saved = { ...DEFAULT_THEME, ...site.theme };
  const theme = { ...saved };
  const frame = h('iframe', { title: 'Live widget preview', src: `/app/preview?key=${encodeURIComponent(site.public_key)}` });
  const stage = h('div', { class: 'frame' }, frame);
  let host = 'light';
  const push = () => { frame.contentWindow?.postMessage({ fb: 'theme', theme }, location.origin); frame.contentWindow?.postMessage({ fb: 'host', dark: host === 'dark' }, location.origin); };
  const onMsg = (e) => { if (e.origin === location.origin && e.data?.fb === 'ready' && e.source === frame.contentWindow) push(); };
  addEventListener('message', onMsg); onRoute(() => removeEventListener('message', onMsg));
  frame.addEventListener('load', push);

  const bar = h('div', { class: 'savebar', id: 'savebar', role: 'region', 'aria-label': 'Unsaved changes' }, 'Unsaved changes',
    h('button', { class: 'btn sm', type: 'button', id: 'discard', onclick: () => { Object.assign(theme, saved); rebuild(); push(); dirty(); } }, 'Discard'),
    h('button', { class: 'btn sm save', type: 'button', id: 'save-theme', onclick: async (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      try { const r = await api('sites/' + site.id, { method: 'PATCH', body: { theme } }); Object.assign(saved, { ...DEFAULT_THEME, ...r.theme }); dirty(); toast('Saved. Live on your site within a minute.'); } catch (x) { toast(x.message); } finally { btn.disabled = false; }
    } }, 'Save'));
  const dirty = () => bar.classList.toggle('show', JSON.stringify(theme) !== JSON.stringify(saved));
  const set = (k, v) => { theme[k] = v; push(); dirty(); };
  onRoute(() => bar.remove());

  const controls = h('div');
  function rebuild() {
    const warn = h('div', { class: 'warn hidden', id: 'contrast-warn' });
    const checkContrast = () => {
      const c = theme.color, bgs = theme.mode === 'dark' ? ['#18181b'] : theme.mode === 'light' ? ['#ffffff'] : ['#ffffff', '#18181b'];
      const worst = Math.min(...bgs.map((b) => contrast(c, b)));
      warn.classList.toggle('hidden', worst >= 2);
      warn.textContent = `This colour is close to the panel background (contrast ${worst.toFixed(1)}:1), so the selected face ring and focus outline will be hard to see. Pick a stronger colour or change the panel theme.`;
    };
    const sw = SWATCHES.map((c) => h('button', { type: 'button', style: { background: c }, 'aria-label': 'Colour ' + c, 'aria-pressed': String(theme.color === c), 'data-color': c, onclick: () => { set('color', c); hex.value = c; picker.value = c; sw.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === c))); checkContrast(); } }));
    const picker = h('input', { type: 'color', value: theme.color, 'aria-label': 'Custom colour', oninput: (e) => { set('color', e.target.value); hex.value = e.target.value; sw.forEach((b) => b.setAttribute('aria-pressed', 'false')); checkContrast(); } });
    const hex = h('input', { type: 'text', class: 'hex', id: 'c-hex', value: theme.color, maxlength: 7, 'aria-label': 'Colour hex code', oninput: (e) => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) { set('color', e.target.value.toLowerCase()); picker.value = theme.color; sw.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.color === theme.color))); checkContrast(); } } });
    const cdPick = h('input', { type: 'color', value: theme.colorDark || theme.color, 'aria-label': 'Dark mode colour', oninput: (e) => { set('colorDark', e.target.value); cdHex.value = e.target.value; } });
    const cdHex = h('input', { type: 'text', class: 'hex', id: 'cd-hex', value: theme.colorDark || '', maxlength: 7, placeholder: 'Same colour', oninput: (e) => { const v = e.target.value.trim(); if (!v) set('colorDark', ''); else if (/^#[0-9a-f]{6}$/i.test(v)) { set('colorDark', v.toLowerCase()); cdPick.value = theme.colorDark; } } });
    const seg = (key, opts) => { const bs = opts.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(theme[key] === v), 'data-v': v, onclick: () => { set(key, v); bs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); if (key === 'mode') checkContrast(); } }, l)); return h('div', { class: 'seg', role: 'group' }, bs); };
    // fonts, each in its own face
    const fsearch = h('input', { type: 'search', placeholder: 'Search fonts, or type any Google Font name', id: 'c-font', 'aria-label': 'Search fonts', value: '' });
    const fl = h('div', { class: 'fl' });
    const drawFonts = () => {
      const q = fsearch.value.trim().toLowerCase();
      const all = [['', 'Match my site'], ...FONTS.map((f) => [f, f])].filter(([, n]) => !q || n.toLowerCase().includes(q));
      fl.replaceChildren(...all.map(([v, n]) => h('button', { type: 'button', style: { fontFamily: v ? `"${v}", system-ui` : 'system-ui' }, 'aria-pressed': String(theme.font === v), onclick: () => { set('font', v); drawFonts(); } }, n, h('small', {}, theme.font === v ? 'Selected' : ''))));
      if (q && !all.length && /^[A-Za-z0-9 ]{2,50}$/.test(fsearch.value.trim())) fl.append(h('button', { type: 'button', onclick: () => { set('font', fsearch.value.trim()); drawFonts(); } }, `Use "${fsearch.value.trim()}" from Google Fonts`));
    };
    fsearch.addEventListener('input', drawFonts); drawFonts();
    const iconChoice = (v, label, path) => h('button', { type: 'button', class: 'choice', 'aria-pressed': String(theme.icon === v), 'data-v': v, onclick: (e) => { set('icon', v); controls.querySelectorAll('.choice').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); } },
      h('span', { class: 'pv-pill', style: { '--c': theme.color } }, path === 'face' ? faceSvg('hand', 3) : path ? (() => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.innerHTML = path; return s; })() : null, 'Aa'), label);
    const FACE_HINT = { hand: 'Five small faces drawn by hand, in your text colour. The picked one turns your button colour and gets a scribbled ring.', clean: 'The same five faces as clean geometric lines.', emoji: "The visitor's own system emoji, so they look native on every device.", none: 'No faces. Visitors just write a message.' };
    const faceChoice = (v, label) => h('button', { type: 'button', class: 'choice fchoice', 'aria-pressed': String(theme.faces === v), 'data-v': v, onclick: () => { set('faces', v); controls.querySelectorAll('.fchoice').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); controls.querySelector('#faces-hint').textContent = FACE_HINT[v]; } },
      h('span', { class: 'fprev' + (v === 'emoji' ? ' em' : '') }, v === 'none' ? h('span', { class: 'nobox' }, 'Aa') : [0, 1, 2, 3, 4].map((i) => (v === 'emoji' ? h('span', { class: 'e' }, EMOJI[i]) : faceSvg(v, i)))), label);
    const corner = (v) => h('button', { type: 'button', class: { 'top-left': 'tl', 'top-right': 'tr', 'bottom-left': 'bl', 'bottom-right': 'br' }[v], 'aria-label': v.replace('-', ' '), 'aria-pressed': String(theme.position === v), 'data-v': v, onclick: () => { set('position', v); controls.querySelectorAll('.corners button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); } });
    const NUDGE = { off: 'Nothing moves. The button just sits there.', subtle: 'One gentle wiggle and a small bubble a few seconds after the page loads, then two quiet wiggles.', playful: 'A livelier wiggle with a soft pulse, and the bubble shows twice.' };
    const nudgeHint = h('p', { class: 'hint', id: 'nudge-hint' }, NUDGE[theme.nudge]);
    const teaser = h('input', { type: 'text', id: 'c-teaser', maxlength: 40, value: theme.teaser, placeholder: 'Got a sec? 👋', disabled: theme.nudge === 'off', oninput: (e) => set('teaser', e.target.value) });
    const nbs = [['off', 'Off'], ['subtle', 'Subtle'], ['playful', 'Playful']].map(([v, l]) => h('button', { type: 'button', 'aria-pressed': String(theme.nudge === v), 'data-v': v, onclick: () => { set('nudge', v); nbs.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v))); nudgeHint.textContent = NUDGE[v]; teaser.disabled = v === 'off'; } }, l));
    const box = h('div', { class: 'box', style: { borderRadius: theme.radius + 'px' } });
    const rv = h('span', { class: 'muted small' }, theme.radius + ' px');
    controls.replaceChildren(
      h('div', { class: 'sec' }, h('h3', {}, 'Brand'),
        h('div', { class: 'field' }, h('label', { class: 'f' }, 'Colour'), h('div', { class: 'swatches' }, sw, h('span', { class: 'custom' }, picker, hex)), warn),
        h('div', { class: 'field' }, h('label', { class: 'f', for: 'cd-hex' }, 'Button colour in dark mode ', h('small', { class: 'muted' }, '(optional)')), h('div', { class: 'swatches' }, h('span', { class: 'custom', style: { marginLeft: 0 } }, cdPick, cdHex, h('button', { class: 'linkbtn', type: 'button', id: 'cd-clear', onclick: () => { cdHex.value = ''; set('colorDark', ''); } }, 'Use the colour above'))), h('p', { class: 'hint' }, 'Used for the button and accents when the page is dark, for example a light button on a dark site. Leave empty to keep one colour.')),
        h('div', { class: 'field' }, h('label', { class: 'f' }, 'Font'), h('div', { class: 'fontbox' }, fsearch, fl), h('p', { class: 'hint', id: 'font-note' }, 'Match my site uses your page\'s own font and makes no extra request. A custom font loads from Google Fonts, so the browsers of your visitors contact Google to fetch it.')),
        h('div', { class: 'field', style: { marginBottom: 0 } }, h('label', { class: 'f' }, 'Panel theme'), seg('mode', [['light', 'Light'], ['dark', 'Dark'], ['auto', 'Match page']]))),
      h('div', { class: 'sec' }, h('h3', {}, 'Button'),
        h('div', { class: 'field' }, h('label', { class: 'f', for: 'c-label' }, 'Label'), h('input', { type: 'text', id: 'c-label', maxlength: 24, value: theme.label, oninput: (e) => set('label', e.target.value) })),
        h('div', { class: 'field' }, h('label', { class: 'f' }, 'Icon'), h('div', { class: 'choices' }, iconChoice('face', 'Hand-drawn smile', 'face'), iconChoice('chat', 'Chat', P.chat), iconChoice('smile', 'Round smile', P.smile), iconChoice('none', 'No icon', null))),
        h('div', { class: 'field', style: { marginBottom: 0 } }, h('label', { class: 'f' }, 'Position'), h('div', { class: 'corners', role: 'group', 'aria-label': 'Button position' }, corner('top-left'), corner('top-right'), corner('bottom-left'), corner('bottom-right')))),
      h('div', { class: 'sec', id: 'faces-sec' }, h('h3', {}, 'Faces'),
        h('div', { class: 'field', style: { marginBottom: 0 } }, h('label', { class: 'f', id: 'faces-lb' }, 'Face style'), h('div', { class: 'choices faces', role: 'group', 'aria-labelledby': 'faces-lb' }, faceChoice('hand', 'Hand-drawn'), faceChoice('clean', 'Clean lines'), faceChoice('emoji', 'Emoji'), faceChoice('none', 'No faces')),
          h('p', { class: 'hint', id: 'faces-hint' }, FACE_HINT[theme.faces] || FACE_HINT.hand))),
      h('div', { class: 'sec', id: 'nudge-sec' }, h('h3', {}, 'Attention nudge'),
        h('p', { class: 'muted small', style: { margin: '-6px 0 14px' } }, 'While the button is closed it can say hello. A few times per page view at most, and it stops as soon as someone hovers, taps or opens it. Nothing is stored on visitor devices.'),
        h('div', { class: 'field' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Attention nudge', id: 'nudge-seg' }, nbs), nudgeHint),
        h('div', { class: 'field', style: { marginBottom: 0 } }, h('label', { class: 'f', for: 'c-teaser' }, 'Teaser text'), teaser, h('p', { class: 'hint' }, 'Up to 40 characters. Leave it empty for the default. ', h('button', { class: 'linkbtn', type: 'button', id: 'replay-nudge', onclick: () => frame.contentWindow?.postMessage({ fb: 'nudge' }, location.origin) }, 'Replay in the preview')))),
      h('div', { class: 'sec' }, h('h3', {}, 'Panel'),
        h('div', { class: 'field' }, h('label', { class: 'f', for: 'c-title' }, 'Title'), h('input', { type: 'text', id: 'c-title', maxlength: 60, value: theme.title, oninput: (e) => set('title', e.target.value) })),
        h('div', { class: 'field', style: { marginBottom: 0 } }, h('label', { class: 'f', for: 'c-radius' }, 'Corner radius ', rv), h('div', { class: 'rad' }, box, h('input', { type: 'range', id: 'c-radius', min: 0, max: 28, value: theme.radius, oninput: (e) => { set('radius', +e.target.value); rv.textContent = theme.radius + ' px'; box.style.borderRadius = theme.radius + 'px'; } })))),
      h('div', { class: 'sec', id: 'host-note' }, h('h3', {}, 'Sits on top of your own buttons?'),
        h('p', { class: 'muted small', style: { margin: '0 0 12px' } }, 'Two optional CSS properties on your own page. Lift the button above a bottom bar, or hide it while your own sheet is open. On phones it already hides itself while the panel is open.'),
        codeBlock(HOST_CSS)));
    checkContrast();
  }
  rebuild();

  const devSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Preview device' }, ['desktop', 'mobile'].map((d, i) => h('button', { type: 'button', 'aria-pressed': String(i === 0), 'data-v': d, onclick: (e) => { stage.classList.toggle('mobile', d === 'mobile'); devSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === d))); } }, d === 'desktop' ? 'Desktop' : 'Mobile')));
  const hostSeg = h('div', { class: 'seg', role: 'group', 'aria-label': 'Preview page' }, ['light', 'dark'].map((d, i) => h('button', { type: 'button', 'aria-pressed': String(i === 0), 'data-v': d, onclick: () => { host = d; hostSeg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === d))); push(); } }, d === 'light' ? 'Light page' : 'Dark page')));

  body.append(
    h('div', { class: 'sec', style: { marginBottom: '24px' } }, h('h3', {}, 'Add it to your site'), h('p', { class: 'muted small', style: { margin: '-6px 0 14px' } }, 'Paste this line before </body> on every page where you want the button.'), codeBlock(snippetFor(site))),
    h('div', { class: 'wgrid' }, controls, h('div', { class: 'pv' }, h('div', { class: 'bar' }, h('span', { class: 'small muted' }, 'Live preview. Nothing is sent.'), h('span', { class: 'row' }, devSeg, hostSeg)), h('div', { class: 'stage' }, stage))));
  document.body.append(bar);
}

// ---------- integrations
const VERIFY_SAMPLE = "// Node.js. Reject anything that is not signed by your secret, or older than 5 minutes.\nimport { createHmac, timingSafeEqual } from 'node:crypto';\n\nfunction verify(rawBody, header, secret, toleranceSec = 300) {\n  const parts = Object.fromEntries(header.split(',').map((p) => p.trim().split('=')));\n  const t = Number(parts.t);\n  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;   // stale or missing timestamp\n  const expected = createHmac('sha256', secret).update(t + '.' + rawBody).digest('hex');\n  const a = Buffer.from(expected), b = Buffer.from(parts.v1 || '');\n  return a.length === b.length && timingSafeEqual(a, b);\n}\n// use the raw request body (the exact bytes), not re-serialised JSON:\n// verify(rawBody, req.headers['x-feedback-signature'], process.env.FEEDBACK_WEBHOOK_SECRET)";
const KIND = {
  slack: { title: 'Slack', desc: 'A message in a channel for each new feedback.', hint: 'Paste a Slack Incoming Webhook URL (https://hooks.slack.com/services/...).' },
  discord: { title: 'Discord', desc: 'A neat embed in a channel, with mentions switched off.', hint: 'Paste a Discord webhook URL (https://discord.com/api/webhooks/...).' },
  webhook: { title: 'Webhooks', desc: 'POST JSON to your own endpoint, signed with a secret.', hint: 'An HTTPS URL. Each request carries X-Feedback-Signature: t=<unix time>,v1=<HMAC-SHA256 of "t.body">. Check it, and reject timestamps older than 5 minutes.' },
};
async function integrationsTab(body, site) {
  const wrap = h('div', { class: 'igrid' });
  const when = (iso) => new Date(iso).toLocaleString();
  const secrets = {};
  const secretCard = (kind, label, secret) => { secrets[kind] = h('div', { class: 'card secret', role: 'status' }, h('h3', {}, label), h('p', { class: 'muted small' }, 'Copy it now. For your security it is not shown again.'), h('div', { class: 'code', id: 'secret-value' }, secret, h('button', { class: 'btn sm', type: 'button', onclick: async (e) => { try { await navigator.clipboard.writeText(secret); e.target.textContent = 'Copied'; } catch { toast('Select and copy it'); } } }, 'Copy'))); };

  async function load() {
    let list;
    try { list = (await api(`sites/${site.id}/integrations`)).integrations; } catch (x) { wrap.replaceChildren(h('div', { class: 'empty' }, illus(stateArt(x)), h('p', {}, x.message))); return; }
    const alertOn = site.alert_email;
    const emailCard = h('div', { class: 'icard', id: 'card-email' }, h('div', { class: 'hd' }, h('span', { class: 'lg' }, ic('mail', 'line')), h('div', { class: 't' }, h('h3', {}, 'Email alerts'), h('p', {}, `An email to ${S.me.email} for each new feedback. Reply goes straight to the visitor.`)),
      h('label', { class: 'switch', 'data-tip': 'Email alerts' }, h('input', { type: 'checkbox', id: 'alert-toggle', checked: alertOn, 'aria-label': 'Email alerts', onchange: async (e) => { try { const r = await api('sites/' + site.id, { method: 'PATCH', body: { alert_email: e.target.checked } }); site.alert_email = r.alert_email; toast(r.alert_email ? 'Email alerts on' : 'Email alerts off'); } catch (x) { toast(x.message); e.target.checked = !e.target.checked; } } }), h('span'))));
    const kindCard = (kind) => {
      const k = KIND[kind], mine = list.filter((i) => i.kind === kind);
      const url = h('input', { type: 'text', placeholder: 'https://', autocomplete: 'off', spellcheck: 'false', 'aria-label': `${k.title} URL`, class: 'i-url' });
      const err = h('p', { class: 'err', role: 'alert' });
      return h('div', { class: 'icard', 'data-kind': kind, id: 'card-' + kind },
        h('div', { class: 'hd' }, h('span', { class: 'lg' }, kind === 'webhook' ? ic('link', 'line') : brandIcon(kind)), h('div', { class: 't' }, h('h3', {}, k.title), h('p', {}, k.desc)), h('span', { class: 'status ' + (mine.some((i) => i.enabled) ? 'live' : '') }, h('i'), mine.length ? (mine.some((i) => i.enabled) ? 'Connected' : 'Off') : 'Not connected')),
        secrets[kind] || null,
        mine.map((i) => h('div', { class: 'integ' + (i.enabled ? '' : ' off') },
          h('div', { class: 'u' }, h('span', {}, i.url), h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: i.enabled, 'aria-label': 'Enabled', onchange: async (e) => { try { await api('integrations/' + i.id, { method: 'PATCH', body: { enabled: e.target.checked } }); load(); } catch (x) { toast(x.message); e.target.checked = !e.target.checked; } } }), h('span'))),
          h('div', { class: 'st ' + (i.last_status || 'none') }, h('i'), i.last_status === 'ok' ? `Last delivery ok, ${when(i.last_at)}` : i.last_status === 'failed' ? `Last delivery failed, ${when(i.last_at)}: ${i.last_error || 'error'}` : 'No deliveries yet'),
          h('div', { class: 'row' },
            h('button', { class: 'btn sm', type: 'button', onclick: async (e) => { e.target.disabled = true; try { const r = await api(`integrations/${i.id}/test`, { method: 'POST', body: {} }); toast(r.ok ? 'Test sent' : 'Test failed: ' + r.error); } catch (x) { toast(x.message); } load(); } }, 'Send test'),
            kind === 'webhook' ? h('button', { class: 'btn sm', type: 'button', onclick: async (e) => { if (!(await confirmDialog({ title: 'Make a new signing secret?', text: 'The old one stops working right away.', confirmLabel: 'Make new secret', trigger: e.currentTarget }))) return; try { const r = await api(`integrations/${i.id}/secret`, { method: 'POST', body: {} }); secretCard(kind, 'New signing secret', r.secret); load(); } catch (x) { toast(x.message); } } }, 'New secret') : null,
            h('button', { class: 'btn sm danger', type: 'button', onclick: async (e) => { if (!(await confirmDialog({ title: 'Delete this integration?', text: 'Feedback will stop being sent to it. This cannot be undone.', confirmLabel: 'Delete integration', danger: true, trigger: e.currentTarget }))) return; try { await api('integrations/' + i.id, { method: 'DELETE', body: {} }); load(); } catch (x) { toast(x.message); } } }, 'Delete')))),
        h('form', { onsubmit: async (e) => { e.preventDefault(); err.textContent = ''; try { const r = await api(`sites/${site.id}/integrations`, { method: 'POST', body: { kind, url: url.value } }); if (r.secret) secretCard(kind, 'Signing secret for the new webhook', r.secret); load(); } catch (x) { err.textContent = x.message; } } },
          h('div', { class: 'addrow' }, url, h('button', { class: 'btn primary sm', type: 'submit' }, mine.length ? 'Add another' : 'Connect')), h('p', { class: 'hint' }, k.hint), err),
        kind === 'webhook' ? h('details', { class: 'verify' }, h('summary', {}, 'How to verify the signature'), h('p', { class: 'hint' }, 'The header is signed with your secret over the timestamp and the exact body, so a captured request cannot be replayed later.'), codeBlock(VERIFY_SAMPLE)) : null);
    };
    const soon = h('div', { class: 'icard soon', id: 'card-whatsapp' }, h('div', { class: 'hd' }, h('span', { class: 'lg' }, brandIcon('whatsapp')), h('div', { class: 't' }, h('h3', {}, 'WhatsApp'), h('p', {}, 'Alerts where your customers already are.')), h('span', { class: 'status wait' }, h('i'), 'Coming soon')));
    wrap.replaceChildren(emailCard, kindCard('slack'), kindCard('discord'), kindCard('webhook'), soon);
  }
  body.append(wrap);
  await load();
}

// ---------- settings
function settingsTab(body, site) {
  const name = h('input', { type: 'text', id: 's-name', maxlength: 60, value: site.name });
  const domains = h('input', { type: 'text', id: 's-domains', value: site.domains.join(', '), placeholder: 'example.com, *.example.com' });
  const msg = h('p', { class: 'small', role: 'status', style: { margin: '10px 0 0' } });
  const paused = site.active === false;
  const confirmIn = h('input', { type: 'text', id: 's-confirm', autocomplete: 'off', placeholder: site.name, 'aria-label': 'Type the site name to confirm' });
  const del = h('button', { class: 'btn danger', type: 'button', id: 'delete-site', disabled: true, onclick: async () => { del.disabled = true; try { await api('sites/' + site.id, { method: 'DELETE', body: { confirm: confirmIn.value } }); toast('Site deleted'); S.sites = S.sites.filter((s) => s.id !== site.id); location.hash = '#/'; } catch (x) { toast(x.message); del.disabled = confirmIn.value !== site.name; } } }, 'Delete this site for good');
  confirmIn.addEventListener('input', () => { del.disabled = confirmIn.value !== site.name; });
  body.append(h('div', { class: 'settings' },
    h('div', { class: 'card' }, h('h3', {}, 'Site details'),
      h('div', { class: 'field', style: { marginTop: '16px' } }, h('label', { class: 'f', for: 's-name' }, 'Name'), name),
      h('div', { class: 'field' }, h('label', { class: 'f', for: 's-domains' }, 'Domains that may send feedback'), domains, h('div', { class: 'hint' }, 'Hostnames separated by commas; *.example.com covers subdomains. Feedback from any other website is refused. Empty means anywhere (fine while testing).')),
      h('button', { class: 'btn primary', type: 'button', id: 'save-details', onclick: async () => { try { const u = await api('sites/' + site.id, { method: 'PATCH', body: { name: name.value, domains: domains.value } }); domains.value = u.domains.join(', '); msg.style.color = ''; msg.textContent = 'Saved.'; loadSites(); } catch (x) { msg.style.color = 'var(--bad)'; msg.textContent = x.message; } } }, 'Save details'), msg,
      h('p', { class: 'muted small', style: { margin: '16px 0 0' } }, 'Public key: ', h('code', {}, site.public_key), ' · Plan: ', site.plan)),
    h('div', { class: 'card' }, h('h3', {}, paused ? 'Paused' : 'Pause this site'),
      h('p', { class: 'muted', style: { margin: '6px 0 16px' } }, paused ? 'The widget is hidden and no feedback is accepted. Your inbox and integrations are untouched.' : 'Hides the button for visitors and stops accepting feedback, without removing anything. You can resume at any time.'),
      h('button', { class: 'btn' + (paused ? ' primary' : ''), type: 'button', id: 'toggle-pause', onclick: async () => { try { await api('sites/' + site.id, { method: 'PATCH', body: { active: paused } }); toast(paused ? 'Resumed' : 'Paused'); route(); } catch (x) { toast(x.message); } } }, paused ? 'Resume site' : 'Pause site'),
      h('p', { class: 'hint' }, 'Changes reach visitors within about a minute, because widget settings are cached for 60 seconds.')),
    h('div', { class: 'card danger-zone' }, h('h3', {}, 'Danger zone'),
      h('p', { class: 'muted', style: { margin: '6px 0 16px' } }, 'Deleting a site removes it, all its feedback and its integrations. This cannot be undone. The embed line stops working.'),
      h('label', { class: 'f', for: 's-confirm' }, ['Type ', h('b', {}, site.name), ' to confirm']), confirmIn, h('div', { style: { marginTop: '12px' } }, del))));
}

// ---------- routing
async function route() {
  nav();
  if (!S.me) {
    try { const d = await (await fetch('/api/owner/me', { credentials: 'same-origin' })).json(); S.me = d.email ? d : null; } catch { S.me = null; }
  }
  if (!S.me) return signIn();
  const hash = location.hash;
  try {
    const m = /^#\/site\/([0-9a-f-]{36})(?:\/(widget|integrations|settings))?$/.exec(hash);
    if (m) await siteView(m[1], m[2] || '');
    else if (hash === '#/new') { await overview(); openAdd(); }
    else await overview();
  } catch (x) {
    if (x.message === 'signed out') return;
    $app.replaceChildren(h('div', { class: 'center' }, illus(stateArt(x), 240), h('h1', {}, stateTitle(x) + '. ', h('span', { class: 'rest' }, x.message)), h('p', { style: { marginTop: '24px' } }, h('button', { class: 'btn primary', type: 'button', onclick: () => route() }, 'Try again'), ' ', h('a', { class: 'btn', href: '#/' }, 'Back to your sites'))));
  }
}
addEventListener('hashchange', route);
route();
