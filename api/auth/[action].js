/* Owner sign-in by email link. request: POST {email}. peek: POST {token} (which address, nothing consumed). verify: GET ?token= forwards, POST {token} signs in. logout: POST.
   Tokens are random 32 bytes; only their SHA-256 is stored. Responses never reveal whether an email is allowed or known. */
import { db } from '../../lib/db.js';
import { APP_URL, sha256, hit, saltedHash, ipHash, json, readBody, sameOriginJson } from '../../lib/http.js';
import { sendMail, FROM_NOREPLY } from '../../lib/mail.js';
import { signInEmail } from '../../lib/emails.js';
import { background } from '../../lib/bg.js';
import { allowed, maskEmail, normEmail, validEmail, newToken, sessionCookie, clearCookie, cookieToken, SESSION_DAYS, TOKEN_MINUTES } from '../../lib/auth.js';

const fail = (res, e) => {
  console.error('auth error', e?.code || e?.message || 'unknown');   // no emails, tokens or IPs in logs
  return json(res, e?.code === 'NO_DB' || e?.code === 'NO_SECRET' ? 503 : 502, { error: 'unavailable' });
};

export default async function handler(req, res) {
  const action = req.query?.action || new URL(req.url, 'http://x').pathname.split('/').pop();
  try {
    if (action === 'request') return await request(req, res);
    if (action === 'verify') return await verify(req, res);
    if (action === 'peek') return await peek(req, res);
    if (action === 'logout') return await logout(req, res);
    return json(res, 404, { error: 'not found' });
  } catch (e) { return fail(res, e); }
}

const PER_EMAIL_HOUR = 5, PER_IP_HOUR = 20, GLOBAL_MAIL_HOUR = 200;

async function request(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  if (!sameOriginJson(req)) return json(res, 403, { error: 'forbidden' });
  const body = readBody(req, 1000);
  const email = normEmail(body?.email);
  if (!validEmail(email)) return json(res, 400, { error: 'email' });
  const q = await db();
  // limits count every attempt, allowed or not, so the answer never depends on who is on the list. ipHash buckets IPv6 by /64.
  const [perEmail, perIp] = await Promise.all([hit(q, 'ae:' + saltedHash(email, 'email'), 3600), hit(q, 'ai:' + ipHash(req), 3600)]);
  if (perEmail > PER_EMAIL_HOUR || perIp > PER_IP_HOUR) return json(res, 429, { error: 'slow down' });
  await purge(q);

  // Everything that differs between an allowed and a not-allowed address (token row, global cap, the mail itself) runs after
  // the response, so both answer in the same time. Past the global hourly cap no mail is sent, so sign-in emails can't
  // be used to drain the Resend quota; the visitor still sees the same reply.
  await background(async () => {
    if (!allowed(email)) return;
    if ((await hit(q, 'sg:mail', 3600)) > GLOBAL_MAIL_HOUR) { console.error('sign-in mail cap reached'); return; }
    const token = newToken();
    const exp = new Date(Date.now() + TOKEN_MINUTES * 60_000).toISOString();
    await q`INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (${sha256(token)}, ${email}, ${exp})`;
    const link = `${APP_URL()}/signin?token=${token}`;   // a page, not the API: opening it consumes nothing
    const firstTime = !(await q`SELECT 1 FROM owners WHERE email = ${email}`).length;   // first-timers also get the next steps
    await sendMail({ to: email, from: FROM_NOREPLY(), ...signInEmail({ link, minutes: TOKEN_MINUTES, firstTime }) });
  }, 'sign-in mail');
  return json(res, 200, { ok: true });
}

/* Housekeeping on every sign-in request: spent or long-dead login tokens and expired sessions, a bounded batch at a time. */
async function purge(q, tokens = true) {
  if (tokens) await q`DELETE FROM login_tokens WHERE token_hash IN
    (SELECT token_hash FROM login_tokens WHERE used_at IS NOT NULL OR expires_at < now() - interval '23 hours' LIMIT 200)`.catch(() => {});
  await q`DELETE FROM sessions WHERE token_hash IN (SELECT token_hash FROM sessions WHERE expires_at < now() LIMIT 200)`.catch(() => {});
}

/* Which address would this link sign in as? Read-only: the token is not consumed, so the sign-in page can show it first
   (a link someone else started in your browser would show their address, not yours). */
async function peek(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  if (!sameOriginJson(req)) return json(res, 403, { error: 'forbidden' });
  const token = String(readBody(req, 500)?.token || '');
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return json(res, 400, { error: 'link' });
  const q = await db();
  const [t] = await q`SELECT email FROM login_tokens WHERE token_hash = ${sha256(token)} AND used_at IS NULL AND expires_at > now()`;
  if (!t || !allowed(t.email)) return json(res, 400, { error: 'link' });
  return json(res, 200, { email: maskEmail(t.email) });
}

/* GET never consumes a token (mail scanners prefetch links): it only forwards to the sign-in page. POST {token} consumes it. */
async function verify(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method === 'GET') {
    const t = String(req.query?.token || '');
    res.setHeader('Location', /^[A-Za-z0-9_-]{20,100}$/.test(t) ? `/signin?token=${t}` : '/app?error=link');
    return res.status(302).end();
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  if (!sameOriginJson(req)) return json(res, 403, { error: 'forbidden' });
  const token = String(readBody(req, 500)?.token || '');
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(token)) return json(res, 400, { error: 'link' });
  const q = await db();
  // one atomic statement: a token can be spent once, and only before it expires
  const [t] = await q`UPDATE login_tokens SET used_at = now()
    WHERE token_hash = ${sha256(token)} AND used_at IS NULL AND expires_at > now() RETURNING email`;
  if (!t || !allowed(t.email)) return json(res, 400, { error: 'link' });
  const [owner] = await q`INSERT INTO owners (email) VALUES (${t.email})
    ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`;
  const session = newToken();
  const exp = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  await q`INSERT INTO sessions (token_hash, owner_id, expires_at) VALUES (${sha256(session)}, ${owner.id}, ${exp})`;
  await purge(q, false);   // expired sessions only; the used token stays until the next sign-in request sweeps it
  res.setHeader('Set-Cookie', sessionCookie(session));
  return json(res, 200, { ok: true, to: '/app' });
}

async function logout(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  if (!sameOriginJson(req)) return json(res, 403, { error: 'forbidden' });
  const t = cookieToken(req);
  if (t) { const q = await db(); await q`DELETE FROM sessions WHERE token_hash = ${sha256(t)}`; }
  res.setHeader('Set-Cookie', clearCookie());
  return json(res, 200, { ok: true });
}
