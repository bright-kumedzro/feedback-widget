// Backend tests against an in-memory Postgres (PGlite) swapped in through __setSql. node scripts/test.mjs
process.env.APP_URL = 'https://feedback.test';
process.env.SESSION_SECRET = 'test-secret-test-secret-1234';
delete process.env.ALLOWED_OWNERS;
process.env.SIGNUP = 'open';

const { memSql } = await import('./lib/pg.mjs');
const { __setSql, db } = await import('../lib/db.js');
const { __setMailer } = await import('../lib/mail.js');
const { sha256 } = await import('../lib/http.js');
const { toCsv, cell } = await import('../lib/csv.js');
const auth = (await import('../api/auth/[action].js')).default;
const owner = (await import('../api/owner.js')).default;
const config = (await import('../api/w/[key].js')).default;
const submit = (await import('../api/w/[key]/feedback.js')).default;

const sql = await memSql();
__setSql(sql);
const q = await db();
const mails = [];
let mailFails = false;
__setMailer(async (m) => { if (mailFails) throw new Error('boom'); mails.push(m); });

let bad = 0;
const ok = (cond, msg) => { console.log(cond ? 'ok  ' : 'FAIL', msg); if (!cond) { bad++; process.exitCode = 1; } };

function call(handler, { method = 'GET', url, headers = {}, body, query = {} }) {
  return new Promise((resolve) => {
    const h = {};
    const res = {
      code: 200,
      setHeader(k, v) { h[k.toLowerCase()] = v; }, getHeader(k) { return h[k.toLowerCase()]; },
      status(c) { this.code = c; return this; },
      end(b) { let j; try { j = b ? JSON.parse(b) : undefined; } catch {} resolve({ code: this.code, headers: h, text: b, json: j }); },
    };
    const u = new URL(url, 'https://feedback.test');
    const hdr = Object.fromEntries(Object.entries({ host: 'feedback.test', ...headers }).map(([k, v]) => [k.toLowerCase(), v]));
    handler({ method, url: u.pathname + u.search, headers: hdr, body, query: { ...Object.fromEntries(u.searchParams), ...query } }, res);
  });
}
const J = { 'content-type': 'application/json', origin: 'https://feedback.test' };
const cookieOf = (r) => /__Host-fb_session=([^;]+)/.exec(r.headers['set-cookie'] || '')?.[1];

async function signIn(email, ip = '10.0.0.1') {
  const before = mails.length;
  const r = await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { ...J, 'x-real-ip': ip }, body: { email } });
  if (r.code !== 200 || mails.length === before) return { r };
  const token = /token=([\w-]+)/.exec(mails.at(-1).text)[1];
  const v = await call(auth, { method: 'POST', url: '/api/auth/verify', query: { action: 'verify' }, headers: J, body: { token } });
  return { r, token, v, cookie: cookieOf(v) };
}
const api = (cookie, path, { method = 'GET', body, headers = {} } = {}) =>
  call(owner, { method, url: '/api/owner/' + path, headers: { cookie: '__Host-fb_session=' + cookie, ...(method !== 'GET' ? J : {}), ...headers }, body });

