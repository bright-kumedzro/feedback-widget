// The dashboard. Plain JS, no framework. Feedback is untrusted input: everything from the server goes through
// textContent / setAttribute via h(), never innerHTML.
const root = document.getElementById('root');
const FACES = ['', '😠', '🙁', '😐', '🙂', '😍'];
const NAMES = ['', 'Very bad', 'Bad', 'Okay', 'Good', 'Great'];
const DEFAULT_THEME = { color: '#33adff', font: '', position: 'bottom-right', label: 'Feedback', icon: 'chat', radius: 14, mode: 'auto', title: 'Send feedback' };
const FONTS = ['Inter', 'Plus Jakarta Sans', 'DM Sans', 'Poppins', 'Nunito', 'Lora', 'Space Grotesk', 'Work Sans'];

function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'selected') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  return el;
}

let me = null;
async function api(path, { method = 'GET', body } = {}) {
  const r = await fetch('/api/owner/' + path, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  if (r.status === 401) { me = null; route(); throw new Error('signed out'); }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

function toast(text) {
  const t = h('div', { class: 'toast', role: 'status' }, text);
  document.body.append(t);
  setTimeout(() => t.remove(), 2200);
}

const ago = (iso) => {
  const s = Math.max(1, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return Math.floor(s / 60) + ' min ago';
  if (s < 86400) return Math.floor(s / 3600) + ' h ago';
  if (s < 86400 * 14) return Math.floor(s / 86400) + ' d ago';
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

// ---- sign in
function signIn() {
  const params = new URLSearchParams(location.search);
  const err = h('p', { class: 'err', role: 'alert' }, params.get('error') ? 'That sign-in link has expired or was already used. Ask for a new one.' : '');
  const email = h('input', { type: 'email', id: 'email', required: true, autocomplete: 'email', placeholder: 'you@example.com' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Email me a sign-in link');
  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      btn.disabled = true; err.textContent = '';
      try {
        const r = await fetch('/api/auth/request', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: email.value }) });
        if (r.status === 429) throw new Error('Too many tries. Wait a little and try again.');
        if (!r.ok) throw new Error('Check the email address and try again.');
        root.replaceChildren(sent(email.value));
      } catch (x) { err.textContent = x.message; btn.disabled = false; }
    },
  }, h('div', { class: 'field' }, h('label', { class: 'f', for: 'email' }, 'Your email'), email), btn, err);
  root.replaceChildren(h('div', { class: 'center' },
    h('h1', {}, 'Sign in'),
    h('p', { class: 'muted' }, 'No password. We email you a link that signs you in.'),
    h('div', { class: 'card' }, form)));
}
function sent(address) {
  return h('div', { class: 'center' },
    h('div', { class: 'big-icon' }, '📬'),
    h('h1', {}, 'Check your email'),
    h('p', { class: 'muted' }, 'If ', h('b', {}, address), ' can sign in, a link is on its way. It works once and expires in 15 minutes.'),
    h('p', {}, h('button', { class: 'btn', type: 'button', onclick: signIn }, 'Use a different email')));
}

// ---- sites list
async function sitesView() {
  const { sites } = await api('sites');
  const name = h('input', { type: 'text', id: 'sname', maxlength: 60, placeholder: 'My shop', required: true });
  const domains = h('input', { type: 'text', id: 'sdomains', placeholder: 'myshop.com, www.myshop.com' });
  const err = h('p', { class: 'err', role: 'alert' });
  const form = h('form', {
    class: 'card hidden', id: 'addform',
    onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try { const s = await api('sites', { method: 'POST', body: { name: name.value, domains: domains.value } }); location.hash = '#/site/' + s.id + '/widget'; }
      catch (x) { err.textContent = x.message; }
    },
  },
    h('h2', {}, 'Add a site'),
    h('div', { class: 'field' }, h('label', { class: 'f', for: 'sname' }, 'Name'), name),
    h('div', { class: 'field' }, h('label', { class: 'f', for: 'sdomains' }, 'Domains that may send feedback'), domains,
      h('div', { class: 'muted small', style: 'margin-top:4px' }, 'Hostnames separated by commas. Use *.example.com for subdomains. Leave empty while you set up; it then accepts feedback from anywhere.')),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'submit' }, 'Add site'), h('button', { class: 'btn', type: 'button', onclick: () => form.classList.add('hidden') }, 'Cancel')), err);
  root.replaceChildren(
    h('div', { class: 'row', style: 'justify-content:space-between;margin-bottom:20px' },
      h('div', {}, h('h1', {}, 'Your sites'), h('p', { class: 'muted', style: 'margin:0' }, sites.length ? 'Open a site to read feedback or change its widget.' : 'Add your first site to get the embed line.')),
      h('button', { class: 'btn primary', type: 'button', onclick: () => { form.classList.remove('hidden'); name.focus(); } }, '+ Add site')),
    form,
    h('div', { class: 'grid', style: 'margin-top:14px' }, sites.map((s) =>
      h('a', { class: 'card site', href: '#/site/' + s.id },
        h('b', {}, s.name),
        h('div', { class: 'muted small', style: 'margin-bottom:10px' }, s.domains.length ? s.domains.join(', ') : 'Accepts feedback from anywhere'),
        h('span', { class: 'pill' + (s.new_count ? ' new' : '') }, s.new_count + ' new'), ' ',
        h('span', { class: 'pill' }, s.total + ' total'), ' ',
        s.plan === 'pro' ? h('span', { class: 'pill' }, 'Pro') : null,
        s.active === false ? h('span', { class: 'pill paused' }, 'Paused') : null))));
}

