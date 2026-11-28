// Hostile tests for the security-review fixes: abuse caps, outbound deadlines, sign-in hardening, SSRF ranges, redaction,
// escaping and headers. node scripts/test-security.mjs
import { createServer } from 'node:http';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

process.env.APP_URL = 'https://feedback.test';
process.env.SESSION_SECRET = 'test-secret-test-secret-1234';
delete process.env.ALLOWED_OWNERS;
delete process.env.SIGNUP;
delete process.env.VERCEL;
delete process.env.FEEDBACK_ALLOW_LOCAL;

const { memSql } = await import('./lib/pg.mjs');
const { __setSql, db } = await import('../lib/db.js');
const { __setMailer } = await import('../lib/mail.js');
const http = await import('../lib/http.js');
const ssrf = await import('../lib/ssrf.js');
const dl = await import('../lib/deliver.js');
const authLib = await import('../lib/auth.js');
const { pageUrl } = await import('../lib/site.js');
const auth = (await import('../api/auth/[action].js')).default;
const owner = (await import('../api/owner.js')).default;
const config = (await import('../api/w/[key].js')).default;
const submit = (await import('../api/w/[key]/feedback.js')).default;

const sql = await memSql();
__setSql(sql);
const q = await db();
const mails = [];
let mailDelay = 0;
__setMailer(async (m) => { if (mailDelay) await sleep(mailDelay); mails.push(m); });
let bad = 0, total = 0;
const ok = (cond, msg) => { total++; console.log(cond ? 'ok  ' : 'FAIL', msg); if (!cond) { bad++; process.exitCode = 1; } };
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function call(handler, { method = 'GET', url, headers = {}, body, query = {} }) {
  return new Promise((resolve) => {
    const h = {};
    const res = {
      code: 200, setHeader(k, v) { h[k.toLowerCase()] = v; }, getHeader(k) { return h[k.toLowerCase()]; },
      status(c) { this.code = c; return this; },
      end(b) { let j; try { j = b ? JSON.parse(b) : undefined; } catch { /* not json */ } resolve({ code: this.code, headers: h, text: b, json: j }); },
    };
    const u = new URL(url, 'https://feedback.test');
    handler({ method, url: u.pathname + u.search, headers: { host: 'feedback.test', ...headers }, body, query: { ...Object.fromEntries(u.searchParams), ...query } }, res);
  });
}
const J = { 'content-type': 'application/json', origin: 'https://feedback.test' };
let ipn = 0;
const freshIp = () => '10.60.' + (++ipn >> 8) + '.' + (ipn & 255);
const reqSignIn = (email, ip = freshIp()) => call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { ...J, 'x-real-ip': ip }, body: { email } });
async function signIn(email) {
  mails.length = 0;
  await reqSignIn(email);
  const token = /token=([\w-]+)/.exec(mails.at(-1).text)[1];
  const v = await call(auth, { method: 'POST', url: '/api/auth/verify', query: { action: 'verify' }, headers: J, body: { token } });
  return { token, cookie: /__Host-fb_session=([^;]+)/.exec(v.headers['set-cookie'])[1] };
}
const api = (cookie, path, { method = 'GET', body } = {}) =>
  call(owner, { method, url: '/api/owner/' + path, headers: { cookie: '__Host-fb_session=' + cookie, ...(method !== 'GET' ? J : {}) }, body });
const sendTo = (site, body = {}, ip = freshIp()) => call(submit, {
  method: 'POST', url: `/api/w/${site.public_key}/feedback`, query: { key: site.public_key },
  headers: { 'content-type': 'text/plain', origin: 'https://anything.example', 'x-real-ip': ip },
  body: JSON.stringify({ rating: 4, message: 'hello', t: 4000, ...body }),
});

// ---- fail closed sign-up (L2)
console.log('\n-- L2: the allow list fails closed');
mails.length = 0;
let r = await reqSignIn('nobody@example.com');
ok(r.code === 200 && r.json.ok && mails.length === 0, 'no ALLOWED_OWNERS and no SIGNUP: same 200 reply, nobody can sign in, no email');
ok(authLib.allowed('a@example.com') === false, 'allowed() is false when nothing is configured');
for (const v of ['1', 'true', 'OPEN', 'yes', '']) { process.env.SIGNUP = v; if (authLib.allowed('a@example.com')) ok(false, 'SIGNUP=' + v + ' must not open sign-up'); }
ok(true, 'only the exact value SIGNUP=open opens sign-up (1, true, OPEN, yes, empty do not)');
process.env.SIGNUP = 'open';
ok(authLib.allowed('a@example.com') === true, 'SIGNUP=open opens sign-up');
process.env.ALLOWED_OWNERS = 'me@example.com';
ok(authLib.allowed('a@example.com') === false && authLib.allowed('me@example.com') === true, 'a non-empty ALLOWED_OWNERS wins over SIGNUP=open');
process.env.ALLOWED_OWNERS = ' , ,';
ok(authLib.allowed('a@example.com') === true, 'a list of only blanks counts as unset (then SIGNUP decides)');
delete process.env.ALLOWED_OWNERS;

