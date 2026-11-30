/* Feedback widget. One <script>, no dependencies. Built to public/w.js by scripts/build.mjs (esbuild, minified).
   Embed: <script src="https://feedback.brightkumedzro.com/w.js" data-site="KEY" async></script>
   Optional overrides for quick tests: data-color, data-position. The dashboard theme is the source of truth.
   It never reads cookies or page content, and stores nothing on the host origin. Everything lives in a shadow root so the host page's CSS can't touch it.
   It does read the host page's computed body colours and font (and nothing else) so the panel can blend in. */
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

  var D = { color: '#33adff', colorDark: '', font: '', position: 'bottom-right', label: 'Feedback', icon: 'face', faces: 'hand', radius: 14, mode: 'auto', title: 'Send feedback', nudge: 'subtle', teaser: '' },
    // every visible string lives here, so a translation is one object
    T = {
      sub: 'Tap a face. We read every message.', subn: 'We read every message.', grp: 'How was your experience?',
      names: ['Bad', 'Poor', 'Okay', 'Good', 'Great'],
      ph: ["What's on your mind?", 'What went wrong? (optional)', 'What went wrong? (optional)', 'What would make it better? (optional)', 'What made you pick that? (optional)', 'What made you pick that? (optional)'],
      msg: 'Your message', em: "Your email, if you'd like a reply", join: 'Or just write a message',
      go: 'Send', sending: 'Sending…', retry: 'Try again', err: 'Could not send that. Check your connection and try again. Your message is still here.',
      thanks: 'Thanks!', read: '{n} will read this.', team: 'The team', close: 'Close', teaser: 'Got a sec? 👋', dismiss: 'Dismiss',
    },
    FACES = ['😠', '🙁', '😐', '🙂', '😍'],
    // Hand-drawn faces: an uneven outline that overlaps where it closes, then brows, eyes (a dot when the path ends in h.1) and a mouth.
    // Clean faces are the same five expressions with a true circle and even arcs. All static markup from this file, never user input.
    OUT = 'M24.6 5.6c10.1-.2 18 7.9 18.1 18 .2 10.5-7.6 18.9-18.1 19.1C14.2 43 5.8 35.1 5.6 24.9 5.4 14.6 13.4 6.1 23.6 5.7c1.4 0 2.9.1 4.2.5',
    RING = 'M26 3.2c9.4.4 20.6 6.6 20.2 19.8-.4 13.6-11.8 22.5-23.4 21.6C10.7 43.7 2.4 34.5 3 22.6 3.6 10.9 13.4 3.4 24.4 3.6c5.5.1 10.4 2 14.3 5.4',
    HAND = [
      [['M13.9 17.4c2.3.4 4.4 1.4 6 2.9', 'M34 17.2c-2.4.5-4.4 1.5-6 3'], ['M17.2 23.1h.1', 'M30.6 23.1h.1'], 'M15.9 34.6c2.4-4.1 13.4-4.6 16.4.1'],
      [0, ['M17.4 22.4h.1', 'M30.5 22.2h.1'], 'M17.2 33.1c3-2.4 11-2.6 13.9.3'],
      [0, ['M17.3 22.2h.1', 'M30.6 22.3h.1'], 'M17.4 31.2c4.6.6 9.3-.4 13.6.2'],
      [0, ['M17.3 21.9h.1', 'M30.6 21.8h.1'], 'M16.4 28.6c2.7 4.8 12.7 5.1 15.3-.4'],
      [0, ['M14.9 22.4c1.1-2.3 4.1-2.4 5.2-.1', 'M27.9 22.2c1.1-2.3 4.1-2.3 5.2 0'], 'M15.6 27.3c.9 8.5 15.9 8.8 17-.3-5.7 1.3-11.3 1.4-17 .3z'],
    ],
    CLEAN = [
      [['M14.5 17l6 2.6', 'M33.5 17l-6 2.6'], ['M17.5 23.5h.1', 'M30.5 23.5h.1'], 'M16.5 35q7.5-7 15 0'],
      [0, ['M17.5 22h.1', 'M30.5 22h.1'], 'M17 33q7-5 14 0'],
      [0, ['M17.5 22h.1', 'M30.5 22h.1'], 'M17.5 32h13'],
      [0, ['M17.5 21.5h.1', 'M30.5 21.5h.1'], 'M16.5 28q7.5 8 15 0'],
      [0, ['M14.5 23q3-4.5 6 0', 'M27.5 23q3-4.5 6 0'], 'M15.5 28h17a8.5 8.5 0 0 1-17 0z'],
    ],
    ICONS = { chat: '<path d="M21 12a8 8 0 0 1-11.7 7L3 21l2-5.3A8 8 0 1 1 21 12z"/>', smile: '<circle cx="12" cy="12" r="9.5"/><path d="M8 14.5a5 5 0 0 0 8 0M9 9.5h.01M15 9.5h.01"/>' },
    // panel neutrals used when the host page gives nothing usable: background, text, border, soft text
    FB = { l: ['#ffffff', '#161616', '#e6e5e1', '#5f5f5c'], d: ['#141414', '#f1f1ef', '#2a2a2a', '#a7a7a3'] };

  function face(st, i) {
    var f = (st === 'clean' ? CLEAN : HAND)[i], p = function (d) { return '<path' + (/h\.1$/.test(d) ? ' class="dt"' : '') + ' d="' + d + '"/>'; };
    return '<svg class="fc" viewBox="0 0 48 48" aria-hidden="true">' + (st === 'clean' ? '<circle cx="24" cy="24" r="19"/>' : '<path d="' + OUT + '"/>') + (f[0] ? f[0].map(p).join('') : '') + f[1].map(p).join('') + p(f[2]) + '</svg>';
  }

  var CSS = __CSS__;

  var HTML =
    '<style>' + CSS + '</style><div class="w"><div class="dk"><button class="l" type="button" aria-haspopup="dialog" aria-expanded="false"><span class="i"></span><span class="lb"></span></button>' +
    '<div class="tz" hidden><span class="tt" aria-hidden="true"></span><button class="tx" type="button" aria-label="' + T.dismiss + '">&times;</button></div></div>' +
    '<div class="p" role="dialog" aria-labelledby="ti" hidden>' +
    '<div class="hd"><div><div class="ti" id="ti" role="heading" aria-level="2" tabindex="-1"></div><div class="sb"></div></div><button class="x" type="button" aria-label="' + T.close + '">&times;</button></div>' +
    '<form novalidate><div class="rg" role="radiogroup" aria-label="' + T.grp + '"></div><div class="wd" aria-live="polite"></div><button class="jn" type="button">' + T.join + '</button>' +
    '<div class="rv"><div class="rw"><label class="sr" for="m">' + T.msg + '</label><textarea id="m" maxlength="2000" rows="3"></textarea><div class="ct"></div>' +
    '<input class="h" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">' +
    '<p class="er" role="alert"></p><div class="ro"><label class="sr" for="e">' + T.em + '</label><input id="e" type="email" autocomplete="email" maxlength="254" placeholder="' + T.em + '"><button class="go" type="submit"></button></div></div></div></form>' +
    '<div class="ok" role="status" hidden><svg class="ck" viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 14-16"/></svg><b>' + T.thanks + '</b><p></p><button class="go cl" type="button">' + T.close + '</button></div>' +
    '<a class="b" href="https://www.brightkumedzro.com/?ref=feedback-badge" target="_blank" rel="noopener" hidden>Feedback by Bright Kumedzro</a>' +
    '</div></div>';

  // colours: parse what getComputedStyle gives (rgb()/rgba(), or color(srgb ...)) into [r,g,b], or 0 when transparent or not understood
  function rgb(c) {
    var m = /^(rgba?|color)\(([^)]+)\)$/.exec(c), a;
    if (!m) return 0;
    a = m[2].replace('srgb', '').split(/[\s,\/]+/).filter(Boolean).map(parseFloat);
    if (m[1] === 'color') a = a.map(function (v, i) { return i < 3 ? v * 255 : v; });
    return a.length > 3 && a[3] < 0.9 || a.length < 3 || a.some(isNaN) ? 0 : a.slice(0, 3);
  }
  function hex2(h) { var n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  function hx(a) { return '#' + a.map(function (v) { return (256 | Math.round(v)).toString(16).slice(1); }).join(''); }
  function lum(a) {
    var x = a.map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2];
  }
  function cr(a, b) { var p = lum(a), q = lum(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); }
  function mix(f, b, t) { return f.map(function (v, i) { return b[i] + (v - b[i]) * t; }); }
  function on(a) { return cr(a, [255, 255, 255]) >= cr(a, [5, 5, 5]) ? '#fff' : '#050505'; }   // white or near-black, whichever reads better (always AA)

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
      go = $('.go'), ok = $('.ok'), badge = $('.b'), wd = $('.wd'), ct = $('.ct'), tz = $('.tz'), hdt = $('.hd>div'), btns = [], rating = 0, opened = 0, theme, timer, fs = '';

    // the faces: rebuilt whenever the face style changes (the dashboard preview changes it live)
    function build(st) {
      fs = st; rating = 0; rg.textContent = ''; btns = [];
      rg.hidden = wd.hidden = $('.jn').hidden = st === 'none';
      form.classList.toggle('f', st === 'none');
      $('.sb').textContent = st === 'none' ? T.subn : T.sub;
      for (var i = 0; i < 5 && st !== 'none'; i++) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'rb' + (st === 'emoji' ? ' em' : ''); b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', 'false');
        b.setAttribute('aria-label', T.names[i]); b.title = T.names[i]; b.tabIndex = i ? -1 : 0; b.setAttribute('data-v', i + 1);
        b.innerHTML = (st === 'emoji' ? '<span class="e" aria-hidden="true">' + FACES[i] + '</span>' : face(st, i)) +
          '<svg class="rn" viewBox="0 0 49 48" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="' + RING + '"/></svg><span class="nm" aria-hidden="true">' + T.names[i] + '</span>';
        rg.appendChild(b); btns.push(b);
      }
      pick(0);
    }
    function pick(v, focus) {
      rating = v;
      btns.forEach(function (x, j) { x.setAttribute('aria-checked', String(j + 1 === v)); x.tabIndex = j + 1 === v || (!v && !j) ? 0 : -1; });
      rg.classList.toggle('s', !!v);
      wd.innerHTML = '<span></span>';
      if (v) wd.firstChild.textContent = T.names[v - 1];
      msg.placeholder = fs === 'none' ? T.ph[0] : T.ph[v];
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
      if (w.dir === 'rtl' && (k === 'ArrowRight' || k === 'ArrowLeft')) d = -d;
      pick((btns.indexOf(e.target) + d + 5) % 5 + 1, 1);
    });
    $('.jn').addEventListener('click', function () { form.classList.add('f'); msg.focus(); });   // message only, no rating

    /* Colours. The launcher and accents use the site's brand colour (colorDark in dark mode, when set). The panel takes its background and
       text from the host page's body (falling back to html, then to clean neutrals), so it blends in. Re-read when the panel opens, when the
       host changes its own theme (class/style/data-theme on html or body), and when the system scheme changes. */
    var mq = matchMedia('(prefers-color-scheme:dark)'), rt;
    function paint() {
      if (!theme) return;
      var cs = getComputedStyle(document.body), bg = rgb(cs.backgroundColor) || rgb(getComputedStyle(document.documentElement).backgroundColor), fg = rgb(cs.color),
        hd = bg ? lum(bg) < 0.25 : fg ? lum(fg) > 0.5 : null,
        dk = theme.mode === 'dark' ? true : theme.mode === 'light' ? false : hd === null ? mq.matches : hd,
        p = bg && fg && hd === dk && cr(bg, fg) >= 4.5 ? [bg, fg, mix(fg, bg, 0.14), mix(fg, bg, 0.72)] : FB[dk ? 'd' : 'l'].map(hex2),
        c = hex2(/^#[0-9a-f]{6}$/i.test(theme.color) ? theme.color : D.color),
        ac = dk && /^#[0-9a-f]{6}$/i.test(theme.colorDark) ? hex2(theme.colorDark) : c,
        a = cr(ac, p[0]) >= 3 ? ac : p[1],   // an accent too close to the panel colour to see falls back to the text colour
        v = function (k, x) { w.style.setProperty(k, x); };
      v('--c', hx(ac)); v('--t', on(ac)); v('--a', hx(a)); v('--at', on(a));
      v('--bg', hx(p[0])); v('--fg', hx(p[1])); v('--bd', hx(p[2])); v('--mu', hx(p[3])); v('--in', hx(mix(p[1], p[0], 0.035)));
      w.classList.toggle('d', dk);
      var hf = getComputedStyle(document.body).fontFamily;   // the host's own font, copied in because the shadow root starts from a blank slate
      if (!String(theme.font || '').trim()) { if (hf) v('--f', hf); else w.style.removeProperty('--f'); }
    }
    function sched() { clearTimeout(rt); rt = setTimeout(function () { paint(); rt = setTimeout(paint, 500); }, 50); }   // twice: hosts often fade their theme change
    [document.documentElement, document.body].forEach(function (e) { new MutationObserver(sched).observe(e, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-mode', 'data-color-scheme'] }); });
    if (mq.addEventListener) mq.addEventListener('change', sched);

    var POS = { 'bottom-right': 'br', 'bottom-left': 'bl', 'top-right': 'tr', 'top-left': 'tl' }, mode = 'subtle', seen = '';
    function apply(t) {
      theme = Object.assign({}, D, t || {});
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
      }
      paint();
      var pos = POS[theme.position] || 'br';
      w.className = 'w ' + pos + (w.classList.contains('d') ? ' d' : '') + (P.hidden ? '' : ' o');
      $('.ti').textContent = theme.title || D.title;
      var fc = ['hand', 'clean', 'emoji', 'none'].indexOf(theme.faces) > -1 ? theme.faces : 'hand';
      if (fc !== fs) build(fc);
      var ic = theme.icon === 'face' ? face('hand', 3) : Object.prototype.hasOwnProperty.call(ICONS, theme.icon) ? '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[theme.icon] + '</svg>' : '', lab = String(theme.label || '').trim() || (ic ? '' : D.label);
      $('.i').innerHTML = ic;   // static markup from this file only
      L.classList.toggle('fa', theme.icon === 'face');
      $('.lb').textContent = lab;
      L.setAttribute('aria-label', lab || 'Feedback');
      L.classList.toggle('nl', !lab);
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
    document.body.appendChild(host);   // in the page before the first apply, so the host's computed colours and font can be read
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
      stop(); paint();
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

    function burst() {   // a few specks in the brand colour; CSS does the moving, and with reduced motion there are none
      if (rm.matches) return;
      for (var j = 0; j < 12; j++) {
        var d = document.createElement('i');
        d.className = 'pt'; d.style.setProperty('--a2', j * 30 + 'deg'); d.style.setProperty('--d', -(58 + (j % 3) * 14) + 'px');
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
        form.classList.toggle('f', fs === 'none'); pick(0);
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