// ---- one site
async function siteView(id, tab) {
  const site = await api('sites/' + id);
  const tabs = [['inbox', 'Inbox'], ['widget', 'Widget'], ['integrations', 'Integrations'], ['settings', 'Settings']];
  const body = h('div');
  root.replaceChildren(...[
    h('p', { class: 'small', style: 'margin:0 0 8px' }, h('a', { href: '#/' }, '← All sites')),
    h('div', { class: 'row', style: 'justify-content:space-between' },
      h('div', { class: 'row' }, h('h1', { style: 'margin:0' }, site.name),
        site.active === false ? h('span', { class: 'pill paused' }, 'Paused') : null,
        site.active === false ? h('button', { class: 'btn small primary', type: 'button', id: 'resume', onclick: async () => { try { await api('sites/' + id, { method: 'PATCH', body: { active: true } }); toast('Resumed. The button returns within a minute.'); route(); } catch (x) { toast(x.message); } } }, 'Resume') : null),
      site.new_count ? h('span', { class: 'pill new' }, site.new_count + ' new') : null),
    site.active === false ? h('p', { class: 'muted small', style: 'margin:8px 0 0' }, 'This site is paused: the button is hidden for visitors and no feedback is accepted. Resume it to switch the widget back on.') : null,
    h('nav', { class: 'tabs', 'aria-label': 'Site sections' }, tabs.map(([k, label]) => h('a', { href: `#/site/${id}${k === 'inbox' ? '' : '/' + k}`, 'aria-current': k === tab ? 'page' : null }, label))),
    body].filter(Boolean));
  if (tab === 'widget') widgetTab(body, site);
  else if (tab === 'integrations') await integrationsTab(body, site);
  else if (tab === 'settings') settingsTab(body, site);
  else await inboxTab(body, site);
}