// ---- cookie (L1)
console.log('\n-- L1: __Host- session cookie and the sign-in peek');
mails.length = 0;
await reqSignIn('Alice@Gmail.com');
const tok = /token=([\w-]+)/.exec(mails.at(-1).text)[1];
const pk = await call(auth, { method: 'POST', url: '/api/auth/peek', query: { action: 'peek' }, headers: J, body: { token: tok } });
ok(pk.code === 200 && pk.json.email === 'a•••@gmail.com' && !JSON.stringify(pk.json).includes('lice'), 'peek shows a•••@gmail.com (local part masked except the first character)');
ok((await call(auth, { method: 'POST', url: '/api/auth/peek', query: { action: 'peek' }, headers: J, body: { token: tok } })).code === 200, 'peeking twice is fine: it never consumes the token');
ok((await q`SELECT used_at FROM login_tokens WHERE token_hash = ${http.sha256(tok)}`)[0].used_at === null, '...the token is still unused afterwards');
ok((await call(auth, { method: 'POST', url: '/api/auth/peek', query: { action: 'peek' }, headers: { 'content-type': 'application/json', origin: 'https://evil.test' }, body: { token: tok } })).code === 403, 'peek from another origin is refused');
ok((await call(auth, { url: '/api/auth/peek?token=' + tok, query: { action: 'peek', token: tok } })).code === 405, 'peek is POST only (the token stays out of URLs and logs)');
ok((await call(auth, { method: 'POST', url: '/api/auth/peek', query: { action: 'peek' }, headers: J, body: { token: 'x'.repeat(30) } })).code === 400, 'peek with an unknown token: 400, no address');
const v1 = await call(auth, { method: 'POST', url: '/api/auth/verify', query: { action: 'verify' }, headers: J, body: { token: tok } });
const setCk = v1.headers['set-cookie'];
ok(setCk.startsWith('__Host-fb_session=') && /; Secure/.test(setCk) && /; Path=\//.test(setCk) && !/Domain=/i.test(setCk) && /HttpOnly/.test(setCk), 'cookie is __Host-fb_session with Secure, Path=/, HttpOnly and no Domain');
ok((await call(auth, { method: 'POST', url: '/api/auth/peek', query: { action: 'peek' }, headers: J, body: { token: tok } })).code === 400, 'after sign-in the same link peeks as expired');
const sess = /__Host-fb_session=([^;]+)/.exec(setCk)[1];
ok((await call(owner, { url: '/api/owner/me', headers: { cookie: '__Host-fb_session=' + sess } })).code === 200, 'the new cookie name authorises the API');
ok((await call(owner, { url: '/api/owner/me', headers: { cookie: 'fb_session=' + sess } })).code === 401, 'the old cookie name is ignored');
ok((await call(owner, { url: '/api/owner/me', headers: { cookie: 'x__Host-fb_session=' + sess } })).code === 401, 'a look-alike cookie name is ignored');
ok(/^__Host-fb_session=; Path=\/; HttpOnly; Secure/.test(authLib.clearCookie()) && authLib.maskEmail('b@x.co') === 'b•••@x.co', 'clearing uses the same attributes; masking short local parts works');

// ---- timing parity (L3)
console.log('\n-- L3: allowed and not-allowed sign-in requests answer in the same time');
process.env.ALLOWED_OWNERS = 'bright@example.com';
process.env.VERCEL = '1';
mailDelay = 400;
mails.length = 0;
let t0 = Date.now();
const rAllowed = await reqSignIn('bright@example.com');
const dAllowed = Date.now() - t0;
t0 = Date.now();
const rDenied = await reqSignIn('stranger@example.com');
const dDenied = Date.now() - t0;
ok(rAllowed.code === 200 && rDenied.code === 200 && JSON.stringify(rAllowed.json) === JSON.stringify(rDenied.json), 'identical replies');
ok(dAllowed < 250 && Math.abs(dAllowed - dDenied) < 150, `the mail is not on the request path (allowed ${dAllowed} ms vs not allowed ${dDenied} ms, mailer takes 400 ms)`);
await sleep(700);
ok(mails.length === 1 && mails[0].to === 'bright@example.com', 'the allowed address still gets its mail, after the response');
mailDelay = 0;
delete process.env.VERCEL;
delete process.env.ALLOWED_OWNERS;

// ---- L4: global sign-in cap and /64 bucketing
console.log('\n-- L4: global sign-in mail cap; IPv6 /64 bucketing');
ok(http.ipBucket('2001:db8:1:2:aaaa:bbbb:cccc:dddd') === http.ipBucket('2001:db8:1:2::1') && http.ipBucket('2001:DB8:1:2:ffff::') === http.ipBucket('2001:db8:1:2:0:0:0:9'), 'addresses inside one /64 share a bucket (any case, any compression)');
ok(http.ipBucket('2001:db8:1:3::1') !== http.ipBucket('2001:db8:1:2::1') && http.ipBucket('2001:db9:1:2::1') !== http.ipBucket('2001:db8:1:2::1'), 'different /64s get different buckets');
ok(http.ipBucket('1.2.3.4') === '1.2.3.4' && http.ipBucket('1.2.3.5') !== http.ipBucket('1.2.3.4'), 'IPv4 stays per address');
ok(http.ipBucket('::ffff:1.2.3.4') === '1.2.3.4' && http.ipBucket('::ffff:102:304') !== '', 'IPv4-mapped IPv6 is treated as that IPv4 address');
ok(http.ipBucket('2001:db8::1%eth0') === http.ipBucket('2001:db8::2') && http.ipBucket('') === 'unknown', 'zone ids are ignored; empty is "unknown"');
const bucketOf = (ip) => http.ipHash({ headers: { 'x-real-ip': ip } });
ok(bucketOf('2001:db8:aa:bb::1') === bucketOf('2001:db8:aa:bb:1234:5678:9abc:def0') && bucketOf('2001:db8:aa:bc::1') !== bucketOf('2001:db8:aa:bb::1'), 'ipHash (the rate-limit key) uses the /64');
process.env.SIGNUP = 'open';
let last;
for (let i = 0; i < 22; i++) last = await reqSignIn(`rot${i}@example.com`, `2001:db8:77:1:${(i + 1).toString(16)}::${i + 1}`);
ok(last.code === 429, 'sign-in: 22 requests from 22 different addresses inside one /64 hit the per-IP limit');
const ok2 = await reqSignIn('other-net@example.com', '2001:db8:77:2::1');
ok(ok2.code === 200, '...while a different /64 is unaffected');
// global cap: 200 mails an hour, extra ones are silently not sent
for (let i = 0; i < 205; i++) await http.hit(q, 'sg:mail', 3600);
mails.length = 0;
const capped = await reqSignIn('after-cap@example.com');
ok(capped.code === 200 && capped.json.ok && mails.length === 0, 'past 200 sign-in mails an hour: same 200 reply, no mail sent (Resend quota is protected)');
await q`DELETE FROM rate WHERE key = 'sg:mail'`;
const after = await reqSignIn('after-reset@example.com');
ok(after.code === 200 && mails.length === 1, 'the cap is per hour: mail flows again in a fresh window');

// ---- L8 purge
console.log('\n-- L8: login tokens and sessions are purged');
const [oa] = await q`INSERT INTO owners (email) VALUES ('purge@example.com') RETURNING id`;
await q`INSERT INTO login_tokens (token_hash, email, expires_at, used_at) VALUES ('used1', 'a@b.co', now() + interval '10 minutes', now())`;
await q`INSERT INTO login_tokens (token_hash, email, expires_at) VALUES ('old1', 'a@b.co', now() - interval '25 hours')`;
await q`INSERT INTO login_tokens (token_hash, email, expires_at) VALUES ('fresh1', 'a@b.co', now() + interval '10 minutes')`;
await q`INSERT INTO login_tokens (token_hash, email, expires_at) VALUES ('justexpired1', 'a@b.co', now() - interval '1 hour')`;
await q`INSERT INTO sessions (token_hash, owner_id, expires_at) VALUES ('sexp1', ${oa.id}, now() - interval '1 day')`;
await q`INSERT INTO sessions (token_hash, owner_id, expires_at) VALUES ('slive1', ${oa.id}, now() + interval '1 day')`;
await reqSignIn('purger@example.com');
const left = (await q`SELECT token_hash FROM login_tokens`).map((x) => x.token_hash);
ok(!left.includes('used1') && !left.includes('old1') && left.includes('fresh1'), 'a sign-in request deletes used and day-old tokens and keeps live ones');
const sleft = (await q`SELECT token_hash FROM sessions`).map((x) => x.token_hash);
ok(!sleft.includes('sexp1') && sleft.includes('slive1'), '...and deletes expired sessions but keeps live ones');
for (let i = 0; i < 230; i++) await q`INSERT INTO login_tokens (token_hash, email, expires_at) VALUES (${'bulk' + i}, 'a@b.co', now() - interval '3 days')`;
await reqSignIn('purger2@example.com');
const bulkLeft = (await q`SELECT count(*)::int n FROM login_tokens WHERE token_hash LIKE 'bulk%'`)[0].n;
ok(bulkLeft === 30, 'each purge is bounded (200 rows at a time), so one request never does unbounded work: ' + bulkLeft + ' left');

// ---- sites for the abuse tests
const A = await signIn('alice@example.com');
const mk = async (name, domains = []) => (await api(A.cookie, 'sites', { method: 'POST', body: { name, domains } })).json;

// ---- M1: caps
console.log('\n-- M1: alert caps, /64 buckets on submit, dropped counter');
const S1 = await mk('Flooded', []);
let codes = [];
for (let i = 0; i < 11; i++) codes.push((await sendTo(S1, { message: 'v6 ' + i }, `2001:db8:5:5:${i + 1}::${i + 1}`)).code);
ok(codes.slice(0, 10).every((c) => c === 204) && codes[10] === 429, 'submit: 11 posts from 11 addresses in one IPv6 /64 are one visitor: the 11th is 429');
ok((await sendTo(S1, { message: 'other net' }, '2001:db8:5:6::1')).code === 204, '...a different /64 is a different visitor');
const S2 = await mk('Alerted', []);
mails.length = 0;
for (let i = 0; i < 14; i++) await sendTo(S2, { message: 'msg ' + i });
const alerts = mails.filter((m) => m.subject && m.to === 'alice@example.com' && !/sign/i.test(m.subject));
ok(alerts.length === 10, 'alert emails stop at 10 per site per hour (' + alerts.length + ' sent for 14 submissions)');
ok((await q`SELECT count(*)::int n FROM feedback WHERE site_id = ${S2.id}`)[0].n === 14, '...but all 14 messages were stored');
// global cap
await q`DELETE FROM rate WHERE key LIKE 'am:%' OR key = 'ag:all'`;
for (let i = 0; i < 299; i++) await http.hit(q, 'ag:all', 3600);
const S3 = await mk('Global', []);
mails.length = 0;
for (let i = 0; i < 3; i++) await sendTo(S3, { message: 'g' + i });
ok(mails.filter((m) => m.to === 'alice@example.com').length === 1, 'global cap: past 300 alert emails an hour, no more are sent (1 of 3 went out)');
await q`DELETE FROM rate WHERE key = 'ag:all'`;
// integrations cap
const sent = [];
ssrf.__setResolver(async () => [{ address: '93.184.216.34', family: 4 }]);
ssrf.__setTransport(async (x) => { sent.push(x.url); return { status: 200, text: '' }; });
const S4 = await mk('Hooked', []);
await q`UPDATE sites SET alert_email = false WHERE id = ${S4.id}`;
ok((await api(A.cookie, `sites/${S4.id}/integrations`, { method: 'POST', body: { kind: 'webhook', url: 'https://hooks.example.com/x' } })).code === 201, '(setup) a webhook integration');
for (let i = 0; i < 32; i++) { await q`DELETE FROM rate WHERE key LIKE 'fd:%' OR key LIKE 'fv:%'`; await sendTo(S4, { message: 'h' + i }); }
ok(sent.length === 30, 'integrations: 30 deliveries an hour per site, the rest only stored (' + sent.length + ')');
ssrf.__setTransport(null);
// dropped counter
const S5 = await mk('Capped', []);
await q`INSERT INTO feedback (site_id, message) SELECT ${S5.id}, 'x' || g FROM generate_series(1, 50) g`;
const c1 = await sendTo(S5, { message: 'over 1' }), c2 = await sendTo(S5, { message: 'over 2' }), c3 = await sendTo(S5, { message: 'over 3' });
ok([c1, c2, c3].every((x) => x.code === 429 && x.json.error === 'cap'), 'monthly cap: further messages are refused (429 cap)');
const st = (await api(A.cookie, 'sites/' + S5.id)).json;
ok(st.usage.cap === 50 && st.usage.month === 50 && st.usage.missed === 3, 'the dashboard API reports how many were dropped this month: ' + st.usage.missed);
ok((await api(A.cookie, 'sites/' + S1.id)).json.usage.missed === 0, '...and 0 for a site that never hit its cap');
const appSrc = readFileSync(new URL('../public/app/app.js', import.meta.url), 'utf8');
ok(/dropped this month because the monthly limit was reached/.test(appSrc) && /u\.missed > 0/.test(appSrc) && !/innerHTML\s*=\s*[^;]*missed/.test(appSrc), 'the dashboard shows the dropped-messages note (textContent only)');
const subSrc = readFileSync(new URL('../api/w/[key]/feedback.js', import.meta.url), 'utf8');
ok(/BotID or Cloudflare Turnstile/.test(subSrc), 'submit carries the BotID/Turnstile-before-public-sign-up note');

// ---- M2: deadlines
console.log('\n-- M2: hard deadline, response size cap, test-route limit');
process.env.FEEDBACK_ALLOW_LOCAL = '1';
const trickle = createServer((req, res) => {
  req.resume();
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  const iv = setInterval(() => res.write('.'), 100);   // never idle for long, never finishes
  res.on('close', () => clearInterval(iv));
});
await new Promise((rs) => trickle.listen(0, '127.0.0.1', rs));
t0 = Date.now();
let err = null;
try { await ssrf.safePost(`http://localhost:${trickle.address().port}/x`, '{}', {}, { timeoutMs: 1000 }); } catch (e) { err = e; }
const took = Date.now() - t0;
ok(err?.message === 'timeout' && took < 1800, 'a server that trickles a byte every 100 ms is cut off at the overall deadline (' + took + ' ms, idle timeout alone would never fire)');
let sockClosed = false;
const big = createServer((req, res) => {
  req.resume();
  res.on('close', () => { sockClosed = true; });
  res.writeHead(200);
  const chunk = 'y'.repeat(1500);
  const iv = setInterval(() => res.write(chunk), 10);
  res.on('close', () => clearInterval(iv));
});
await new Promise((rs) => big.listen(0, '127.0.0.1', rs));
t0 = Date.now();
const bigRes = await ssrf.safePost(`http://localhost:${big.address().port}/x`, '{}', {}, { timeoutMs: 3000 });
await sleep(100);
ok(bigRes.status === 200 && bigRes.text.length <= 2000 && Date.now() - t0 < 1500 && sockClosed, 'a response over 2000 bytes is cut off and destroyed, not read to the end (' + (Date.now() - t0) + ' ms)');
await new Promise((rs) => trickle.close(rs)); await new Promise((rs) => big.close(rs));
delete process.env.FEEDBACK_ALLOW_LOCAL;

ssrf.__setTransport(async () => ({ status: 200, text: '' }));
const S6 = await mk('Tests', []);
const integ = (await api(A.cookie, `sites/${S6.id}/integrations`, { method: 'POST', body: { kind: 'webhook', url: 'https://hooks.example.com/t' } })).json;
const tcodes = [];
for (let i = 0; i < 7; i++) tcodes.push((await api(A.cookie, `integrations/${integ.id}/test`, { method: 'POST', body: {} })).code);
ok(tcodes.slice(0, 5).every((c) => c === 200) && tcodes[5] === 429 && tcodes[6] === 429, 'Send test: 5 a minute per owner, then 429 (' + tcodes.join(',') + ')');
const Bk = await signIn('bob@example.com');
ok((await api(Bk.cookie, `integrations/${integ.id}/test`, { method: 'POST', body: {} })).code === 404, '...and another owner still cannot reach it at all');
ssrf.__setTransport(null);
const bgSrc = readFileSync(new URL('../lib/bg.js', import.meta.url), 'utf8');
ok(/waitUntil/.test(bgSrc) && /process\.env\.VERCEL/.test(bgSrc), 'post-response work goes through waitUntil on Vercel and is awaited elsewhere');

// ---- L5 signature and the sample verifier
console.log('\n-- L5: timestamped webhook signatures');
const hdr = dl.sign('whsec_x', '{"a":1}');
ok(/^t=\d{10},v1=[0-9a-f]{64}$/.test(hdr), 'header format is t=<unix>,v1=<hex>: ' + hdr.slice(0, 20) + '...');
const built = dl.buildRequest({ kind: 'webhook', url: 'https://x.example/h', secret: 'whsec_x' }, { id: 's', name: 'N' }, dl.SAMPLE({}));
ok(/^t=\d+,v1=[0-9a-f]{64}$/.test(built.headers['X-Feedback-Signature']) && !built.headers['X-Feedback-Signature'].startsWith('sha256='), 'deliveries carry the new header');
const sample = JSON.parse(/const VERIFY_SAMPLE = ("(?:[^"\\]|\\.)*");/.exec(appSrc)[1]);
const verifyFn = new Function('createHmac', 'timingSafeEqual', 'Buffer', 'Date', 'Math', 'Number', 'Object', sample.replace(/^import .*$/m, '').replace(/^\/\/ use the raw[\s\S]*$/m, '') + '\nreturn verify;');
const verify = verifyFn(createHmac, timingSafeEqual, Buffer, Date, Math, Number, Object);
const now = Math.floor(Date.now() / 1000), body = '{"event":"feedback.created"}';
ok(verify(body, dl.sign('k', body, now), 'k') === true, 'the sample verifier in the dashboard accepts a fresh, correct signature');
ok(verify(body, dl.sign('k', body, now - 600), 'k') === false, '...rejects a correctly signed delivery that is 10 minutes old (replay)');
ok(verify(body, dl.sign('k', body, now - 240), 'k') === true, '...and accepts one within the 5 minute tolerance');
ok(verify(body + ' ', dl.sign('k', body, now), 'k') === false && verify(body, dl.sign('other', body, now), 'k') === false, '...rejects a tampered body and a wrong secret');
ok(verify(body, 't=' + (now + 3600) + ',v1=' + 'a'.repeat(64), 'k') === false && verify(body, 'garbage', 'k') === false, '...rejects a future timestamp and a malformed header');
ok(/5 minutes/.test(appSrc) && /t=<unix time>,v1=/.test(appSrc) && !/sha256 HMAC of the body/.test(appSrc), 'the dashboard help text describes the new header and the 5 minute tolerance');

// ---- Discord
console.log('\n-- Discord markdown escaping');
const nasty = '[free gift](https://evil.example) **bold** __u__ ~~s~~ `code` ||spoiler|| > quote # head - list @everyone <@1> \\ end';
const emb = JSON.parse(dl.discordBody({ id: 'i', name: 'Shop *x*' }, { id: 'f', rating: 3, message: nasty, page_url: 'https://a.example/[x](y)', email: 'a_b@x.co', device: 'a*b' })).embeds[0];
const unescaped = (s) => /[\\*_~`|>[\]()#-]/.test(s.replace(/\\./g, ''));   // anything left after removing each backslash+char pair is unescaped
ok(!/(^|[^\\])\[/.test(emb.description) && !/(^|[^\\])\]\(/.test(emb.description) && emb.description.includes('\\[free gift\\]\\(https://evil.example\\)'), 'masked links [text](url) are escaped and cannot render');
ok(/^[^*_~`|>#<\[\]()-]*$/.test(emb.description.replace(/\\./g, '')) && emb.description.includes('\\@') === false && emb.description.includes('@everyone'), 'every markdown character in the message is backslash-escaped (and the @ text is left as plain text, with pings off)');
ok(!unescaped(emb.title) && !unescaped(emb.fields.map((f) => f.value).join('')), 'title and field values are escaped too');
ok(JSON.stringify(JSON.parse(dl.discordBody({ id: 'i', name: 'N' }, { id: 'f', message: 'hi' })).allowed_mentions) === '{"parse":[]}', 'allowed_mentions stays empty');
ok(dl.discordEsc('a\\b') === 'a\\\\b' && dl.discordEsc(null) === '', 'a literal backslash is escaped; null is empty');

// ---- SSRF: IPv6 ranges and ALLOW_LOCAL
console.log('\n-- SSRF: IPv6 ranges and FEEDBACK_ALLOW_LOCAL');
const v6bad = ['fec0::1', 'feff:ffff::1', '::7f00:1', '::a00:1', '::c0a8:101', '::ffff:0:0:0', '2001::1', '2001:0:4136:e378:8000:63bf:3fff:fdd2', '64:ff9b::7f00:1', '64:ff9b::808:808', '2002:7f00:1::1', '2002:c0a8:101::1', '2002::', 'fc00::1', 'fd12::1', 'fe80::1', 'febf::1', 'ff02::1', '::1', '::', '100::1', '2001:db8::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:a9fe:a9fe', '0:0:0:0:0:ffff:a00:1'];
const missed = v6bad.filter((x) => !ssrf.privateIp(x));
ok(missed.length === 0, 'blocked: ' + (missed.length ? 'MISSED ' + missed.join(' ') : v6bad.length + ' hostile IPv6 forms (site-local, IPv4-compatible, SIIT, Teredo, NAT64, 6to4, ULA, link-local...)'));
const v6good = ['2606:4700:4700::1111', '2a00:1450:4009:81f::200e', '2001:4860:4860::8888', '::ffff:8.8.8.8', '::ffff:808:808', '2620:fe::fe'];
const wrong = v6good.filter((x) => ssrf.privateIp(x));
ok(wrong.length === 0, 'public IPv6 addresses (and mapped public IPv4) still pass' + (wrong.length ? ': WRONGLY BLOCKED ' + wrong.join(' ') : ''));
ssrf.__setResolver(async () => [{ address: '2002:7f00:1::1', family: 6 }]);
ok(!(await ssrf.validateUrl('https://sixtofour.example.com/x')).ok, 'a hostname resolving to a 6to4 address of 127.0.0.1 is refused');
ssrf.__setResolver(async () => [{ address: '93.184.216.34', family: 4 }]);
process.env.FEEDBACK_ALLOW_LOCAL = '1';
ok(ssrf.checkUrl('http://localhost:9/x').ok === true, 'ALLOW_LOCAL=1 on a dev machine allows localhost (tests rely on this)');
process.env.VERCEL = '1';
ok(ssrf.checkUrl('http://localhost:9/x').ok === false && ssrf.checkUrl('http://127.0.0.1:9/x').ok === false, 'ALLOW_LOCAL=1 is ignored when VERCEL is set');
ok(!(await ssrf.validateUrl('http://localhost:9/x')).ok, '...for validateUrl too');
delete process.env.VERCEL;
process.env.NODE_ENV = 'production';
ok(ssrf.checkUrl('http://localhost:9/x').ok === false, 'ALLOW_LOCAL=1 is ignored when NODE_ENV=production');
let refused = false; try { await ssrf.safePost('http://localhost:9/x', '{}'); } catch (e) { refused = e.message === 'blocked url'; }
ok(refused, '...and safePost refuses to send');
delete process.env.NODE_ENV;
delete process.env.FEEDBACK_ALLOW_LOCAL;

// ---- page_url
console.log('\n-- page_url redaction');
const U = (p) => pageUrl('https://shop.example.com' + p);
ok(U('/reset/aB3dE5gH7jK9mN1pQ3sT5vX7z?x=1#y') === 'https://shop.example.com/reset/:redacted', 'a long mixed token segment is replaced; query and hash dropped');
ok(U('/u/123e4567-e89b-12d3-a456-426614174000/edit') === 'https://shop.example.com/u/:redacted/edit', 'UUID segments are replaced');
ok(U('/files/0123456789abcdef0123/x') === 'https://shop.example.com/files/:redacted/x' && U('/f/deadbeefdeadbeef') === 'https://shop.example.com/f/:redacted' && U('/f/1234567890123456') === 'https://shop.example.com/f/:redacted', 'hex ids of 16+ characters are replaced');
ok(U('/api_key_sk_live_1234567890abcdefghij') === 'https://shop.example.com/:redacted', 'underscores and dashes count toward the 20-character token class');
ok(U('/pricing/plans') === 'https://shop.example.com/pricing/plans' && U('/blog/a-very-long-readable-title-without-digits') === 'https://shop.example.com/blog/a-very-long-readable-title-without-digits' && U('/v2/checkout') === 'https://shop.example.com/v2/checkout', 'ordinary paths survive, including long slugs with no digits');
ok(U('/short1/abcdef0123456789') === 'https://shop.example.com/short1/:redacted' && U('/abc123') === 'https://shop.example.com/abc123', 'short mixed segments are kept; 16 hex are not');
ok(pageUrl('javascript:alert(1)') === '' && pageUrl('not a url') === '', 'non-http(s) and garbage give an empty page');
const S7 = await mk('Redact', []);
await sendTo(S7, { page: 'https://shop.example.com/magic/Zk3Jd9Qp2Lx8Vb4Nc7Rt1Ys5W?token=abc' });
ok((await q`SELECT page_url FROM feedback WHERE site_id = ${S7.id}`)[0].page_url === 'https://shop.example.com/magic/:redacted', 'the stored page_url has the secret-looking segment redacted');

// ---- config endpoint
console.log('\n-- config endpoint: throttled writes and per-visitor limit');
const S8 = await mk('Cfg', []);
const cfg = (ip, qs = '') => call(config, { url: `/api/w/${S8.public_key}${qs}`, query: { key: S8.public_key }, headers: { 'x-real-ip': ip } });
await cfg('7.7.7.1');
const t1 = (await q`SELECT last_config_at FROM sites WHERE id = ${S8.id}`)[0].last_config_at;
ok(t1 !== null, 'the first config request records that the snippet is live');
await q`UPDATE sites SET last_config_at = now() - interval '5 minutes' WHERE id = ${S8.id}`;
const t2 = (await q`SELECT last_config_at FROM sites WHERE id = ${S8.id}`)[0].last_config_at;
for (let i = 0; i < 5; i++) await cfg('7.7.7.1', '?cb=' + i);
ok(String((await q`SELECT last_config_at FROM sites WHERE id = ${S8.id}`)[0].last_config_at) === String(t2), 'cache-busting query strings do not write: the timestamp is only touched when it is over an hour old');
await q`UPDATE sites SET last_config_at = now() - interval '2 hours' WHERE id = ${S8.id}`;
await cfg('7.7.7.1', '?x=1');
ok(Date.now() - new Date((await q`SELECT last_config_at FROM sites WHERE id = ${S8.id}`)[0].last_config_at) < 60_000, '...and it is refreshed once it is stale');
let lastCfg;
for (let i = 0; i < 125; i++) lastCfg = await cfg('2001:db8:9:9:' + (i + 1).toString(16) + '::1', '?cb=' + i);
ok(lastCfg.code === 429 && lastCfg.headers['cache-control'] === 'no-store', 'config: past 120 requests a minute from one visitor (IPv6 /64) it is 429, never cached');
ok((await cfg('7.7.7.9')).code === 200, '...other visitors are unaffected');

// ---- headers
console.log('\n-- vercel.json headers');
const vj = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
const headersFor = (path) => {
  const out = {};
  for (const rule of vj.headers) if (new RegExp('^' + rule.source + '$').test(path)) for (const h of rule.headers) (out[h.key] ||= []).push(h.value);
  return out;
};
const crp = (p) => headersFor(p)['Cross-Origin-Resource-Policy'];
ok(JSON.stringify(crp('/api/w/abc')) === '["cross-origin"]' && JSON.stringify(crp('/api/w/abc/feedback')) === '["cross-origin"]' && JSON.stringify(crp('/w.js')) === '["cross-origin"]', 'CORP cross-origin only for /api/w/* (and w.js)');
ok(['/api/owner/sites', '/api/owner', '/api/auth/request', '/api/auth/verify', '/api/other'].every((p) => JSON.stringify(crp(p)) === '["same-origin"]'), 'CORP same-origin for every other /api route');
ok(!crp('/') && !crp('/app'), '...and no CORP header is invented for pages');
const everywhere = ['/', '/app', '/signin', '/w.js', '/api/w/abc', '/api/owner/sites', '/app/preview'];
ok(everywhere.every((p) => JSON.stringify(headersFor(p)['Strict-Transport-Security']) === '["max-age=63072000"]'), 'HSTS (max-age=63072000) on every route');
const pp = headersFor('/')['Permissions-Policy']?.[0] || '';
ok(everywhere.every((p) => headersFor(p)['Permissions-Policy']?.length === 1) && ['camera', 'microphone', 'geolocation', 'payment', 'usb'].every((f) => pp.includes(f + '=()')), 'Permissions-Policy on every route, with camera, microphone, geolocation, payment, usb all ()');
ok(!/[a-z-]+=\((?!\))/.test(pp), '...and every feature in it is switched off');

// ---- 429 states and the 404 page
console.log('\n-- dashboard 429 state, 404 page');
ok(/status: r\.status/.test(appSrc) && /x\.status === 429 \? 'too-many'/.test(appSrc) && /illus\('too-many'/.test(appSrc) && (appSrc.match(/stateArt\(x\)/g) || []).length === 3, 'api() exposes the HTTP status; every error state picks the too-many art for a 429 (offline and generic keep theirs)');
const nfHtml = readFileSync(new URL('../public/404.html', import.meta.url), 'utf8');
ok(!/<script(?![^>]*\ssrc="\/theme\.js"><\/script>)/i.test(nfHtml) && !/\son\w+=/i.test(nfHtml) && /not-found\.svg/.test(nfHtml) && /alt=""/.test(nfHtml) && /This page wandered off/.test(nfHtml) && /href="\/app"/.test(nfHtml) && /storyset\.com/.test(nfHtml) && /brightkumedzro\.com/.test(nfHtml), '404.html has no inline script or handlers (CSP) and carries the art, heading, buttons and both attribution links');

// ---- no native browser pop-ups anywhere in public/
console.log('\n-- no alert(), confirm() or prompt() in public/');
{
  const { readdirSync, statSync } = await import('node:fs');
  const walk = (d) => readdirSync(d).flatMap((n) => { const p = d + '/' + n; return statSync(p).isDirectory() ? walk(p) : [p]; });
  const root = decodeURIComponent(new URL('../public', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1');
  const hits = walk(root).filter((f) => /\.(js|mjs|html|svg)$/.test(f)).filter((f) => /(^|[^\w.$])(alert|confirm|prompt)\s*\(|window\.(alert|confirm|prompt)\b/.test(readFileSync(f, 'utf8')));
  ok(hits.length === 0, 'no alert(, confirm( or prompt( in any file under public/' + (hits.length ? ' (found in ' + hits.join(', ') + ')' : ''));
  ok(/confirmDialog\(\{ title: 'Delete this integration\?'/.test(appSrc) && /confirmDialog\(\{ title: 'Make a new signing secret\?'/.test(appSrc), 'the two integration confirmations use the shared styled dialog');
}

console.log('\n' + (bad ? `${bad} FAILED of ${total}` : `all passed (${total})`));