console.log('\n-- auth');
const A = await signIn('Alice@Example.com');
ok(A.r.code === 200 && A.r.json.ok, 'request returns ok');
ok(mails.at(-1).to === 'alice@example.com' && mails.at(-1).text.includes('https://feedback.test/signin?token='), 'link emailed to the lowercased address');
ok(A.v.code === 200 && A.v.json.to === '/app' && A.cookie, 'POST verify consumes the token, sets a session cookie, says where to go');
ok(mails.at(-1).from === 'Feedback <no-reply@brightkumedzro.com>' && !mails.at(-1).replyTo, 'sign-in email comes from the no-reply address');
const ck = A.v.headers['set-cookie'];
ok(/HttpOnly/.test(ck) && /Secure/.test(ck) && /SameSite=Lax/.test(ck), 'cookie is HttpOnly; Secure; SameSite=Lax');
const [tokRow] = await q`SELECT * FROM login_tokens`;
ok(tokRow.token_hash === sha256(A.token) && tokRow.token_hash !== A.token, 'only the SHA-256 of the login token is stored');
ok((await q`SELECT token_hash FROM sessions`)[0].token_hash === sha256(A.cookie), 'only the hash of the session token is stored');
const again = await call(auth, { method: 'POST', url: '/api/auth/verify', query: { action: 'verify' }, headers: J, body: { token: A.token } });
ok(again.code === 400 && !again.headers['set-cookie'], 'a second POST with the same token is refused');
await q`UPDATE login_tokens SET used_at = NULL, expires_at = now() - interval '1 minute'`;
const exp = await call(auth, { method: 'POST', url: '/api/auth/verify', query: { action: 'verify' }, headers: J, body: { token: A.token } });
ok(exp.code === 400, 'an expired token is refused');
ok((await call(auth, { method: 'POST', url: '/api/auth/verify', query: { action: 'verify' }, headers: { 'content-type': 'application/json', origin: 'https://evil.test' }, body: { token: A.token } })).code === 403, 'cross-origin verify POST refused');
// GET must never consume (mail scanners prefetch links)
mails.length = 0;
await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { ...J, 'x-real-ip': '10.0.5.5' }, body: { email: 'scan@example.com' } });
const gtok = /token=([\w-]+)/.exec(mails.at(-1).text)[1];
const g1 = await call(auth, { url: `/api/auth/verify?token=${gtok}`, query: { action: 'verify', token: gtok } });
ok(g1.code === 302 && g1.headers.location === `/signin?token=${gtok}` && !g1.headers['set-cookie'], 'GET verify only forwards to the sign-in page, no cookie');
ok((await q`SELECT used_at FROM login_tokens WHERE token_hash = ${sha256(gtok)}`)[0].used_at === null, 'GET (a scanner prefetching the link) leaves the token unused');
const g2 = await call(auth, { method: 'POST', url: '/api/auth/verify', query: { action: 'verify' }, headers: J, body: { token: gtok } });
ok(g2.code === 200 && cookieOf(g2), 'the token still works afterwards via POST');
ok((await api(A.cookie, 'me')).json.email === 'alice@example.com', 'session cookie authorises /api/owner/me');
ok((await call(owner, { url: '/api/owner/me' })).code === 401, 'no cookie: 401');
ok((await api('x'.repeat(43), 'me')).code === 401, 'unknown cookie: 401');
ok((await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { 'content-type': 'application/json', origin: 'https://evil.test' }, body: { email: 'a@b.co' } })).code === 403, 'cross-origin sign-in request refused (CSRF)');
ok((await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { 'content-type': 'text/plain', origin: 'https://feedback.test' }, body: '{"email":"a@b.co"}' })).code === 403, 'non-JSON content type refused');
ok((await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: J, body: { email: 'nope' } })).code === 400, 'invalid email: 400');
const lo = await call(auth, { method: 'POST', url: '/api/auth/logout', query: { action: 'logout' }, headers: { ...J, cookie: '__Host-fb_session=' + A.cookie } });
ok(lo.code === 200 && /Max-Age=0/.test(lo.headers['set-cookie']), 'logout clears the cookie');
ok((await api(A.cookie, 'me')).code === 401, '…and ends the session server-side');

console.log('\n-- auth: rate limits and ALLOWED_OWNERS');
let last;
for (let i = 0; i < 6; i++) last = await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { ...J, 'x-real-ip': '10.9.9.' + i }, body: { email: 'spam@example.com' } });
ok(last.code === 429, 'per-email limit: 6th request in an hour is 429');
let ipLast;
for (let i = 0; i < 22; i++) ipLast = await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { ...J, 'x-real-ip': '10.7.7.7' }, body: { email: `u${i}@example.com` } });
ok(ipLast.code === 429, 'per-IP limit kicks in');
const rateKeys = (await q`SELECT key FROM rate`).map((r) => r.key).join(' ');
ok(!rateKeys.includes('10.7.7.7') && !rateKeys.includes('spam@example.com'), 'rate keys never contain a raw IP or email');

