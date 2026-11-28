/* Feedback widget. One <script>, no dependencies. Built to public/w.js by scripts/build.mjs (esbuild, minified).
   Embed: <script src="https://feedback.brightkumedzro.com/w.js" data-site="KEY" async></script>
   Optional overrides for quick tests: data-color, data-position. The dashboard theme is the source of truth.
   It never reads cookies or page content, and stores nothing on the host origin. Everything lives in a shadow root so the host page's CSS can't touch it. */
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

  var D = { color: '#33adff', font: '', position: 'bottom-right', label: 'Feedback', icon: 'chat', radius: 14, mode: 'auto', title: "How's it going?", nudge: 'subtle', teaser: '' },
    // every visible string lives here, so a translation is one object
    T = {
      sub: 'Tap a face. We read every message.', grp: 'How was your experience?',
      names: ['Awful', 'Poor', 'Okay', 'Good', 'Love it'],
      ph: ["What's on your mind?", 'What went wrong?', 'What went wrong?', 'What would make it better?', 'What did you love?', 'What did you love?'],
      msg: 'Your message', em: "Email, if you'd like a reply", join: 'Or just write a message',
      go: 'Send feedback', sending: 'Sending…', retry: 'Try again', err: 'Could not send that. Check your connection and try again. Your message is still here.',
      thanks: 'Thanks!', read: '{n} will read this.', team: 'The team', close: 'Close', teaser: 'Got a sec? 👋', dismiss: 'Dismiss',
    },
    FACES = ['😠', '🙁', '😐', '🙂', '😍'],
    ICONS = { chat: '<path d="M21 12a8 8 0 0 1-11.7 7L3 21l2-5.3A8 8 0 1 1 21 12z"/>', smile: '<circle cx="12" cy="12" r="9.5"/><path d="M8 14.5a5 5 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/>' };

  var CSS = __CSS__;

  var HTML =
    '<style>' + CSS + '</style><div class="w"><div class="dk"><button class="l" type="button" aria-haspopup="dialog" aria-expanded="false"><span class="i"></span><span class="lb"></span></button>' +
    '<div class="tz" hidden><span class="tt" aria-hidden="true"></span><button class="tx" type="button" aria-label="' + T.dismiss + '">&times;</button></div></div>' +
    '<div class="p" role="dialog" aria-labelledby="ti" hidden>' +
    '<div class="hd"><div><div class="ti" id="ti" role="heading" aria-level="2" tabindex="-1"></div><div class="sb">' + T.sub + '</div></div><button class="x" type="button" aria-label="' + T.close + '">&times;</button></div>' +
    '<form novalidate><div class="rg" role="radiogroup" aria-label="' + T.grp + '"></div><div class="wd" aria-live="polite"></div><button class="jn" type="button">' + T.join + '</button>' +
    '<div class="rv"><div class="rw"><label for="m">' + T.msg + '</label><textarea id="m" maxlength="2000" rows="3"></textarea><div class="ct"></div>' +
    '<label for="e">' + T.em + '</label><input id="e" type="email" autocomplete="email" maxlength="254" placeholder="you@example.com">' +
    '<input class="h" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
    '<p class="er" role="alert"></p><button class="go" type="submit"></button></div></div></form>' +
    '<div class="ok" role="status" hidden><svg class="ck" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 14-16"/></svg><b>' + T.thanks + '</b><p></p><button class="go cl" type="button">' + T.close + '</button></div>' +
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
      go = $('.go'), ok = $('.ok'), badge = $('.b'), wd = $('.wd'), ct = $('.ct'), tz = $('.tz'), hdt = $('.hd>div'), btns = [], rating = 0, opened = 0, theme, timer;

    for (var i = 0; i < 5; i++) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'rb'; b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
      b.setAttribute('aria-label', T.names[i]); b.title = T.names[i]; b.tabIndex = i ? -1 : 0; b.textContent = FACES[i]; b.setAttribute('data-v', i + 1);
      rg.appendChild(b); btns.push(b);
    }
    function pick(v, focus) {
      rating = v;
      btns.forEach(function (x, j) { x.setAttribute('aria-checked', String(j + 1 === v)); x.tabIndex = j + 1 === v || (!v && !j) ? 0 : -1; });
      rg.classList.toggle('s', !!v);
      wd.innerHTML = '<span></span>';   // a fresh element, so the label's entrance animation plays on every pick
      if (v) wd.firstChild.textContent = T.names[v - 1];
      msg.placeholder = T.ph[v];
      if (v) form.classList.add('f');   // a face is the first tap: the message and email slide open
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
    $('.jn').addEventListener('click', function () { form.classList.add('f'); msg.focus(); });   // message only, no rating

    var POS = { 'bottom-right': 'br', 'bottom-left': 'bl', 'top-right': 'tr', 'top-left': 'tl' }, mode = 'subtle', seen = '';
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
      $('.i').innerHTML = ic && '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ic + '</svg>';   // static markup from this file only
      $('.lb').textContent = lab;
      L.setAttribute('aria-label', lab || 'Feedback');
      L.style.padding = lab ? '' : '0 15px';
      var dir = document.documentElement.dir || document.dir || 'auto';
      w.dir = dir;
      mode = ['off', 'subtle', 'playful'].indexOf(theme.nudge) > -1 ? theme.nudge : 'subtle';
      $('.tt').textContent = String(theme.teaser || '').trim().slice(0, 40) || T.teaser;   // plain text, always
      var k = mode + '|' + $('.tt').textContent;
      if (PV && seen && k !== seen) { clearTimeout(rp); rp = setTimeout(replay, 900); }   // the dashboard preview shows a changed nudge by itself
      seen = k;
    }

    var t0 = Object.assign({}, cfg.theme);
    if (s.getAttribute('data-color')) t0.color = s.getAttribute('data-color');
    if (s.getAttribute('data-position')) t0.position = s.getAttribute('data-position');
    var rp;
    apply(t0);
    if (cfg.badge) badge.hidden = false;   // decided by the server's plan; nothing on the page can pass a flag to hide it

    /* The attention nudge, while the launcher is closed. Per page view only (nothing is stored): a wiggle ~3.5 s after the page is
       idle and a teaser bubble, then at most two quieter wiggles. Hover, focus, opening or dismissing stops it for good; it never
       runs in a hidden tab, and with reduced motion only the bubble shows, once, standing still. */
    var rm = matchMedia('(prefers-reduced-motion: reduce)'), st = 0, tms = [], pend;
    function later(f, ms) { tms.push(setTimeout(function () { if (st) return; if (document.hidden) pend = f; else f(); }, ms)); }
    document.addEventListener('visibilitychange', function () { if (!document.hidden && pend && !st) { var f = pend; pend = 0; later(f, 700); } });
    function showTz() { tz.hidden = false; void tz.offsetWidth; tz.classList.add('on'); }
    function hideTz() { tz.classList.remove('on'); setTimeout(function () { if (!tz.classList.contains('on')) tz.hidden = true; }, 320); }
    function calm() { tms.forEach(clearTimeout); tms = []; pend = 0; L.classList.remove('wg', 'pl', 'pr'); }
    function stop(keep) { st = 1; calm(); if (!keep) hideTz(); }
    function fire(n) {
      var pl = mode === 'playful';
      if (!rm.matches) {
        L.classList.add('wg'); if (pl) L.classList.add('pl', 'pr');
        tms.push(setTimeout(function () { L.classList.remove('wg', 'pl', 'pr'); }, 3200));
      }
      if (n === 0 || (pl && n === 1)) { showTz(); tms.push(setTimeout(hideTz, 4200)); }
    }
    function plan(first) {
      [first, 45000, 120000].forEach(function (ms, n) { if (n && rm.matches) return; later(function () { fire(n); }, ms); });
    }
    function replay() {   // dashboard preview only: close the panel, run the nudge for the chosen style, then show the panel again
      stop(); st = 0; if (!P.hidden) close(0);
      if (mode !== 'off') { later(function () { fire(0); }, 500); if (mode === 'playful' && !rm.matches) later(function () { fire(1); }, 5600); }
      later(function () { if (P.hidden) open(); }, mode === 'off' ? 1800 : mode === 'playful' ? 11000 : 6200);
    }
    if (!PV && mode !== 'off') {
      var boot = function () { var f = function () { plan(3500); }; window.requestIdleCallback ? requestIdleCallback(f, { timeout: 3000 }) : setTimeout(f, 300); };
      document.readyState === 'complete' ? boot() : addEventListener('load', boot, { once: true });
    }
    L.addEventListener('pointerenter', function () { stop(); });
    L.addEventListener('focus', function () { stop(); });
    tz.addEventListener('pointerenter', function () { stop(1); });
    tz.addEventListener('pointerleave', function () { if (st) tms.push(setTimeout(hideTz, 1200)); });
    $('.tx').addEventListener('click', function () { stop(); });
    $('.tt').addEventListener('click', function () { open(); });

    function trap(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(1); return; }
      if (e.key !== 'Tab') return;
      // only what a person could actually reach: not the message fields before a face is picked, not the "just write" link after
      var f = Array.prototype.filter.call(P.querySelectorAll('button,textarea,input,a[href]'), function (x) { return x.tabIndex >= 0 && !x.disabled && !x.closest('[hidden]') && !x.hasAttribute('hidden') && x.getClientRects().length && getComputedStyle(x).visibility !== 'hidden'; });
      if (!f.length) return;
      var a = sr.activeElement, first = f[0], last = f[f.length - 1];
      // from the heading (where open() puts focus), Tab goes straight to the faces; Esc is the quick way out
      if (!e.shiftKey && a === $('.ti')) { var rb = P.querySelector('.rb[tabindex="0"]'); if (rb && !rb.closest('[hidden]')) { e.preventDefault(); rb.focus(); return; } }
      if (e.shiftKey && (a === first || !P.contains(a))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (a === last || !P.contains(a))) { e.preventDefault(); first.focus(); }
    }
    function open() {
      stop();
      P.hidden = false; w.classList.add('o'); L.setAttribute('aria-expanded', 'true');
      opened = Date.now(); clearTimeout(timer);
      form.hidden = false; ok.hidden = true; hdt.hidden = false; er.textContent = ''; go.textContent = T.go; go.classList.remove('sn'); ready();
      document.addEventListener('keydown', trap, true);
      if (!PV) $('.ti').focus();   // the heading, not a face: nothing looks pre-picked, and screen readers announce the question
    }
    function close(back) {
      clearTimeout(timer); P.hidden = true; w.classList.remove('o'); L.setAttribute('aria-expanded', 'false');
      document.removeEventListener('keydown', trap, true);
      if (back) L.focus();
    }
    L.addEventListener('click', function () { P.hidden ? open() : close(1); });
    $('.x').addEventListener('click', function () { close(1); });
    $('.cl').addEventListener('click', function () { close(1); });

    function burst() {   // a few specks in the site colour; CSS does the moving, and with reduced motion there are none
      if (rm.matches) return;
      for (var j = 0; j < 12; j++) {
        var d = document.createElement('i');
        d.className = 'pt'; d.style.setProperty('--a', j * 30 + 'deg'); d.style.setProperty('--d', -(58 + (j % 3) * 14) + 'px');
        ok.appendChild(d);
      }
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = msg.value.trim();
      if (!rating && !text) { return; }
      er.textContent = ''; go.disabled = true; go.textContent = T.sending; go.classList.add('sn');
      var done = function () {
        form.hidden = true; ok.hidden = false; hdt.hidden = true; msg.value = ''; msg.style.height = ''; ct.textContent = ''; mail.value = ''; go.classList.remove('sn');
        form.classList.remove('f'); pick(0);
        ok.querySelectorAll('.pt').forEach(function (n) { n.remove(); });
        $('.ok p').textContent = T.read.replace('{n}', String(cfg.name || '').trim() || T.team);
        burst(); $('.cl').focus();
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
        .catch(function () { go.disabled = false; go.classList.remove('sn'); go.textContent = T.retry; er.textContent = T.err; });
    });

    document.body.appendChild(host);
    pick(0);

    if (PV) {
      open();
      window.addEventListener('message', function (e) {
        if (e.origin !== location.origin || !e.data) return;
        if (e.data.fb === 'theme') apply(e.data.theme);
        else if (e.data.fb === 'nudge') replay();
      });
      parent.postMessage({ fb: 'ready' }, location.origin);
    }
  }
})();
