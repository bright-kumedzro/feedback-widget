// Loads the real widget in preview mode for the dashboard's live customiser. The key comes from ?key=, validated first.
// The dashboard also tells this page whether to show a light or dark host page (same-origin messages only).
const key = new URLSearchParams(location.search).get('key');
if (key && /^[\w-]{6,40}$/.test(key)) {
  const s = document.createElement('script');
  s.src = '/w.js';
  s.setAttribute('data-site', key);
  s.setAttribute('data-preview', '');
  document.body.appendChild(s);
}
addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data || e.data.fb !== 'host') return;
  document.body.classList.toggle('dark', e.data.dark === true);
});