process.env.ALLOWED_OWNERS = 'bright@example.com, Alice@example.com';
const nm = mails.length;
const blocked = await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { ...J, 'x-real-ip': '10.1.1.1' }, body: { email: 'stranger@example.com' } });
ok(blocked.code === 200 && blocked.json.ok && mails.length === nm, 'not on the list: same 200 answer, no email sent');
const allowedSignIn = await signIn('bright@example.com', '10.1.1.2');
ok(allowedSignIn.cookie, 'on the list: signs in');
delete process.env.ALLOWED_OWNERS;
process.env.SIGNUP = 'open';
const carol = await signIn('carol@example.com', '10.1.1.3');
ok((await api(carol.cookie, 'me')).code === 200, '(setup) carol signs in while the list is unset');
process.env.ALLOWED_OWNERS = 'bright@example.com';
ok((await api(carol.cookie, 'me')).code === 401, 'not on the list: existing sessions stop working');
const carolAgain = await signIn('carol@example.com', '10.1.1.4');
ok(!carolAgain.cookie && carolAgain.r.code === 200, '...and she gets no email, with the same 200 answer');
delete process.env.ALLOWED_OWNERS;
process.env.SIGNUP = 'open';

console.log('\n-- ownership isolation');
const a = await signIn('alice2@example.com', '10.2.0.1'), b = await signIn('bob@example.com', '10.2.0.2');
const siteA = (await api(a.cookie, 'sites', { method: 'POST', body: { name: 'Alice shop', domains: 'https://Shop.Example.com:8080/x, *.alice.dev' } })).json;
ok(siteA.public_key.length === 16 && /^[\w-]+$/.test(siteA.public_key), 'site gets a 16-char url-safe public key');
ok(JSON.stringify(siteA.domains) === JSON.stringify(['shop.example.com', '*.alice.dev']), 'domains normalised to lowercase hostnames');
ok((await api(a.cookie, 'sites', { method: 'POST', body: { name: 'x', domains: 'not a domain!' } })).code === 400, 'bad domain rejected');
const siteB = (await api(b.cookie, 'sites', { method: 'POST', body: { name: 'Bob blog', domains: [] } })).json;
// feedback on both sites, straight in the DB
await q`INSERT INTO feedback (site_id, rating, message) VALUES (${siteA.id}, 5, 'alice secret')`;
const [fb] = await q`INSERT INTO feedback (site_id, rating, message) VALUES (${siteB.id}, 1, 'bob secret') RETURNING id`;
ok((await api(a.cookie, 'sites')).json.sites.length === 1, 'each owner lists only their own sites');
ok((await api(a.cookie, 'sites/' + siteB.id)).code === 404, 'A cannot read B\'s site');
ok((await api(a.cookie, `sites/${siteB.id}/feedback`)).code === 404, 'A cannot list B\'s feedback');
ok((await api(a.cookie, `sites/${siteB.id}/export.csv`)).code === 404, 'A cannot export B\'s feedback');
ok((await api(a.cookie, 'sites/' + siteB.id, { method: 'PATCH', body: { name: 'pwned' } })).code === 404, 'A cannot edit B\'s site');
ok((await api(a.cookie, 'sites/' + siteB.id, { method: 'DELETE' })).code === 404, 'A cannot delete B\'s site');
ok((await api(a.cookie, 'feedback/' + fb.id, { method: 'PATCH', body: { status: 'done' } })).code === 404, 'A cannot mark B\'s feedback done');
ok((await api(a.cookie, 'feedback/' + fb.id, { method: 'DELETE' })).code === 404, 'A cannot delete B\'s feedback');
const [still] = await q`SELECT s.name, f.status FROM sites s JOIN feedback f ON f.site_id = s.id WHERE f.id = ${fb.id}`;
ok(still.name === 'Bob blog' && still.status === 'new', 'B\'s data is untouched');
ok((await api(b.cookie, `sites/${siteB.id}/feedback`)).json.items.length === 1, 'B can read their own');
ok((await api(a.cookie, 'sites/not-a-uuid')).code === 404, 'malformed id: 404');
ok((await api(a.cookie, 'sites/' + siteA.id, { method: 'PATCH', headers: { origin: 'https://evil.test' }, body: { name: 'x' } })).code === 403, 'cross-origin PATCH refused');
ok((await call(owner, { method: 'DELETE', url: '/api/owner/sites/' + siteA.id, headers: { cookie: '__Host-fb_session=' + a.cookie, 'content-type': 'application/json' } })).code === 403, 'mutation without Origin refused');
const patched = (await api(a.cookie, 'sites/' + siteA.id, { method: 'PATCH', body: { theme: { color: '#abc', radius: 8, position: 'top-left' }, alert_email: false, extra: 'ignored' } })).json;
ok(patched.theme.color === '#aabbcc' && patched.theme.radius === 8 && patched.alert_email === false && !('extra' in patched), 'owner can customise theme, alerts');
ok((await api(a.cookie, 'sites/' + siteA.id, { method: 'PATCH', body: { theme: { color: 'red' } } })).code === 400, 'invalid theme colour rejected');
ok((await api(a.cookie, 'sites/' + siteA.id, { method: 'PATCH', body: { theme: { font: 'Bad;font' } } })).code === 400, 'invalid font name rejected');
ok((await api(a.cookie, 'sites/' + siteA.id, { method: 'PATCH', body: { plan: 'pro' } })).json.plan === 'free', 'an owner cannot change their own plan');
await api(a.cookie, 'sites/' + siteA.id, { method: 'PATCH', body: { alert_email: true, theme: { color: '#33adff' } } });

