// Theme: light or dark, the same switch as brightkumedzro.com. Loaded synchronously in every <head> (CSP-safe: an external file),
// so data-theme is on <html> before the first paint. A saved choice ("theme" in localStorage) wins; with none, follow the system live.
(function () {
  var root = document.documentElement, KEY = 'theme';
  var mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  var mem = null;   // fallback when localStorage is blocked
  function saved() {
    try { var v = localStorage.getItem(KEY); if (v === 'light' || v === 'dark') return v; } catch (e) { /* blocked */ }
    return mem;
  }
  function effective() { return saved() || (mq && mq.matches ? 'dark' : 'light'); }
  function label() { return effective() === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'; }
  function apply() {
    var t = effective(), pinned = !!saved();
    root.setAttribute('data-theme', t);
    // <meta name="theme-color">: one per scheme. With a saved choice, pin the matching one; otherwise let the system pick.
    var metas = document.querySelectorAll('meta[name="theme-color"][data-for]');
    for (var i = 0; i < metas.length; i++) {
      var m = metas[i], mine = m.getAttribute('data-for');
      if (!m.hasAttribute('data-media')) m.setAttribute('data-media', m.getAttribute('media') || '');
      m.setAttribute('media', pinned ? (mine === t ? 'all' : 'not all') : m.getAttribute('data-media'));
    }
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var j = 0; j < btns.length; j++) btns[j].setAttribute('aria-label', label());
  }
  apply();
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('[data-theme-toggle]') : null;
    if (!b) return;
    var next = effective() === 'dark' ? 'light' : 'dark';
    mem = next;
    try { localStorage.setItem(KEY, next); } catch (x) { /* blocked: the choice lasts for this page only */ }
    apply();
  });
  if (mq) {
    var onSys = function () { if (!saved()) apply(); };
    if (mq.addEventListener) mq.addEventListener('change', onSys); else if (mq.addListener) mq.addListener(onSys);
  }
  addEventListener('storage', function (e) { if (e.key === KEY || e.key === null) apply(); });
  document.addEventListener('DOMContentLoaded', apply);
  window.fbTheme = { label: label, apply: apply, get: effective };
})();
