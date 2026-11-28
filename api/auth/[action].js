/* Owner sign-in by email link. request: POST {email}. verify: GET ?token=. logout: POST.
   Tokens are random 32 bytes; only their SHA-256 is stored. Responses never reveal whether an email is allowed or known. */
import { db } from '../../lib/db.js';
import { APP_URL, sha256, hit, saltedHash, ipHash, json, readBody, sameOriginJson } from '../../lib/http.js';
import { sendMail, esc, FROM_NOREPLY } from '../../lib/mail.js';
import { allowed, normEmail, validEmail, newToken, sessionCookie, clearCookie, cookieToken, SESSION_DAYS, TOKEN_MINUTES } from '../../lib/auth.js';

const fail = (res, e) => {
  console.error('auth error', e?.code || e?.message || 'unknown');   // no emails, tokens or IPs in logs
  return json(res, e?.code === 'NO_DB' || e?.code === 'NO_SECRET' ? 503 : 502, { error: 'unavailable' });
};

export default async function handler(req, res) {
  const action = req.query?.action || new URL(req.url, 'http://x').pathname.split('/').pop();
  try {
    if (action === 'request') return await request(req, res);
    if (action === 'verify') return await verify(req, res);
    if (action === 'logout') return await logout(req, res);
    return json(res, 404, { error: 'not found' });
  } catch (e) { return fail(res, e); }
}

async function request(req, res) {
  if (req.method !== 'POST') return json(res, 405, { error: 'method' });
  if (!sameOriginJson(req)) return json(res, 403, { error: 'forbidden' });
  const body = readBody(req, 1000);
  const email = normEmail(body?.email);
  if (!validEmail(email)) return json(res, 400, { error: 'email' });
  const q = await db();
  // limits count every attempt, allowed or not, so the answer never depends on who is on the list
  const [perEmail, perIp] = await Promise.all([hit(q, 'ae:' + saltedHash(email, 'email'), 3600), hit(q, 'ai:' + ipHash(req), 3600)]);
  if (perEmail > 5 || perIp > 20) return json(res, 429, { error: 'slow down' });

  if (allowed(email)) {
    const token = newToken();
    const exp = new Date(Date.now() + TOKEN_MINUTES * 60_000).toISOString();
    await q`INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (${sha256(token)}, ${email}, ${exp})`;
    const link = `${APP_URL()}/signin?token=${token}`;   // a page, not the API: opening it consumes nothing
    try {
      await sendMail({
        to: email,
        from: FROM_NOREPLY(),
        subject: 'Your sign-in link for Feedback',
        text: `Sign in to Feedback:\n\n${link}\n\nThe link works once and expires in ${TOKEN_MINUTES} minutes. If you did not ask for it, ignore this email.`,
        html: `<p>Sign in to Feedback:</p><p><a href="${esc(link)}">Sign in</a></p><p style="color:#666">The link works once and expires in ${TOKEN_MINUTES} minutes. If you did not ask for it, ignore this email.</p>`,
      });
    } catch (e) { console.error('mail error', e?.message); }
  }
  return json(res, 200, { ok: true });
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
  await q`DELETE FROM sessions WHERE expires_at < now()`.catch(() => {});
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