// inbox
async function inboxTab(body, site) {
  const f = { status: '', rating: '' };
  const list = h('div', { class: 'card', style: 'padding:6px 18px' });
  const more = h('button', { class: 'btn', type: 'button', style: 'margin-top:14px' }, 'Load more');
  const qs = (extra = {}) => new URLSearchParams(Object.entries({ ...f, ...extra }).filter(([, v]) => v)).toString();
  let next = null;

  const exportLink = h('a', { class: 'btn small', href: '#', download: '' }, 'Export CSV');
  const status = h('select', { 'aria-label': 'Filter by status', onchange: () => { f.status = status.value; load(true); } },
    h('option', { value: '' }, 'All statuses'), h('option', { value: 'new' }, 'New'), h('option', { value: 'done' }, 'Done'));
  const rating = h('select', { 'aria-label': 'Filter by rating', onchange: () => { f.rating = rating.value; load(true); } },
    h('option', { value: '' }, 'Any rating'), [5, 4, 3, 2, 1].map((n) => h('option', { value: n }, `${FACES[n]} ${NAMES[n]}`)));

  function item(it) {
    const row = h('article', { class: 'fb' + (it.status === 'done' ? ' isdone' : '') },
      h('div', { class: 'face', title: it.rating ? NAMES[it.rating] : 'No rating', 'aria-label': it.rating ? `Rating ${it.rating} of 5, ${NAMES[it.rating]}` : 'No rating' }, it.rating ? FACES[it.rating] : '·'),
      h('div', {},
        h('p', { class: 'msg' + (it.message ? '' : ' none') }, it.message || 'No message'),
        h('div', { class: 'meta' },
          it.email ? h('span', {}, it.email) : null,
          it.page_url ? h('span', { title: it.page_url }, pathOf(it.page_url)) : null,
          h('span', {}, [it.device, it.os, it.browser].filter(Boolean).join(' · ')),
          it.viewport ? h('span', {}, it.viewport) : null,
          it.lang ? h('span', {}, it.lang) : null,
          h('time', { datetime: it.created_at, title: new Date(it.created_at).toLocaleString() }, ago(it.created_at)))),
      h('div', { class: 'acts' },
        h('span', { class: 'pill ' + it.status }, it.status),
        h('button', {
          class: 'btn small', type: 'button',
          onclick: async (e) => {
            const to = it.status === 'done' ? 'new' : 'done';
            e.target.disabled = true;
            try { await api('feedback/' + it.id, { method: 'PATCH', body: { status: to } }); it.status = to; row.replaceWith(item(it)); } catch (x) { toast(x.message); e.target.disabled = false; }
          },
        }, it.status === 'done' ? 'Undo' : 'Mark done'),
        h('button', {
          class: 'btn small danger', type: 'button',
          onclick: async () => {
            if (!confirm('Delete this feedback for good?')) return;
            try { await api('feedback/' + it.id, { method: 'DELETE' }); row.remove(); if (!list.children.length) empty(); } catch (x) { toast(x.message); }
          },
        }, 'Delete')));
    return row;
  }
  const empty = () => list.replaceChildren(h('div', { class: 'empty' }, f.status || f.rating ? 'Nothing matches these filters.' : 'No feedback yet. Add the embed line from the Widget tab to your site and it will show up here.'));

  async function load(reset) {
    if (reset) { list.replaceChildren(); next = null; }
    const { items, next: n } = await api(`sites/${site.id}/feedback?${qs(next ? { before: next } : {})}`);
    next = n;
    exportLink.href = `/api/owner/sites/${site.id}/export.csv?${qs()}`;
    for (const it of items) list.append(item(it));
    if (reset && !items.length) empty();
    more.classList.toggle('hidden', !next);
  }
  more.onclick = () => load(false);

  const u = site.usage;
  body.append(...[
    u.missed > 0 ? h('div', { class: 'card', style: 'border-color:var(--bad);margin-bottom:14px' }, `This site hit its free limit of ${u.cap} feedback a month, so ${u.missed} newer ${u.missed === 1 ? 'message was' : 'messages were'} not saved. Visitors still saw "Thank you".`) : null,
    h('div', { class: 'filters' }, status, rating, h('span', { class: 'grow' }), h('span', { class: 'muted small' }, `${u.month} of ${u.cap} this month`), exportLink),
    list, more].filter(Boolean));
  await load(true);
}
function pathOf(u) { try { const x = new URL(u); return x.host + x.pathname; } catch { return u; } }

