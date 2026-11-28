// Loads the real widget in preview mode for the dashboard's live customiser. The key comes from ?key=.
const key = new URLSearchParams(location.search).get('key');
if (key && /^[\w-]{6,40}$/.test(key)) {
  const s = document.createElement('script');
  s.src = '/w.js';
  s.setAttribute('data-site', key);
  s.setAttribute('data-preview', '');
  document.body.appendChild(s);
}