console.log('\n-- widget config');
let c = await call(config, { url: `/api/w/${siteA.public_key}`, query: { key: siteA.public_key } });
ok(c.code === 200 && c.json.badge === true && c.json.name === 'Alice shop', 'free plan: badge on');
ok(c.headers['access-control-allow-origin'] === '*' && /max-age=60/.test(c.headers['cache-control']) && !/stale-while/.test(c.headers['cache-control']), 'CORS * and a 60-second cache (no stale-while-revalidate)');
ok(!JSON.stringify(c.json).includes('example.com') && !('owner_id' in c.json) && !('domains' in c.json), 'config reveals no owner data or domains');
await q`UPDATE sites SET plan = 'pro' WHERE id = ${siteA.id}`;
c = await call(config, { url: `/api/w/${siteA.public_key}`, query: { key: siteA.public_key } });
ok(c.json.badge === false, 'pro plan: badge off');
await q`UPDATE sites SET plan = 'free' WHERE id = ${siteA.id}`;
ok((await call(config, { url: '/api/w/nopenopenope', query: { key: 'nopenopenope' } })).code === 404, 'unknown key: 404');
ok((await call(config, { url: '/api/w/demo', query: { key: 'demo' } })).json.badge === true, 'demo key works');

console.log('\n-- submit');
const SUB = { 'content-type': 'text/plain;charset=UTF-8', origin: 'https://shop.example.com', 'x-real-ip': '8.8.8.8' };
const good = { rating: 4, message: 'Love it', email: 'Fan@Mail.com', page: 'https://shop.example.com/cart?token=SECRET#x', browser: 'Chrome 120', os: 'Windows', device: 'desktop', viewport: '1280x720', lang: 'en-GH', hp: '', t: 4000 };
const send = (body, headers = SUB, key = siteA.public_key) => call(submit, { method: 'POST', url: `/api/w/${key}/feedback`, query: { key }, headers, body: typeof body === 'string' ? body : JSON.stringify(body) });
await q`UPDATE sites SET alert_email = true WHERE id = ${siteA.id}`;
const m0 = mails.length;
let r = await send(good);
ok(r.code === 204 && r.headers['access-control-allow-origin'] === 'https://shop.example.com', 'valid submit: 204 with CORS for the site\'s origin');
const [row] = await q`SELECT * FROM feedback WHERE message = 'Love it'`;
ok(row.page_url === 'https://shop.example.com/cart' && row.email === 'fan@mail.com' && row.rating === 4, 'stored; page URL has no query or hash');
ok(mails.length === m0 + 1 && mails.at(-1).to === 'alice2@example.com' && mails.at(-1).subject.includes('Alice shop'), 'alert email sent to the owner');
ok(mails.at(-1).replyTo === 'fan@mail.com' && mails.at(-1).from === 'Feedback <feedback@brightkumedzro.com>', "alert: reply-to is the visitor's email, sent from the alerts address");
await send({ ...good, message: 'no email given', email: '' });
ok(!mails.at(-1).replyTo, 'alert without a visitor email: no reply-to');
const hm = await import('../lib/mail.js');
ok(hm.headerEmail('a@b.co') === 'a@b.co' && hm.headerEmail('a@b.co\r\nBcc: x@y.zz') === null && hm.headerEmail('x'.repeat(260) + '@b.co') === null && hm.headerEmail('a b@c.co') === null && hm.headerEmail('<a@b.co>') === null, 'headerEmail rejects CR/LF, spaces, brackets and overlong values');
let sent;
const realFetch = globalThis.fetch; process.env.RESEND_API_KEY = 'k';
__setMailer(null);
globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return { ok: true }; };
await hm.sendMail({ to: 'o@x.co', subject: 'S\r\nBcc: z@z.zz', text: 't', replyTo: 'a@b.co\r\nBcc: evil@x.zz' });
ok(!('reply_to' in sent) && !/[\r\n]/.test(sent.subject), 'Resend payload: injected reply-to dropped, subject single-line');
await hm.sendMail({ to: 'o@x.co', subject: 's', text: 't', replyTo: 'fan@mail.com' });
ok(sent.reply_to === 'fan@mail.com' && sent.from.includes('feedback@brightkumedzro.com'), 'Resend payload carries reply_to; alerts use FROM_EMAIL default');
process.env.FROM_NOREPLY = 'X <x@y.co>';
await hm.sendMail({ to: 'o@x.co', subject: 's', text: 't', from: hm.FROM_NOREPLY() });
ok(sent.from === 'X <x@y.co>' && !('reply_to' in sent), 'FROM_NOREPLY env overrides the sign-in sender');
delete process.env.FROM_NOREPLY; globalThis.fetch = realFetch; delete process.env.RESEND_API_KEY;
__setMailer(async (m) => { if (mailFails) throw new Error('boom'); mails.push(m); });
mails.length = 0;
ok((await send(good, { ...SUB, origin: 'https://evil.com' })).code === 403, 'origin not in the allow-list: 403');
ok((await send(good, { ...SUB, origin: undefined })).code === 403, 'no Origin or Referer with an allow-list: 403');
ok((await send(good, { ...SUB, origin: undefined, referer: 'https://shop.example.com/page?x=1' })).code === 204, 'Referer hostname accepted when Origin is missing');
ok((await send(good, { ...SUB, origin: 'https://a.b.alice.dev' })).code === 204, 'wildcard *.alice.dev matches subdomains');
ok((await send(good, { ...SUB, origin: 'https://alice.dev' })).code === 403, '…but not the bare domain');
ok((await send(good, { ...SUB, origin: 'https://shop.example.com.evil.com' })).code === 403, 'lookalike hostnames refused');
const cnt = async () => (await q`SELECT count(*)::int n FROM feedback WHERE site_id = ${siteA.id}`)[0].n;
const n0 = await cnt();
ok((await send({ ...good, message: 'bot', hp: 'http://spam' })).code === 204 && (await cnt()) === n0, 'honeypot filled: pretends success, stores nothing');
ok((await send({ ...good, t: 900 })).code === 400, 'form open under 1.5 s: rejected');
ok((await send({ ...good, t: undefined })).code === 400, 'missing time: rejected');
ok((await send({ ...good, message: 'x'.repeat(2001) })).code === 400, 'message over 2000 chars: rejected');
ok((await send({ ...good, message: 'x'.repeat(2000) })).code === 204, 'message of exactly 2000 chars: accepted');
ok((await send({ ...good, rating: 9 })).code === 400, 'rating out of range: rejected');
ok((await send({ ...good, rating: null, message: '  ' })).code === 400, 'empty feedback: rejected');
ok((await send({ ...good, rating: null, message: 'just words' })).code === 204, 'message without rating: accepted');
ok((await send({ ...good, email: 'not-an-email' })).code === 400, 'bad email: rejected');
ok((await send('not json')).code === 400, 'garbage body: rejected');
ok((await send('x'.repeat(20000))).code === 400, 'oversized body: rejected');
ok((await send({ ...good, message: 'nul\u0000byte', browser: 'B'.repeat(500) })).code === 204, 'NUL bytes stripped, long fields trimmed');
const [trim] = await q`SELECT message, browser FROM feedback WHERE message LIKE 'nul%'`;
ok(trim.message === 'nulbyte' && trim.browser.length === 60, '…as stored');
const pf = await call(submit, { method: 'OPTIONS', url: `/api/w/${siteA.public_key}/feedback`, query: { key: siteA.public_key }, headers: { origin: 'https://shop.example.com' } });
ok(pf.code === 204 && pf.headers['access-control-allow-origin'] === 'https://shop.example.com', 'preflight answered for an allowed origin');
mailFails = true;
ok((await send({ ...good, message: 'email is down' })).code === 204, 'alert email failure does not fail the submission');
mailFails = false;
await q`UPDATE sites SET alert_email = false WHERE id = ${siteA.id}`;
const m1 = mails.length;
await send({ ...good, message: 'no alert please' });
ok(mails.length === m1, 'alert_email off: no email');