// widget tab: install line, customiser, live preview
function widgetTab(body, site) {
  const theme = { ...DEFAULT_THEME, ...site.theme };
  const origin = location.origin;
  const snippet = `<script src="${origin}/w.js" data-site="${site.public_key}" async></script>`;
  let alertOn = site.alert_email;
  const frame = h('iframe', { title: 'Live widget preview', src: `/app/preview?key=${encodeURIComponent(site.public_key)}` });
  const push = () => frame.contentWindow?.postMessage({ fb: 'theme', theme }, location.origin);
  addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.fb === 'ready' && e.source === frame.contentWindow) push(); });

  const field = (label, input, id) => h('div', { class: 'field' }, h('label', { class: 'f', for: id }, label), input);
  const bind = (id, key, conv = (v) => v) => (e) => { theme[key] = conv(e.target.value); push(); };
  const sel = (id, key, opts) => h('select', { id, onchange: bind(id, key) }, opts.map(([v, t]) => h('option', { value: v, selected: theme[key] === v }, t)));

  const color = h('input', { type: 'color', id: 'c-color', value: theme.color, oninput: (e) => { theme.color = e.target.value; hex.value = e.target.value; push(); } });
  const hex = h('input', { type: 'text', id: 'c-hex', value: theme.color, maxlength: 7, 'aria-label': 'Colour hex code', style: 'width:110px', oninput: (e) => { if (/^#[0-9a-f]{6}$/i.test(e.target.value)) { theme.color = e.target.value.toLowerCase(); color.value = theme.color; push(); } } });
  const radiusOut = h('span', { class: 'muted small' }, theme.radius + ' px');
  const fonts = h('datalist', { id: 'fontlist' }, FONTS.map((f) => h('option', { value: f })));
  const msg = h('span', { class: 'muted small' });
  const save = h('button', {
    class: 'btn primary', type: 'button',
    onclick: async () => {
      save.disabled = true; msg.textContent = '';
      try { await api('sites/' + site.id, { method: 'PATCH', body: { theme, alert_email: alertOn } }); msg.textContent = 'Saved. Live on your site within 5 minutes.'; }
      catch (x) { msg.textContent = x.message; msg.style.color = 'var(--bad)'; } finally { save.disabled = false; }
    },
  }, 'Save changes');

  body.append(
    h('div', { class: 'card', style: 'margin-bottom:20px' },
      h('h2', {}, 'Add it to your site'),
      h('p', { class: 'muted small', style: 'margin-top:0' }, 'Paste this line before </body> on every page where you want the button.'),
      h('div', { class: 'code' }, snippet, h('button', { class: 'btn small', type: 'button', onclick: async (e) => { try { await navigator.clipboard.writeText(snippet); e.target.textContent = 'Copied'; setTimeout(() => (e.target.textContent = 'Copy'), 1600); } catch { toast('Select the line and copy it'); } } }, 'Copy')),
      site.domains.length ? null : h('p', { class: 'muted small', style: 'margin-bottom:0' }, 'This site accepts feedback from anywhere. Add its domain under Settings once it is live.')),
    h('div', { class: 'split' },
      h('div', { class: 'card' },
        h('h2', {}, 'Customise'),
        h('div', { class: 'field' }, h('label', { class: 'f', for: 'c-hex' }, 'Colour'), h('div', { class: 'row' }, color, hex)),
        field('Panel title', h('input', { type: 'text', id: 'c-title', maxlength: 60, value: theme.title, oninput: bind('c-title', 'title') }), 'c-title'),
        field('Button label', h('input', { type: 'text', id: 'c-label', maxlength: 24, value: theme.label, oninput: bind('c-label', 'label') }), 'c-label'),
        field('Button icon', sel('c-icon', 'icon', [['chat', 'Chat bubble'], ['smile', 'Smile'], ['none', 'No icon']]), 'c-icon'),
        field('Position', sel('c-pos', 'position', [['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-right', 'Top right'], ['top-left', 'Top left']]), 'c-pos'),
        field('Panel theme', sel('c-mode', 'mode', [['auto', 'Match the visitor (auto)'], ['light', 'Light'], ['dark', 'Dark']]), 'c-mode'),
        field('Font (any Google Font name, empty = system font)', h('input', { type: 'text', id: 'c-font', list: 'fontlist', maxlength: 50, value: theme.font, placeholder: 'System font', oninput: bind('c-font', 'font') }), 'c-font'), fonts,
        h('div', { class: 'field' }, h('label', { class: 'f', for: 'c-radius' }, 'Corner radius ', radiusOut),
          h('input', { type: 'range', id: 'c-radius', min: 0, max: 28, value: theme.radius, oninput: (e) => { theme.radius = +e.target.value; radiusOut.textContent = theme.radius + ' px'; push(); } })),
        h('div', { class: 'field' }, h('label', { class: 'f' }, h('input', { type: 'checkbox', id: 'c-alert', checked: alertOn, onchange: (e) => { alertOn = e.target.checked; }, style: 'margin-right:8px' }), 'Email me when new feedback arrives')),
        h('div', { class: 'row' }, save, msg)),
      h('div', { class: 'preview' }, h('div', { class: 'bar' }, 'Live preview: this is the real widget, nothing is sent'), frame)));
  frame.addEventListener('load', push);
}

// settings: details, pause, danger zone
function settingsTab(body, site) {
  const name = h('input', { type: 'text', id: 's-name', maxlength: 60, value: site.name });
  const domains = h('input', { type: 'text', id: 's-domains', value: site.domains.join(', '), placeholder: 'example.com, *.example.com' });
  const msg = h('p', { class: 'small', role: 'status', style: 'margin:10px 0 0' });
  const paused = site.active === false;
  const confirm = h('input', { type: 'text', id: 's-confirm', autocomplete: 'off', placeholder: site.name, 'aria-label': 'Type the site name to confirm' });
  const del = h('button', {
    class: 'btn danger', type: 'button', id: 'delete-site', disabled: true,
    onclick: async () => {
      del.disabled = true;
      try { await api('sites/' + site.id, { method: 'DELETE', body: { confirm: confirm.value } }); toast('Site deleted'); location.hash = '#/'; }
      catch (x) { toast(x.message); del.disabled = confirm.value !== site.name; }
    },
  }, 'Delete this site for good');
  confirm.addEventListener('input', () => { del.disabled = confirm.value !== site.name; });
  body.append(h('div', { style: 'display:grid;gap:16px;max-width:620px' },
    h('div', { class: 'card' },
      h('h2', {}, 'Site details'),
      h('div', { class: 'field' }, h('label', { class: 'f', for: 's-name' }, 'Name'), name),
      h('div', { class: 'field' }, h('label', { class: 'f', for: 's-domains' }, 'Domains that may send feedback'), domains,
        h('div', { class: 'muted small', style: 'margin-top:4px' }, 'Hostnames separated by commas; *.example.com covers subdomains. Feedback from any other website is refused. Empty means anywhere (fine while testing).')),
      h('button', {
        class: 'btn primary', type: 'button', id: 'save-details',
        onclick: async () => {
          try { const u = await api('sites/' + site.id, { method: 'PATCH', body: { name: name.value, domains: domains.value } }); domains.value = u.domains.join(', '); msg.style.color = ''; msg.textContent = 'Saved.'; }
          catch (x) { msg.style.color = 'var(--bad)'; msg.textContent = x.message; }
        },
      }, 'Save details'), msg,
      h('p', { class: 'muted small', style: 'margin:16px 0 0' }, 'Public key: ', h('code', {}, site.public_key), ' · Plan: ', site.plan)),
    h('div', { class: 'card' },
      h('h2', {}, paused ? 'Paused' : 'Pause this site'),
      h('p', { class: 'muted', style: 'margin-top:0' }, paused
        ? 'The widget is hidden and no feedback is accepted. Your inbox and integrations are untouched.'
        : 'Hides the button for visitors and stops accepting feedback, without removing anything. You can resume at any time.'),
      h('button', {
        class: 'btn' + (paused ? ' primary' : ''), type: 'button', id: 'toggle-pause',
        onclick: async () => {
          try { await api('sites/' + site.id, { method: 'PATCH', body: { active: paused } }); toast(paused ? 'Resumed' : 'Paused'); route(); } catch (x) { toast(x.message); }
        },
      }, paused ? 'Resume site' : 'Pause site'),
      h('p', { class: 'muted small', style: 'margin:12px 0 0' }, 'Changes reach visitors within about a minute, because the widget settings are cached for 60 seconds.')),
    h('div', { class: 'card danger-zone' },
      h('h2', {}, 'Danger zone'),
      h('p', { class: 'muted', style: 'margin-top:0' }, 'Deleting a site removes it, all its feedback and its integrations. This cannot be undone. The embed line stops working.'),
      h('label', { class: 'f', for: 's-confirm' }, ['Type ', h('b', {}, site.name), ' to confirm']), confirm,
      h('div', { style: 'margin-top:12px' }, del))));
}

// integrations: webhook / Slack / Discord
const KIND_LABEL = { webhook: 'Webhook', slack: 'Slack', discord: 'Discord' };
const KIND_HINT = {
  webhook: 'We POST JSON to this HTTPS URL for each new feedback, signed with a secret in the X-Feedback-Signature header (sha256 HMAC of the body).',
  slack: 'Paste a Slack Incoming Webhook URL (https://hooks.slack.com/services/...).',
  discord: 'Paste a Discord webhook URL (https://discord.com/api/webhooks/...).',
};
async function integrationsTab(body, site) {
  const wrap = h('div', { style: 'display:grid;gap:14px;max-width:760px' });
  const kind = h('select', { id: 'i-kind', 'aria-label': 'Type', style: 'width:auto' }, Object.entries(KIND_LABEL).map(([v, t]) => h('option', { value: v }, t)));
  const url = h('input', { type: 'text', id: 'i-url', placeholder: 'https://', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'URL' });
  const hint = h('p', { class: 'muted small', style: 'margin:8px 0 0' }, KIND_HINT.webhook);
  const err = h('p', { class: 'err', role: 'alert', style: 'margin:8px 0 0' });
  const secretBox = h('div');
  kind.addEventListener('change', () => { hint.textContent = KIND_HINT[kind.value]; });

  function secretCard(label, secret) {
    secretBox.replaceChildren(h('div', { class: 'card secret', role: 'status' },
      h('b', {}, label), h('p', { class: 'muted small', style: 'margin:4px 0 10px' }, 'Copy it now. For your security it is not shown again.'),
      h('div', { class: 'code', id: 'secret-value' }, secret, h('button', { class: 'btn small', type: 'button', onclick: async (e) => { try { await navigator.clipboard.writeText(secret); e.target.textContent = 'Copied'; } catch { toast('Select and copy it'); } } }, 'Copy'))));
  }
  const when = (iso) => new Date(iso).toLocaleString();

  async function load() {
    const { integrations } = await api(`sites/${site.id}/integrations`);
    wrap.replaceChildren(
      h('div', { class: 'card' },
        h('h2', {}, 'Send new feedback somewhere'),
        h('form', {
          class: 'row', onsubmit: async (e) => {
            e.preventDefault(); err.textContent = '';
            try {
              const r = await api(`sites/${site.id}/integrations`, { method: 'POST', body: { kind: kind.value, url: url.value } });
              url.value = '';
              if (r.secret) secretCard('Signing secret for the new webhook', r.secret); else secretBox.replaceChildren();
              load();
            } catch (x) { err.textContent = x.message; }
          },
        }, kind, h('span', { class: 'grow', style: 'min-width:200px' }, url), h('button', { class: 'btn primary', type: 'submit' }, 'Add')),
        hint, err),
      secretBox,
      ...(integrations.length ? integrations.map((i) => h('div', { class: 'card integ' + (i.enabled ? '' : ' off'), 'data-kind': i.kind },
        h('div', { class: 'row', style: 'justify-content:space-between' },
          h('div', { style: 'min-width:0' }, h('b', {}, KIND_LABEL[i.kind]), ' ', h('span', { class: 'muted small', style: 'overflow-wrap:anywhere' }, i.url)),
          h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked: i.enabled, 'aria-label': 'Enabled', onchange: async (e) => { try { await api('integrations/' + i.id, { method: 'PATCH', body: { enabled: e.target.checked } }); load(); } catch (x) { toast(x.message); e.target.checked = !e.target.checked; } } }), ' ', i.enabled ? 'On' : 'Off')),
        h('p', { class: 'small status ' + (i.last_status || 'none'), style: 'margin:10px 0' },
          i.last_status === 'ok' ? `Last delivery ok, ${when(i.last_at)}` : i.last_status === 'failed' ? `Last delivery failed, ${when(i.last_at)}: ${i.last_error || 'error'}` : 'No deliveries yet'),
        h('div', { class: 'row' },
          h('button', { class: 'btn small', type: 'button', onclick: async (e) => { e.target.disabled = true; try { const r = await api(`integrations/${i.id}/test`, { method: 'POST', body: {} }); toast(r.ok ? 'Test sent' : 'Test failed: ' + r.error); } catch (x) { toast(x.message); } load(); } }, 'Send test'),
          i.kind === 'webhook' ? h('button', { class: 'btn small', type: 'button', onclick: async () => { if (!confirm('Make a new signing secret? The old one stops working.')) return; try { const r = await api(`integrations/${i.id}/secret`, { method: 'POST', body: {} }); secretCard('New signing secret', r.secret); } catch (x) { toast(x.message); } } }, 'New secret') : null,
          h('button', { class: 'btn small danger', type: 'button', onclick: async () => { if (!confirm('Delete this integration?')) return; try { await api('integrations/' + i.id, { method: 'DELETE' }); load(); } catch (x) { toast(x.message); } } }, 'Delete'))))
        : [h('div', { class: 'empty' }, 'No integrations yet. Add a webhook, Slack or Discord above.')]));
  }
  body.append(wrap);
  await load();
}

// ---- routing
async function route() {
  const who = document.getElementById('who');
  if (!me) {
    try { me = await (await fetch('/api/owner/me', { credentials: 'same-origin' })).json().then((d) => (d.email ? d : null)); } catch { me = null; }
  }
  who.classList.toggle('hidden', !me);
  if (!me) return signIn();
  document.getElementById('me').textContent = me.email;
  const m = /^#\/site\/([0-9a-f-]{36})(?:\/(widget|integrations|settings))?$/.exec(location.hash);
  try { m ? await siteView(m[1], m[2] || 'inbox') : await sitesView(); }
  catch (x) { if (x.message !== 'signed out') root.replaceChildren(h('div', { class: 'empty' }, x.message, h('p', {}, h('a', { href: '#/' }, 'Back to your sites')))); }
}
document.getElementById('logout').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  me = null; location.hash = ''; route();
});
addEventListener('hashchange', route);
route();
