/* Feedback widget. One <script>, no dependencies. Built to public/w.js by scripts/build.mjs (esbuild, minified).
   Embed: <script src="https://feedback.brightkumedzro.com/w.js" data-site="KEY" async></script>
   Optional overrides for quick tests: data-color, data-position. The dashboard theme is the source of truth.
   It never reads cookies or page content. Everything lives in a shadow root so the host page's CSS can't touch it. */
(function () {
  var s = document.currentScript;
  // markup like <img name="currentScript"> can shadow document.currentScript, so only a real <script> is trusted
  if (!(s instanceof HTMLScriptElement)) s = document.querySelector('script[data-site][src$="/w.js"]');
  if (!s || !s.getAttribute('data-site')) return;
  var KEY = s.getAttribute('data-site'),
    O = new URL(s.src, location.href).origin,
    PV = s.hasAttribute('data-preview'),   // preview mode: used by the dashboard, never sends anything
    W = (window.__fbw = window.__fbw || {});
  if (W[KEY]) return;
  W[KEY] = 1;

  var D = { color: '#33adff', font: '', position: 'bottom-right', label: 'Feedback', icon: 'chat', radius: 14, mode: 'auto', title: 'Send feedback' },
    NAMES = ['Awful', 'Poor', 'Okay', 'Good', 'Love it'],
    FACES = ['😠', '🙁', '😐', '🙂', '😍'],
    ICONS = {
      chat: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.7 7L3 21l2-5.3A8 8 0 1 1 21 12z"/></svg>',
      smile: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M8 14.5a5 5 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/></svg>',
    },
    DARK = '--bg:#18181b;--fg:#fafafa;--mu:#a1a1aa;--bd:#3f3f46;--in:#27272a;--er:#fca5a5';

  var CSS =
    ':host{all:initial}*{box-sizing:border-box}' +
    '.w{--c:#33adff;--t:#111;--r:14px;--bg:#fff;--fg:#18181b;--mu:#71717a;--bd:#e4e4e7;--in:#f4f4f5;--er:#b91c1c;' +
    'font:14px/1.45 var(--f,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif);color:var(--fg)}' +
    '.w.d{' + DARK + '}@media(prefers-color-scheme:dark){.w.a{' + DARK + '}}' +
    'button,input,textarea{font:inherit;color:inherit}' +
    ':focus-visible{outline:2px solid var(--c);outline-offset:2px}' +
    '.l{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:8px;height:48px;padding:0 18px;border:0;border-radius:calc(var(--r)*3);background:var(--c);color:var(--t);font-weight:600;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.22),0 1px 3px rgba(0,0,0,.18);visibility:var(--feedback-launcher,visible)}' +
    '.l:empty{display:none}.i{display:flex}' +
    '.p{position:fixed;z-index:2147483001;width:340px;max-width:calc(100vw - 24px);max-height:calc(100vh - 100px);overflow:auto;background:var(--bg);border:1px solid var(--bd);border-radius:var(--r);box-shadow:0 12px 40px rgba(0,0,0,.28);padding:16px}' +
    '.p[hidden],[hidden]{display:none!important}' +
    // host pages can lift the button above their own bottom bars (--feedback-offset: 56px) or hide it while their own
    // sheet is open (--feedback-launcher: hidden): custom properties on the host's :root inherit into this shadow root
    '.br .l{bottom:calc(16px + var(--feedback-offset,0px));right:16px}.bl .l{bottom:calc(16px + var(--feedback-offset,0px));left:16px}.tr .l{top:16px;right:16px}.tl .l{top:16px;left:16px}' +
    '.br .p{bottom:calc(76px + var(--feedback-offset,0px));right:16px;transform-origin:100% 100%}.bl .p{bottom:calc(76px + var(--feedback-offset,0px));left:16px;transform-origin:0 100%}.tr .p{top:76px;right:16px;transform-origin:100% 0}.tl .p{top:76px;left:16px;transform-origin:0 0}' +
    '.hd{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px}' +
    '.ti{font-size:16px;font-weight:700}' +
    '.x{width:32px;height:32px;border:0;border-radius:50%;background:transparent;font-size:22px;line-height:1;color:var(--mu);cursor:pointer}.x:hover{background:var(--in)}' +
    '.rg{display:flex;gap:6px}.wd{min-height:20px;margin:6px 0 8px;font-size:12px;font-weight:700;color:var(--mu);text-align:center}' +
    '.rb{flex:1;height:44px;font-size:22px;line-height:1;border:1px solid var(--bd);border-radius:calc(var(--r)*.7);background:var(--in);cursor:pointer;padding:0}' +
    '.rb[aria-checked=true]{border-color:var(--c);box-shadow:inset 0 0 0 2px var(--c)}' +
    'label{display:block;margin:0 0 4px;font-size:12px;font-weight:600;color:var(--mu)}' +
    'textarea,input{display:block;width:100%;border:1px solid var(--bd);border-radius:calc(var(--r)*.7);background:var(--in);padding:9px 10px;margin-bottom:12px}' +
    'textarea{min-height:72px;max-height:160px;resize:none;overflow:auto}.ct{margin:-8px 0 8px;text-align:right;font-size:11px;color:var(--mu)}.ct:empty{display:none}' +
    '.go{width:100%;border:0;border-radius:calc(var(--r)*.7);background:var(--c);color:var(--t);font-weight:700;padding:11px;cursor:pointer}.go:disabled{opacity:.5;cursor:default}' +
    '.er{margin:0 0 10px;color:var(--er);font-size:13px}.er:empty{display:none}' +
    '.ok{text-align:center;padding:8px 0 4px}.ok b{display:block;font-size:18px;margin:10px 0 2px}.ok p{margin:0 0 14px;color:var(--mu)}.ck{width:52px;height:52px}.ck circle,.ck path{fill:none;stroke:var(--c);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}' +
    '.h{position:absolute;left:-9999px;width:1px;height:1px;opacity:0;overflow:hidden}' +
    '.b{display:block;margin-top:12px;text-align:center;font-size:11px;color:var(--mu);text-decoration:none}.b:hover{text-decoration:underline}' +
    '@media(max-width:480px){.w .p{left:0;right:0;bottom:0;top:auto;width:auto;max-width:none;max-height:88vh;border-radius:var(--r) var(--r) 0 0;padding-bottom:max(16px,env(safe-area-inset-bottom));transform-origin:50% 100%}' +
    '.w.o .l{visibility:hidden}textarea,input{font-size:16px}}' +
    '@media(prefers-reduced-motion:no-preference){.p:not([hidden]){animation:in .2s cubic-bezier(.2,.7,.2,1)}.rb,.l{transition:transform .14s,box-shadow .14s}.rb:hover,.l:hover{transform:translateY(-2px)}.l:hover{box-shadow:0 12px 28px rgba(0,0,0,.26)}.ck circle{stroke-dasharray:151;stroke-dashoffset:151;animation:dr .5s .05s forwards}.ck path{stroke-dasharray:36;stroke-dashoffset:36;animation:dr .35s .4s forwards}@keyframes dr{to{stroke-dashoffset:0}}@keyframes in{from{opacity:0;transform:scale(.92)}}}@media(prefers-reduced-motion:reduce){.ck circle,.ck path{stroke-dasharray:none}}';

  var HTML =
    '<style>' + CSS + '</style><div class="w"><button class="l" type="button" aria-haspopup="dialog" aria-expanded="false"><span class="i"></span><span class="lb"></span></button>' +
    '<div class="p" role="dialog" aria-labelledby="ti" hidden>' +
    '<div class="hd"><div class="ti" id="ti" role="heading" aria-level="2"></div><button class="x" type="button" aria-label="Close">&times;</button></div>' +
    '<form novalidate><div class="rg" role="radiogroup" aria-label="How was your experience?"></div><div class="wd" aria-live="polite"></div>' +
    '<label for="m">Your message</label><textarea id="m" maxlength="2000" rows="3" placeholder="What is on your mind?"></textarea><div class="ct"></div>' +
    '<label for="e">Email (optional)</label><input id="e" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com">' +
    '<input class="h" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
    '<p class="er" role="alert"></p><button class="go" type="submit">Send</button></form>' +
    '<div class="ok" role="status" hidden><svg class="ck" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 14-16"/></svg><b>Thanks!</b><p>It is on its way to the team.</p><button class="go cl" type="button">Close</button></div>' +
    '<a class="b" href="https://www.brightkumedzro.com/?ref=feedback-badge" target="_blank" rel="noopener" hidden>Feedback by Bright Kumedzro</a>' +
    '</div></div>';

  function lum(h) {
    var n = parseInt(h.slice(1), 16),
      a = [n >> 16, (n >> 8) & 255, n & 255].map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
  }

  function info() {
    var n = navigator, d = n.userAgentData, u = n.userAgent || '', b = '', o = '', dev = '';
    if (d && d.brands) {
      var br = d.brands.filter(function (x) { return !/not.?a.?brand/i.test(x.brand); });
      var p = br.filter(function (x) { return !/chromium/i.test(x.brand); })[0] || br[0];
      if (p) b = p.brand + ' ' + p.version;
      o = d.platform || '';
      dev = d.mobile ? 'mobile' : '';
    }
    if (!b) {
      var K = [['Edg', 'Edge'], ['OPR', 'Opera'], ['FxiOS', 'Firefox'], ['Firefox', 'Firefox'], ['CriOS', 'Chrome'], ['Chrome', 'Chrome'], ['Version', 'Safari']];
      for (var i = 0; i < K.length; i++) { var m = new RegExp(K[i][0] + '/(\\d+)').exec(u); if (m) { b = K[i][1] + ' ' + m[1]; break; } }
    }
    if (!o) o = /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /iPhone|iPad|iPod/.test(u) ? 'iOS' : /Mac OS/.test(u) ? 'macOS' : /CrOS/.test(u) ? 'ChromeOS' : /Linux/.test(u) ? 'Linux' : '';
    if (/iPad|Tablet|Android(?!.*Mobile)/.test(u)) dev = 'tablet';
    else if (!dev) dev = /Mobi|iPhone/.test(u) ? 'mobile' : 'desktop';
    return { browser: b, os: o, device: dev };
  }

  fetch(O + '/api/w/' + encodeURIComponent(KEY) + (PV ? '?preview=1' : ''), { credentials: 'omit' })
    .then(function (r) { if (!r.ok) throw 0; return r.json(); })
    .then(init)
    .catch(function () {});   // fail quietly: no config, no button

  function init(cfg) {
    var host = document.createElement('div');
    host.setAttribute('data-feedback-widget', '');
    var sr = host.attachShadow({ mode: 'open' });
    sr.innerHTML = HTML;
    var $ = function (c) { return sr.querySelector(c); },
      w = $('.w'), L = $('.l'), P = $('.p'), form = $('form'), rg = $('.rg'), msg = $('#m'), mail = $('#e'), hp = $('.h'), er = $('.er'),
      go = $('.go'), ok = $('.ok'), badge = $('.b'), wd = $('.wd'), ct = $('.ct'), btns = [], rating = 0, opened = 0, theme, timer;

    for (var i = 0; i < 5; i++) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rb'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
      b.setAttribute('aria-label', NAMES[i]); b.title = NAMES[i]; b.tabIndex = i ? -1 : 0; b.textContent = FACES[i]; b.setAttribute('data-v', i + 1);
      rg.appendChild(b); btns.push(b);
    }
    function pick(v, focus) {
      rating = v;
      btns.forEach(function (x, j) { x.setAttribute('aria-checked', String(j + 1 === v)); x.tabIndex = j + 1 === v || (!v && !j) ? 0 : -1; });
      wd.textContent = v ? NAMES[v - 1] : '';
      if (focus && v) btns[v - 1].focus();
      ready();
    }
    function ready() { go.disabled = !(rating || msg.value.trim()); }
    msg.addEventListener('input', function () {
      msg.style.height = 'auto'; msg.style.height = Math.min(msg.scrollHeight, 160) + 'px';
      ct.textContent = msg.value.length >= 1800 ? msg.value.length + ' / 2000' : '';
      ready();
    });
    rg.addEventListener('click', function (e) { var t = e.target.closest('.rb'); if (t) pick(+t.getAttribute('data-v'), 0); });
    rg.addEventListener('keydown', function (e) {
      var k = e.key, d = k === 'ArrowRight' || k === 'ArrowDown' ? 1 : k === 'ArrowLeft' || k === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      pick((btns.indexOf(e.target) + d + 5) % 5 + 1, 1);
    });

    function apply(t) {
      theme = Object.assign({}, D, t || {});
      var c = /^#[0-9a-f]{6}$/i.test(theme.color) ? theme.color : D.color, l = lum(c);
      w.style.setProperty('--c', c);
      w.style.setProperty('--t', 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#fff' : '#111');
      w.style.setProperty('--r', Math.max(0, Math.min(28, +theme.radius | 0)) + 'px');   // a bounded integer, never a raw string
      var f = String(theme.font || '').trim();
      if (/^[A-Za-z0-9 ]{1,40}$/.test(f) && f) {   // strict: letters, digits, spaces. Nothing else ever reaches CSS or a URL
        w.style.setProperty('--f', '"' + f + '",system-ui,sans-serif');
        var id = 'fbw-font-' + f.replace(/ /g, '-');
        if (!document.getElementById(id)) {
          var lk = document.createElement('link');
          lk.id = id; lk.rel = 'stylesheet';
          lk.href = 'https://fonts.googleapis.com/css2?family=' + encodeURIComponent(f).replace(/%20/g, '+') + ':wght@400;600;700&display=swap';
          document.head.appendChild(lk);
        }
      } else w.style.removeProperty('--f');
      var pos = POS[theme.position] || 'br';
      w.className = 'w ' + pos + ' ' + (theme.mode === 'dark' ? 'd' : theme.mode === 'light' ? '' : 'a') + (P.hidden ? '' : ' o');
      $('.ti').textContent = theme.title || D.title;
      var ic = ICONS[theme.icon] || '', lab = String(theme.label || '').trim() || (ic ? '' : D.label);
      $('.i').innerHTML = ic;   // static markup from this file only
      $('.lb').textContent = lab;
      L.setAttribute('aria-label', lab || 'Feedback');
      L.style.padding = lab ? '' : '0 15px';
      var dir = document.documentElement.dir || document.dir || 'auto';
      w.dir = dir;
    }
    var POS = { 'bottom-right': 'br', 'bottom-left': 'bl', 'top-right': 'tr', 'top-left': 'tl' };

    var t0 = Object.assign({}, cfg.theme);
    if (s.getAttribute('data-color')) t0.color = s.getAttribute('data-color');
    if (s.getAttribute('data-position')) t0.position = s.getAttribute('data-position');
    apply(t0);
    if (cfg.badge) badge.hidden = false;   // decided by the server's plan; nothing on the page can pass a flag to hide it

    function trap(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(1); return; }
      if (e.key !== 'Tab') return;
      var f = Array.prototype.filter.call(P.querySelectorAll('button,textarea,input,a[href]'), function (x) { return x.tabIndex >= 0 && !x.disabled && !x.closest('[hidden]') && !x.hasAttribute('hidden'); });
      if (!f.length) return;
      var a = sr.activeElement, first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (a === first || !P.contains(a))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
    function open() {
      P.hidden = false; w.classList.add('o'); L.setAttribute('aria-expanded', 'true');
      opened = Date.now(); clearTimeout(timer);
      form.hidden = false; ok.hidden = true; er.textContent = ''; go.textContent = 'Send'; ready();
      document.addEventListener('keydown', trap, true);
      if (!PV) (btns[rating ? rating - 1 : 0]).focus();
    }
    function close(back) {
      clearTimeout(timer); P.hidden = true; w.classList.remove('o'); L.setAttribute('aria-expanded', 'false');
      document.removeEventListener('keydown', trap, true);
      if (back) L.focus();
    }
    L.addEventListener('click', function () { P.hidden ? open() : close(1); });
    $('.x').addEventListener('click', function () { close(1); });
    $('.cl').addEventListener('click', function () { close(1); });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = msg.value.trim();
      if (!rating && !text) { return; }
      er.textContent = ''; go.disabled = true; go.textContent = 'Sending…';
      var done = function () {
        form.hidden = true; ok.hidden = false; msg.value = ''; msg.style.height = ''; ct.textContent = ''; mail.value = ''; pick(0); $('.cl').focus();
        if (!PV) timer = setTimeout(function () { if (!P.hidden) close(1); }, 4000);
      };
      if (PV) return setTimeout(done, 500);
      var u = info();
      var body = JSON.stringify({
        rating: rating || null, message: text, email: mail.value.trim(), hp: hp.value,
        t: Date.now() - opened, page: location.origin + location.pathname,   // never the query string or hash: they can hold tokens
        browser: u.browser, os: u.os, device: u.device, viewport: innerWidth + 'x' + innerHeight, lang: navigator.language || '',
      });
      fetch(O + '/api/w/' + encodeURIComponent(KEY) + '/feedback', { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: body })
        .then(function (r) { if (r.status === 204 || r.status === 429) return done(); throw 0; })   // 429 = over this site's plan limit: the visitor still just sees thanks
        .catch(function () { go.disabled = false; go.textContent = 'Try again'; er.textContent = 'Could not send. Check your connection and try again.'; });
    });

    document.body.appendChild(host);

    if (PV) {
      open();
      window.addEventListener('message', function (e) {
        if (e.origin !== location.origin || !e.data || e.data.fb !== 'theme') return;
        apply(e.data.theme);
      });
      parent.postMessage({ fb: 'ready' }, location.origin);
    }
  }
})();