console.log('\n-- submit: limits and cap');
const siteC = (await api(b.cookie, 'sites', { method: 'POST', body: { name: 'Open site', domains: '' } })).json;
const sendC = (body, ip) => call(submit, { method: 'POST', url: `/api/w/${siteC.public_key}/feedback`, query: { key: siteC.public_key }, headers: { 'content-type': 'text/plain', origin: 'https://anything.example', 'x-real-ip': ip }, body: JSON.stringify({ ...good, ...body }) });
ok((await sendC({}, '1.1.1.1')).code === 204, 'empty domains list: any origin accepted (setup mode)');
let codes = [];
for (let i = 0; i < 12; i++) codes.push((await sendC({ message: 'm' + i }, '2.2.2.2')).code);
ok(codes.filter((x) => x === 204).length === 10 && codes.at(-1) === 429, 'per-visitor limit: 10 an hour, then 429');
ok((await sendC({ message: 'other visitor' }, '3.3.3.3')).code === 204, 'a different visitor is unaffected');
const keysAfter = (await q`SELECT key FROM rate`).map((r) => r.key).join(' ');
ok(!keysAfter.includes('2.2.2.2') && !keysAfter.includes('8.8.8.8'), 'no raw IPs in the rate table');
// monthly cap (free = 50)
const siteD = (await api(a.cookie, 'sites', { method: 'POST', body: { name: 'Capped', domains: [] } })).json;
for (let i = 0; i < 50; i++) await q`INSERT INTO feedback (site_id, rating, message) VALUES (${siteD.id}, 3, ${'old ' + i})`;
const capRes = await call(submit, { method: 'POST', url: `/api/w/${siteD.public_key}/feedback`, query: { key: siteD.public_key }, headers: { 'content-type': 'text/plain', origin: 'https://x.example', 'x-real-ip': '4.4.4.4' }, body: JSON.stringify(good) });
ok(capRes.code === 429 && capRes.json.error === 'cap', 'free plan past 50 this month: 429 {error:"cap"}');
ok((await q`SELECT count(*)::int n FROM feedback WHERE site_id = ${siteD.id}`)[0].n === 50, '…and nothing is stored');
const usage = (await api(a.cookie, 'sites/' + siteD.id)).json.usage;
ok(usage.month === 50 && usage.cap === 50 && usage.missed === 1, 'dashboard usage shows 50/50 and 1 missed');
await q`UPDATE sites SET plan = 'pro' WHERE id = ${siteD.id}`;
ok((await call(submit, { method: 'POST', url: '/x', query: { key: siteD.public_key }, headers: { 'content-type': 'text/plain', origin: 'https://x.example', 'x-real-ip': '4.4.4.5' }, body: JSON.stringify(good) })).code === 204, 'pro plan: cap is higher');
// daily cap per site
await q`INSERT INTO rate (key, window_start, n) VALUES (${'fd:' + siteC.id}, ${new Date(Math.floor(Date.now() / 86400000) * 86400000).toISOString()}, 300) ON CONFLICT (key, window_start) DO UPDATE SET n = 300`;
ok((await sendC({ message: 'day cap' }, '5.5.5.5')).code === 429, 'per-site daily limit (300 on free)');

