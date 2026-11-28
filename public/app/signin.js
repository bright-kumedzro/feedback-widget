// Loading this page never uses up the emailed token; only the button does (a POST), so mail scanners can't burn it.
const token = new URLSearchParams(location.search).get('token') || '';
const go = document.getElementById('go'), err = document.getElementById('err'), who = document.getElementById('who');
// Show which address this link signs in as before the button is pressed (the peek does not use the token up). A link that
// somebody else started and sent you would show their address, not yours: don't press it.
(async () => {
  try {
    const r = await fetch('/api/auth/peek', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
    if (!r.ok) throw new Error();
    const { email } = await r.json();
    who.textContent = 'Sign in as ' + email + '?';
    go.textContent = 'Yes, sign me in';
    go.disabled = false;
  } catch { err.textContent = 'This link has expired or was already used. Go back and ask for a new one.'; }
})();
go.addEventListener('click', async () => {
  go.disabled = true; err.textContent = '';
  try {
    const r = await fetch('/api/auth/verify', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
    
    if (!r.ok) throw new Error('This link has expired or was already used. Go back and ask for a new one.');
    location.replace('/app');
  } catch (e) { err.textContent = e.message; go.disabled = false; }
});
