// Loading this page never uses up the emailed token; only the button does (a POST), so mail scanners can't burn it.
const token = new URLSearchParams(location.search).get('token') || '';
const go = document.getElementById('go'), err = document.getElementById('err');
go.addEventListener('click', async () => {
  go.disabled = true; err.textContent = '';
  try {
    const r = await fetch('/api/auth/verify', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
    
    if (!r.ok) throw new Error('This link has expired or was already used. Go back and ask for a new one.');
    location.replace('/app');
  } catch (e) { err.textContent = e.message; go.disabled = false; }
});