console.log('\n-- inbox, status, CSV');
const list = (await api(a.cookie, `sites/${siteA.id}/feedback?status=new&limit=3`)).json;
ok(list.items.length === 3 && list.next, 'newest first with a paging cursor');
const page2 = (await api(a.cookie, `sites/${siteA.id}/feedback?status=new&limit=3&before=${encodeURIComponent(list.next)}`)).json;
ok(page2.items.every((i) => !list.items.some((x) => x.id === i.id)), 'second page has no duplicates');
const id1 = list.items[0].id;
ok((await api(a.cookie, 'feedback/' + id1, { method: 'PATCH', body: { status: 'done' } })).json.status === 'done', 'mark done');
ok((await api(a.cookie, `sites/${siteA.id}/feedback?status=done`)).json.items.length === 1, 'filter by status');
ok((await api(a.cookie, `sites/${siteA.id}/feedback?rating=4`)).json.items.every((i) => i.rating === 4), 'filter by rating');
ok((await api(a.cookie, 'feedback/' + id1, { method: 'PATCH', body: { status: 'weird' } })).code === 400, 'bad status refused');
ok((await api(a.cookie, 'feedback/' + id1, { method: 'PATCH', body: { status: 'new' } })).json.status === 'new', 'undo');
ok((await api(a.cookie, 'feedback/' + id1, { method: 'DELETE' })).code === 200, 'delete');

ok(cell('=HYPERLINK("http://x","y")') === `"'=HYPERLINK(""http://x"",""y"")"`, 'CSV: formulas neutralised, quotes doubled');
ok(cell('+1') === `"'+1"` && cell('-2') === `"'-2"` && cell('@x') === `"'@x"` && cell('a,b\nc') === '"a,b\nc"', 'CSV: + - @ neutralised; commas and newlines stay inside quotes');
ok(toCsv([{ id: 1, message: 'hi "there"', created_at: new Date(0) }]).startsWith('﻿"id","created_at"'), 'CSV: BOM and header');
await q`INSERT INTO feedback (site_id, rating, message, email) VALUES (${siteA.id}, 2, '=cmd|calc!A1, "boom"', 'x@y.co')`;
const csv = await api(a.cookie, `sites/${siteA.id}/export.csv?rating=2`);
ok(csv.code === 200 && /text\/csv/.test(csv.headers['content-type']) && /attachment; filename="feedback-alice-shop\.csv"/.test(csv.headers['content-disposition']), 'export is a CSV attachment');
ok(csv.text.includes(`"'=cmd|calc!A1, ""boom"""`), 'export escapes hostile cells end to end');

console.log('\n' + (bad ? `${bad} FAILED` : 'all passed'));
