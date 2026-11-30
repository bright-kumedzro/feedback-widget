// Site management, integrations (webhook / Slack / Discord), SSRF rules and the email templates. node scripts/test-manage.mjs
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';

process.env.APP_URL = 'https://feedback.test';
process.env.SESSION_SECRET = 'test-secret-test-secret-1234';
delete process.env.ALLOWED_OWNERS;
process.env.SIGNUP = 'open';
delete process.env.FEEDBACK_ALLOW_LOCAL;

const { memSql } = await import('./lib/pg.mjs');
const { __setSql, db } = await import('../lib/db.js');
const { __setMailer } = await import('../lib/mail.js');
const ssrf = await import('../lib/ssrf.js');
const dl = await import('../lib/deliver.js');
const { signInEmail, alertEmail } = await import('../lib/emails.js');
const auth = (await import('../api/auth/[action].js')).default;
const owner = (await import('../api/owner.js')).default;
const config = (await import('../api/w/[key].js')).default;
const submit = (await import('../api/w/[key]/feedback.js')).default;

const sql = await memSql();
__setSql(sql);
const q = await db();
const mails = [];
__setMailer(async (m) => { mails.push(m); });
let bad = 0;
const ok = (cond, msg) => { console.log(cond ? 'ok  ' : 'FAIL', msg); if (!cond) { bad++; process.exitCode = 1; } };

function call(handler, { method = 'GET', url, headers = {}, body, query = {} }) {
  return new Promise((resolve) => {
    const h = {};
    const res = {
      code: 200, setHeader(k, v) { h[k.toLowerCase()] = v; }, getHeader(k) { return h[k.toLowerCase()]; },
      status(c) { this.code = c; return this; },
      end(b) { let j; try { j = b ? JSON.parse(b) : undefined; } catch {} resolve({ code: this.code, headers: h, text: b, json: j }); },
    };
    const u = new URL(url, 'https://feedback.test');
    handler({ method, url: u.pathname + u.search, headers: { host: 'feedback.test', ...headers }, body, query: { ...Object.fromEntries(u.searchParams), ...query } }, res);
  });
}
const J = { 'content-type': 'application/json', origin: 'https://feedback.test' };
let ipn = 0;
async function signIn(email) {
  mails.length = 0;
  await call(auth, { method: 'POST', url: '/api/auth/request', query: { action: 'request' }, headers: { ...J, 'x-real-ip': '10.50.0.' + ++ipn }, body: { email } });
  const token = /token=([\w-]+)/.exec(mails.at(-1).text)[1];
  const v = await call(auth, { method: 'POST', url: '/api/auth/verify', query: { action: 'verify' }, headers: J, body: { token } });
  return /__Host-fb_session=([^;]+)/.exec(v.headers['set-cookie'])[1];
}
const api = (cookie, path, { method = 'GET', body, headers = {} } = {}) =>
  call(owner, { method, url: '/api/owner/' + path, headers: { cookie: '__Host-fb_session=' + cookie, ...(method !== 'GET' ? J : {}), ...headers }, body });
const send = (site, body = {}, headers = {}) => call(submit, {
  method: 'POST', url: `/api/w/${site.public_key}/feedback`, query: { key: site.public_key },
  headers: { 'content-type': 'text/plain', origin: 'https://shop.example.com', 'x-real-ip': '9.9.' + ++ipn % 250 + '.' + (ipn >> 8), ...headers },
  body: JSON.stringify({ rating: 4, message: 'Love it', email: 'ama@example.com', page: 'https://shop.example.com/cart?x=1', browser: 'Chrome 120', os: 'Windows', device: 'desktop', viewport: '1280x720', lang: 'en-GH', t: 4000, ...body }),
});
const A = await signIn('alice@example.com'), B = await signIn('bob@example.com');
const mk = async (c, name, domains = []) => (await api(c, 'sites', { method: 'POST', body: { name, domains } })).json;
const verifySig = (secret, header, body) => { const p = Object.fromEntries(header.split(',').map((x) => x.split('='))); return p.v1 === createHmac('sha256', secret).update(p.t + '.' + body).digest('hex'); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('\n-- site management');
const S = await mk(A, 'Alice shop', 'shop.example.com');
ok(S.active === true, 'new sites are active');
let r = await api(A, 'sites/' + S.id, { method: 'PATCH', body: { name: 'Alice Kente Shop', domains: 'https://WWW.Alice.com/x, *.alice.dev' } });
ok(r.json.name === 'Alice Kente Shop' && JSON.stringify(r.json.domains) === JSON.stringify(['www.alice.com', '*.alice.dev']), 'owner edits name and domains (same normalisation as create)');
ok((await api(A, 'sites/' + S.id, { method: 'PATCH', body: { domains: 'bad domain!' } })).code === 400 && (await api(A, 'sites/' + S.id, { method: 'PATCH', body: { name: '  ' } })).code === 400, 'invalid domains or empty name: 400');
await api(A, 'sites/' + S.id, { method: 'PATCH', body: { domains: [] } });

// pause / resume
r = await api(A, 'sites/' + S.id, { method: 'PATCH', body: { active: false } });
ok(r.json.active === false && (await api(A, 'sites')).json.sites[0].active === false, 'pause: active=false, shown in the sites list');
let c = await call(config, { url: `/api/w/${S.public_key}`, query: { key: S.public_key } });
ok(c.code === 410 && c.json.error === 'paused', 'paused: config answers 410 so the widget renders nothing');
ok(/max-age=60\b/.test(c.headers['cache-control']) && !/stale-while-revalidate/.test(c.headers['cache-control']), 'config cache is 60 s with no stale-while-revalidate (pause takes effect within a minute)');
ok((await call(config, { url: `/api/w/${S.public_key}?preview=1`, query: { key: S.public_key } })).code === 200, 'the dashboard preview can still load a paused site');
let s1 = await send(S);
ok(s1.code === 410 && (await q`SELECT 1 FROM feedback WHERE site_id = ${S.id}`).length === 0, 'paused: submissions are refused (410) and nothing is stored');
r = await api(A, 'sites/' + S.id, { method: 'PATCH', body: { active: true } });
c = await call(config, { url: `/api/w/${S.public_key}`, query: { key: S.public_key } });
ok(r.json.active === true && c.code === 200 && (await send(S)).code === 204, 'resume: config and submit work again');

// ownership on every new owner route
const SB = await mk(B, 'Bob blog');
ok((await api(A, 'sites/' + SB.id, { method: 'PATCH', body: { active: false } })).code === 404, 'A cannot pause B\'s site');
ok((await api(A, 'sites/' + SB.id, { method: 'PATCH', body: { name: 'x', domains: 'evil.com' } })).code === 404, 'A cannot edit B\'s name/domains');
ok((await api(A, 'sites/' + SB.id, { method: 'DELETE', body: { confirm: 'Bob blog' } })).code === 404, 'A cannot delete B\'s site even with the right name');
ok((await q`SELECT active, name FROM sites WHERE id = ${SB.id}`)[0].active === true, '...and B\'s site is untouched');

// delete with confirmation
await q`INSERT INTO integrations (site_id, kind, url) VALUES (${SB.id}, 'discord', 'https://discord.com/api/webhooks/1/x')`;
await q`INSERT INTO feedback (site_id, rating, message) VALUES (${SB.id}, 3, 'bye')`;
ok((await api(B, 'sites/' + SB.id, { method: 'DELETE' })).code === 400, 'delete without confirmation: 400');
ok((await api(B, 'sites/' + SB.id, { method: 'DELETE', body: { confirm: 'bob blog' } })).code === 400, 'delete with the wrong name (case matters): 400');
ok((await api(B, 'sites/' + SB.id, { method: 'DELETE', body: { confirm: 'Bob blog' } })).code === 200, 'delete with the exact name: 200');
ok((await q`SELECT 1 FROM sites WHERE id = ${SB.id}`).length + (await q`SELECT 1 FROM feedback WHERE site_id = ${SB.id}`).length + (await q`SELECT 1 FROM integrations WHERE site_id = ${SB.id}`).length === 0, 'site, its feedback and its integrations are gone');
ok((await call(config, { url: `/api/w/${SB.public_key}`, query: { key: SB.public_key } })).code === 404, 'the public key stops working');

// older database: no "active" column, no integrations table -> upgraded on next use
await q`ALTER TABLE sites DROP COLUMN active`; await q`ALTER TABLE sites DROP COLUMN last_config_at`; await q`DROP TABLE integrations`;
__setSql(sql);
await db();
ok((await q`SELECT active FROM sites LIMIT 1`).length >= 0 && (await q`SELECT count(*)::int n FROM integrations`)[0].n === 0, 'migration upgrades an existing database (adds sites.active and integrations)');

// path routing under Vercel's rewrite (?__path=) and without it
ok((await call(owner, { url: '/api/owner?__path=sites', headers: { cookie: '__Host-fb_session=' + A }, query: { __path: 'sites' } })).json.sites.length === 1, 'rewrite form: /api/owner?__path=sites');
ok((await call(owner, { url: `/api/owner?__path=sites%2F${S.id}%2Ffeedback&status=new`, headers: { cookie: '__Host-fb_session=' + A }, query: { __path: `sites/${S.id}/feedback`, status: 'new' } })).json.items.length === 1, 'rewrite form: nested path and filters come from req.query');
ok((await call(owner, { url: '/api/owner', headers: { cookie: '__Host-fb_session=' + A }, query: { __path: ['sites', S.id] } })).json.id === S.id, 'rewrite form: array path');

console.log('\n-- SSRF rules');
const rej = (u, kind) => { const x = ssrf.checkUrl(u, kind); return !x.ok; };
ok(rej('http://example.com/hook'), 'http:// refused');
ok(rej('https://8.8.8.8/hook') && rej('https://[2606:4700::1111]/x') && rej('https://2130706433/') && rej('https://0x7f.0.0.1/'), 'IP literals refused (v4, v6, decimal, hex)');
ok(rej('https://localhost/hook') && rej('https://app.localhost/x') && rej('https://printer.local/x') && rej('https://metadata.internal/x') && rej('https://intranet/x'), 'localhost-style names refused');
ok(rej('https://10.1.2.3/x') && rej('https://169.254.169.254/latest/meta-data') && rej('https://192.168.1.1/') && rej('https://172.16.0.1/'), 'private, link-local and metadata IPs refused');
ok(rej('https://user:pw@example.com/x') && rej('https://example.com:8443/x'), 'credentials and non-443 ports refused');
ok(rej('https://example.com/x', 'slack') && rej('https://hooks.slack.com.evil.com/services/x', 'slack') && !rej('https://hooks.slack.com/services/T0/B0/xx', 'slack'), 'Slack: only hooks.slack.com/services/');
ok(rej('https://example.com/x', 'discord') && rej('https://discord.com.evil.com/api/webhooks/1/x', 'discord') && !rej('https://discord.com/api/webhooks/1/x', 'discord') && !rej('https://discordapp.com/api/webhooks/1/x', 'discord'), 'Discord: only discord.com / discordapp.com /api/webhooks/');
for (const ip of ['127.0.0.1', '10.0.0.5', '172.20.1.1', '192.168.0.9', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1', '::ffff:7f00:1', '224.0.0.1']) if (!ssrf.privateIp(ip)) ok(false, 'privateIp should flag ' + ip);
ok(!ssrf.privateIp('93.184.216.34') && !ssrf.privateIp('2606:4700::1111') && !ssrf.privateIp('::ffff:8.8.8.8'), 'public addresses pass (v4, v6, mapped)');
ok(true, 'privateIp flags loopback, RFC1918, CGNAT, link-local, multicast, ULA and mapped forms');
ssrf.__setResolver(async () => [{ address: '10.0.0.7', family: 4 }]);
ok(!(await ssrf.validateUrl('https://sneaky.example.com/hook')).ok, 'a public-looking name that resolves to 10.x is refused');
ssrf.__setResolver(async () => [{ address: '93.184.216.34', family: 4 }, { address: '169.254.169.254', family: 4 }]);
ok(!(await ssrf.validateUrl('https://mixed.example.com/hook')).ok, 'if any DNS answer is private, it is refused');
ssrf.__setResolver(async () => [{ address: '::ffff:192.168.1.5', family: 6 }]);
ok(!(await ssrf.validateUrl('https://v6.example.com/hook')).ok, 'IPv4-mapped private IPv6 answers are refused');
ssrf.__setResolver(async () => { throw new Error('ENOTFOUND'); });
ok(!(await ssrf.validateUrl('https://nope.example.com/hook')).ok, 'unresolvable host refused');
ssrf.__setResolver(async () => [{ address: '93.184.216.34', family: 4 }]);
ok((await ssrf.validateUrl('https://hooks.example.com/x')).ok, 'a normal public https hostname passes');
const S2 = await mk(A, 'Integrations site');
for (const [u, kind] of [['http://hooks.example.com/x', 'webhook'], ['https://127.0.0.1/x', 'webhook'], ['https://localhost/x', 'webhook'], ['https://169.254.169.254/latest', 'webhook'], ['https://example.com/x', 'slack'], ['https://example.com/x', 'discord']]) {
  const x = await api(A, `sites/${S2.id}/integrations`, { method: 'POST', body: { kind, url: u } });
  if (x.code !== 400) ok(false, `API should refuse ${kind} ${u}, got ${x.code}`);
}
ok((await q`SELECT count(*)::int n FROM integrations WHERE site_id = ${S2.id}`)[0].n === 0, 'the API refuses all of those and stores nothing');
// rebinding: vetted at add time, private at send time
let hang = 0;
ssrf.__setTransport(async () => { hang++; return { status: 200, text: '' }; });
ssrf.__setResolver(async () => [{ address: '10.9.9.9', family: 4 }]);
const rebind = await dl.deliverOne({ kind: 'webhook', url: 'https://hooks.example.com/x', secret: 's' }, S2, dl.SAMPLE(), { timeoutMs: 100, retryDelayMs: 1 });
ok(!rebind.ok && hang === 0, 'DNS checked again at send time: a host that turned private is never contacted');
ssrf.__setResolver(async () => [{ address: '93.184.216.34', family: 4 }]);
// timeout
ssrf.__setTransport(() => new Promise(() => {}));
let t0 = Date.now();
const slow = await dl.deliverOne({ kind: 'webhook', url: 'https://hooks.example.com/x', secret: 's' }, S2, dl.SAMPLE(), { timeoutMs: 60, retryDelayMs: 1 });
ok(!slow.ok && slow.error === 'timeout' && Date.now() - t0 < 1500, 'a hanging endpoint times out (and is retried once) without blocking: ' + (Date.now() - t0) + ' ms');
let big = 0;
ssrf.__setTransport(async () => { big++; return { status: 200 }; });
const huge = await dl.deliverOne({ kind: 'webhook', url: 'https://hooks.example.com/x', secret: 's' }, S2, { ...dl.SAMPLE(), message: 'x'.repeat(40000) }, { retryDelayMs: 1 });
ok(!huge.ok && big === 0, 'oversized payloads are not sent');
ssrf.__setTransport(null);

console.log('\n-- payloads: Slack and Discord');
const sampleF = { id: 'f1', rating: 2, message: '<!channel> <https://evil.example|click me> & <@U123> *bold*', email: 'ama@example.com', page_url: 'https://shop.example.com/cart?x=<b>', browser: 'Chrome', os: 'Windows', device: 'desktop', viewport: '1x1', lang: 'en', created_at: new Date('2026-11-28T10:00:00Z') };
const site = { id: S2.id, name: 'Ama & <Co>' };
const sl = JSON.parse(dl.slackBody(site, sampleF));
const raw = JSON.stringify(sl);
ok(!raw.includes('<!channel>') && !raw.includes('<https://evil') && !raw.includes('<@U123>') && raw.includes('&lt;!channel&gt;') && raw.includes('&amp;') && raw.includes('&lt;@U123&gt;'), 'Slack: & < > escaped everywhere, so feedback cannot inject links or mentions');
ok(raw.indexOf('<') === raw.lastIndexOf('<') || !/<[!@a-z]/i.test(raw.replace(/<\/?b>/g, '')) , 'Slack: no raw control sequences left in the payload');
ok(sl.text.startsWith('New feedback on Ama &amp; &lt;Co&gt;') && sl.blocks[0].text.type === 'mrkdwn' && sl.blocks[0].text.text.includes('Ama &amp; &lt;Co&gt;') && sl.blocks[0].text.text.includes('2/5'), 'Slack: plain-text fallback and header block (site name escaped, rating shown)');
const ctx = sl.blocks.find((b) => b.type === 'context').elements[0].text;
ok(ctx.includes('desktop') && ctx.includes('from ama@example.com') && ctx.includes('shop.example.com/cart'), 'Slack: context line has page, device and the visitor email');
const act = sl.blocks.at(-1);
ok(act.type === 'actions' && act.elements[0].url === `https://feedback.test/app#/site/${S2.id}` && act.elements[0].text.text === 'View in inbox', 'Slack: "View in inbox" button links to the site inbox');
ok(JSON.parse(dl.slackBody(site, { ...sampleF, message: 'x'.repeat(6000) })).blocks[1].text.text.length <= 3000, 'Slack: long messages fit the 3000-char block limit');
const dc = JSON.parse(dl.discordBody({ id: S2.id, name: 'Shop' }, { ...sampleF, message: '@everyone @here <@123456> hello' }));
ok(JSON.stringify(dc.allowed_mentions) === '{"parse":[]}', 'Discord: allowed_mentions {parse: []} so nothing can ping');
ok(dc.embeds[0].title === 'Shop' && dc.embeds[0].description.includes('@everyone') && dc.embeds[0].description.includes('\\<@123456\\>') && dc.embeds[0].fields.map((f) => f.name).join() === 'Rating,Page,Device,Email', 'Discord: embed title = site, description = message, fields Rating/Page/Device/Email');
const dcl = JSON.parse(dl.discordBody({ id: 'x', name: 'N'.repeat(400) }, { ...sampleF, message: 'm'.repeat(9000), page_url: 'p'.repeat(3000), email: 'e'.repeat(3000) }));
ok(dcl.embeds[0].title.length <= 256 && dcl.embeds[0].description.length <= 4096 && dcl.embeds[0].fields.every((f) => f.value.length <= 1024 && f.name.length <= 256), 'Discord: truncated to title 256 / description 4096 / field 1024');
const wb = JSON.parse(dl.webhookBody('feedback.created', site, sampleF));
ok(Object.keys(wb).join() === 'event,site,feedback' && Object.keys(wb.feedback).join() === 'id,rating,message,email,page_url,browser,os,device,viewport,lang,created_at' && wb.site.id === S2.id && wb.feedback.created_at === '2026-11-28T10:00:00.000Z', 'webhook: body shape {event, site{id,name}, feedback{...}}');
ok(dl.sign('k', 'abc', 1700000000) === 't=1700000000,v1=' + createHmac('sha256', 'k').update('1700000000.abc').digest('hex'), 'webhook: signature is t=<unix>,v1=<HMAC of "t.body">');

console.log('\n-- Slack / Discord end to end (mocked transport, exact request bodies)');
const calls = [];
ssrf.__setTransport(async (x) => { calls.push(x); return { status: 200, text: 'ok' }; });
const SD = await mk(A, 'Shop', []);
const slack = (await api(A, `sites/${SD.id}/integrations`, { method: 'POST', body: { kind: 'slack', url: 'https://hooks.slack.com/services/T000/B000/SECRETSECRET' } })).json;
const disc = (await api(A, `sites/${SD.id}/integrations`, { method: 'POST', body: { kind: 'discord', url: 'https://discord.com/api/webhooks/123456/TOKENTOKEN' } })).json;
ok(slack.secret === null && !JSON.stringify(slack).includes('SECRETSECRET') && slack.url.endsWith('…CRET') && !JSON.stringify(disc).includes('TOKENTOKEN'), 'URLs come back masked, never in full; Slack/Discord have no signing secret');
const list = (await api(A, `sites/${SD.id}/integrations`)).json;
ok(list.integrations.length === 2 && !JSON.stringify(list).includes('SECRETSECRET') && !JSON.stringify(list).includes('whsec_'), 'listing shows masked URLs and no secrets');
ok((await send(SD, { message: '@everyone <!channel> hi & bye' })).code === 204, 'submission accepted');
const cs = calls.find((x) => x.url.startsWith('https://hooks.slack.com')), cd = calls.find((x) => x.url.startsWith('https://discord.com'));
ok(cs && cd && cs.address === '93.184.216.34', 'both integrations were called, pinned to the vetted address');
ok(cs.headers['Content-Type'] === 'application/json' && JSON.parse(cs.body).blocks.at(-1).elements[0].url === `https://feedback.test/app#/site/${SD.id}` && cs.body.includes('&lt;!channel&gt; hi &amp; bye'), 'Slack request body is the escaped Block Kit payload');
ok(JSON.parse(cd.body).allowed_mentions.parse.length === 0 && JSON.parse(cd.body).embeds[0].description === '@everyone \\<!channel\\> hi & bye', 'Discord request body: embed with description and no mentions allowed');
const afterList = (await api(A, `sites/${SD.id}/integrations`)).json.integrations;
ok(afterList.every((i) => i.last_status === 'ok' && i.last_at), 'last delivery status recorded (ok + time)');
const testRes = await api(A, `integrations/${slack.id}/test`, { method: 'POST', body: {} });
ok(testRes.json.ok === true && calls.at(-1).body.includes('_test_'), 'Send test posts a sample');
ssrf.__setTransport(async () => { throw new Error('connection refused'); });
const failSub = await send(SD);
ok(failSub.code === 204, 'a failing integration never fails the submission');
const failed = (await api(A, `sites/${SD.id}/integrations`)).json.integrations;
ok(failed.every((i) => i.last_status === 'failed' && i.last_error === 'connection refused'), 'failure recorded with a short error');
await api(A, `integrations/${disc.id}`, { method: 'PATCH', body: { enabled: false } });
calls.length = 0;
ssrf.__setTransport(async (x) => { calls.push(x); return { status: 200, text: '' }; });
await send(SD);
ok(calls.length === 1 && calls[0].url.startsWith('https://hooks.slack.com'), 'a disabled integration is skipped');
await api(A, 'sites/' + SD.id, { method: 'PATCH', body: { active: false } });
calls.length = 0;
await send(SD);
ok(calls.length === 0, 'a paused site delivers nothing');
await api(A, 'sites/' + SD.id, { method: 'PATCH', body: { active: true } });
ssrf.__setTransport(null);

console.log('\n-- webhook end to end (real HTTP to a local capture server, test mode only)');
const hits = []; let plan = [];
const srv = createServer((req, res) => {
  let b = ''; req.on('data', (d) => (b += d));
  req.on('end', () => {
    hits.push({ url: req.url, headers: req.headers, body: b });
    const next = plan.shift() || { status: 200 };
    res.writeHead(next.status, next.headers || {}); res.end('x');
  });
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://localhost:${srv.address().port}`;
const SW = await mk(A, 'Webhook site', []);
r = await api(A, `sites/${SW.id}/integrations`, { method: 'POST', body: { kind: 'webhook', url: base + '/hook' } });
ok(r.code === 400, 'a localhost URL is refused outside test mode');
process.env.FEEDBACK_ALLOW_LOCAL = '1';
r = await api(A, `sites/${SW.id}/integrations`, { method: 'POST', body: { kind: 'webhook', url: base + '/hook' } });
const wh = r.json;
ok(r.code === 201 && /^whsec_/.test(wh.secret) && !wh.url.includes('/hook'), 'webhook created in test mode; signing secret shown once');
ok((await send(SW, { message: 'hello webhook' })).code === 204, 'feedback submitted');
let h0 = hits.at(-1);
ok(h0.headers['x-feedback-event'] === 'feedback.created' && h0.headers['content-type'] === 'application/json', 'X-Feedback-Event and JSON content type sent');
ok(verifySig(wh.secret, h0.headers['x-feedback-signature'], h0.body), 'X-Feedback-Signature verifies against the raw body with the integration secret');
const pj = JSON.parse(h0.body);
ok(pj.event === 'feedback.created' && pj.site.name === 'Webhook site' && pj.feedback.message === 'hello webhook' && pj.feedback.rating === 4 && pj.feedback.page_url === 'https://shop.example.com/cart' && pj.feedback.email === 'ama@example.com', 'payload carries the feedback (page URL without query)');
ok((await api(A, `sites/${SW.id}/integrations`)).json.integrations[0].last_status === 'ok', 'delivery recorded as ok');
hits.length = 0; plan = [{ status: 500 }, { status: 200 }];
await send(SW);
ok(hits.length === 2 && (await api(A, `sites/${SW.id}/integrations`)).json.integrations[0].last_status === 'ok', 'a 500 is retried once, and the retry succeeds');
hits.length = 0; plan = [{ status: 400 }];
await send(SW);
const st = (await api(A, `sites/${SW.id}/integrations`)).json.integrations[0];
ok(hits.length === 1 && st.last_status === 'failed' && st.last_error === 'HTTP 400', 'a 400 is not retried; failure recorded as HTTP 400');
hits.length = 0; plan = [{ status: 302, headers: { Location: base + '/elsewhere' } }];
await send(SW);
ok(hits.length === 1 && hits[0].url === '/hook' && (await api(A, `sites/${SW.id}/integrations`)).json.integrations[0].last_status === 'failed', 'redirects are not followed');
const t1 = await api(A, `integrations/${wh.id}/test`, { method: 'POST', body: {} });
ok(t1.json.ok === true && hits.at(-1).headers['x-feedback-event'] === 'feedback.test', 'Send test posts a feedback.test sample');
const rs = await api(A, `integrations/${wh.id}/secret`, { method: 'POST', body: {} });
ok(/^whsec_/.test(rs.json.secret) && rs.json.secret !== wh.secret, 'secret can be regenerated (shown once)');
await send(SW);
ok(verifySig(rs.json.secret, hits.at(-1).headers['x-feedback-signature'], hits.at(-1).body) && !verifySig(wh.secret, hits.at(-1).headers['x-feedback-signature'], hits.at(-1).body), 'new deliveries are signed with the new secret');
delete process.env.FEEDBACK_ALLOW_LOCAL;
await new Promise((r) => srv.close(r));

console.log('\n-- integrations: ownership isolation');
const Bo = await signIn('bob2@example.com');
const iid = wh.id;
const out = [
  await api(Bo, `sites/${SW.id}/integrations`), await api(Bo, `sites/${SW.id}/integrations`, { method: 'POST', body: { kind: 'slack', url: 'https://hooks.slack.com/services/T/B/x' } }),
  await api(Bo, `integrations/${iid}`, { method: 'PATCH', body: { enabled: false } }), await api(Bo, `integrations/${iid}/test`, { method: 'POST', body: {} }),
  await api(Bo, `integrations/${iid}/secret`, { method: 'POST', body: {} }), await api(Bo, `integrations/${iid}`, { method: 'DELETE' }),
];
ok(out.every((x) => x.code === 404), 'another owner gets 404 on list, add, toggle, test, regenerate and delete');
const [still] = await q`SELECT enabled, secret FROM integrations WHERE id = ${iid}`;
ok(still.enabled === true && still.secret === rs.json.secret, 'and nothing changed');
ok((await call(owner, { method: 'DELETE', url: `/api/owner/integrations/${iid}`, headers: { ...J } })).code === 401, 'no session: 401');
ok((await api(A, `integrations/${iid}`, { method: 'PATCH', headers: { origin: 'https://evil.test' }, body: { enabled: false } })).code === 403, 'cross-origin mutation refused');
ok((await api(A, `integrations/${iid}`, { method: 'DELETE' })).code === 200 && (await q`SELECT 1 FROM integrations WHERE id = ${iid}`).length === 0, 'owner can delete an integration');
ok(dl.integrationsAllowed('free') === true, 'plan hook exists (integrationsAllowed) and allows free during phase 1');

console.log('\n-- overview data, search, bulk, install detection');
const SO = await mk(A, 'Overview site', []);
ok((await api(A, 'sites')).json.sites.find((x) => x.id === SO.id).installed === false, 'a new site is not "installed" yet');
await call(config, { url: `/api/w/${SO.public_key}?preview=1`, query: { key: SO.public_key } });
ok((await api(A, 'sites')).json.sites.find((x) => x.id === SO.id).installed === false, 'the dashboard preview does not count as installed');
await call(config, { url: `/api/w/${SO.public_key}`, query: { key: SO.public_key } });
ok((await api(A, 'sites')).json.sites.find((x) => x.id === SO.id).installed === true, 'the first real config request marks the snippet installed');
const ins = async (msg, rating, daysAgo, extra = {}) => (await q`INSERT INTO feedback (site_id, rating, message, email, page_url, created_at) VALUES (${SO.id}, ${rating}, ${msg}, ${extra.email || null}, ${extra.page || '/'}, now() - ${daysAgo + ' days'}::interval) RETURNING id`)[0].id;
const f1 = await ins('Checkout is slow', 2, 0, { email: 'ama@example.com', page: '/cart' });
const f2 = await ins('Love the colours 100%', 5, 1);
const f3 = await ins('Where is my_order?', 4, 3);
await ins('Old one', 3, 40);
let ov = (await api(A, 'sites')).json.sites.find((x) => x.id === SO.id);
ok(ov.total === 4 && ov.new_count === 4 && ov.avg_rating === 3.5, 'overview: totals and average rating (' + ov.avg_rating + ')');
ok(ov.series.length === 30 && ov.series.at(-1) === 1 && ov.series.at(-2) === 1 && ov.series.reduce((a, b) => a + b, 0) === 3, 'overview: 30-day series (today last), the 40-day-old item excluded');
ok(ov.latest_message === 'Checkout is slow' && ov.latest_rating === 2 && ov.latest_at, 'overview: latest message');
const det = (await api(A, 'sites/' + SO.id)).json;
ok(det.avg_rating === 3.5 && det.last_at && det.installed === true, 'site detail: average, last feedback, installed');
const sr = async (term) => (await api(A, `sites/${SO.id}/feedback?q=${encodeURIComponent(term)}`)).json.items.length;
ok(await sr('checkout') === 1 && await sr('AMA@') === 1 && await sr('/cart') === 1, 'search matches message, email and page, case-insensitively');
ok(await sr('100%') === 1 && await sr('%') === 1 && await sr('_') === 1 && await sr('m_o') === 0, 'LIKE wildcards in the search term are escaped, not interpreted');
ok((await api(A, `sites/${SO.id}/feedback?q=%27%3B%20DROP%20TABLE%20feedback%3B--`)).code === 200 && (await q`SELECT count(*)::int n FROM feedback`)[0].n > 0, 'SQL in the search box is just text');
const bo = (await api(B, 'sites', { method: 'POST', body: { name: 'B site' } })).json;
const bf = (await q`INSERT INTO feedback (site_id, rating, message) VALUES (${bo.id}, 1, 'b private') RETURNING id`)[0].id;
let bulk = await api(A, 'feedback/bulk', { method: 'POST', body: { ids: [f1, f2, bf], action: 'done' } });
ok(bulk.json.count === 2 && (await q`SELECT status FROM feedback WHERE id = ${bf}`)[0].status === 'new', 'bulk mark done changes only the owner\'s own rows (B\'s id ignored)');
bulk = await api(A, 'feedback/bulk', { method: 'POST', body: { ids: [f2, f3, bf], action: 'delete' } });
ok(bulk.json.count === 2 && (await q`SELECT 1 FROM feedback WHERE id = ${bf}`).length === 1, 'bulk delete cannot touch another owner\'s feedback');
ok((await api(A, 'feedback/bulk', { method: 'POST', body: { ids: ['nope'], action: 'delete' } })).code === 400 && (await api(A, 'feedback/bulk', { method: 'POST', body: { ids: [f1], action: 'explode' } })).code === 400, 'bulk validates ids and action');
ok((await api(A, 'feedback/bulk', { method: 'POST', headers: { origin: 'https://evil.test' }, body: { ids: [f1], action: 'delete' } })).code === 403, 'bulk is CSRF-protected too');

console.log('\n-- theme validation (CSS injection) and bulk limits');
const { sanitizeTheme } = await import('../lib/site.js');
const evil = [
  { color: 'red;}body{display:none' }, { color: '#fff;}body{display:none}' }, { color: 'url(javascript:alert(1))' }, { color: '#12345' }, { color: 'rgb(0,0,0)' },
  { font: 'Inter";}body{display:none' }, { font: "Inter'; color:red" }, { font: 'Inter;}' }, { font: 'a'.repeat(41) }, { font: 'Inter\nBold' }, { font: '</style><script>' }, { font: '../x' },
  { radius: '9px;}body{display:none' }, { radius: -1 }, { radius: 29 }, { radius: 1.5 }, { position: 'bottom-right;}x{' }, { position: 'center' }, { mode: 'sepia' }, { icon: '<svg onload=1>' },
  { label: 'x'.repeat(25) }, { title: 'x'.repeat(61) },
  // face style and the dark-mode colour: enums and hex only
  { faces: 'wild' }, { faces: 'Hand' }, { faces: '' }, { faces: true }, { faces: null }, { faces: ['hand'] }, { faces: 'hand;}body{display:none' }, { faces: 'url(javascript:alert(1))' }, { faces: '<svg onload=1>' }, { faces: '__proto__' },
  { colorDark: 'red;}body{display:none' }, { colorDark: 'url(https://evil.test/x)' }, { colorDark: 'red' }, { colorDark: '#12345' }, { colorDark: '#fff;}body{display:none}' }, { colorDark: 'rgb(0,0,0)' }, { colorDark: '#gggggg' }, { colorDark: '</style><script>' }, { colorDark: 0 },
  { nudge: 'wild' }, { nudge: 'Subtle' }, { nudge: '' }, { nudge: true }, { nudge: 1 }, { nudge: ['off'] }, { nudge: null }, { nudge: 'subtle;}body{display:none' }, { nudge: '<img src=x onerror=1>' }, { nudge: 'constructor' }, { nudge: '__proto__' },
  { teaser: 'x'.repeat(41) }, { teaser: '👋'.repeat(21) },
];
ok(evil.every((t) => sanitizeTheme(t) === null), 'sanitizeTheme rejects CSS-injection colours, fonts with quotes/semicolons/newlines/markup, out-of-range radius and unknown enums (' + evil.length + ' cases)');
const good = sanitizeTheme({ color: '#ABC', font: 'Plus Jakarta Sans', radius: 14, position: 'top-left', mode: 'dark', icon: 'smile', label: 'Tell us', title: 'Hi' });
ok(good && good.color === '#aabbcc' && good.font === 'Plus Jakarta Sans' && !('extra' in good), 'valid theme values pass (colour normalised to 6-digit hex)');
ok(sanitizeTheme({ color: '#33adff', hax: 'x;}' }).hax === undefined, 'unknown keys are dropped');
for (const n of ['off', 'subtle', 'playful']) ok(sanitizeTheme({ nudge: n }).nudge === n, 'nudge "' + n + '" is accepted');
ok(sanitizeTheme({ teaser: 'Got a sec? 👋' }).teaser === 'Got a sec? 👋' && sanitizeTheme({ teaser: '' }).teaser === '' && sanitizeTheme({ teaser: 'x'.repeat(40) }).teaser.length === 40, 'teaser: plain text up to 40 characters, empty means the default');
ok(sanitizeTheme({ teaser: '  hi\n\u0000there  ' }).teaser === 'hithere', 'teaser: control characters are stripped and the ends trimmed');
// HTML or CSS in a teaser is stored as inert text (the widget only ever sets it with textContent, never innerHTML), and the other fields stay strictly validated
ok(sanitizeTheme({ teaser: '<img src=x onerror=alert(1)>' }).teaser === '<img src=x onerror=alert(1)>' && sanitizeTheme({ teaser: '</style><script>a' }).teaser === '</style><script>a', 'teaser markup is kept as plain text, never interpreted');
ok(Object.keys(sanitizeTheme({ nudge: 'off', teaser: 'a', __proto__: { x: 1 } })).sort().join() === 'nudge,teaser', 'only known keys come out');
const { DEFAULT_THEME } = await import('../lib/site.js');
ok(DEFAULT_THEME.nudge === 'subtle' && DEFAULT_THEME.teaser === '' && DEFAULT_THEME.title === 'Send feedback', 'defaults: subtle nudge, default teaser, plain title');
ok(DEFAULT_THEME.faces === 'hand' && DEFAULT_THEME.icon === 'face' && DEFAULT_THEME.colorDark === '', 'defaults: hand-drawn faces, the face icon, no separate dark colour');
for (const f of ['hand', 'clean', 'emoji', 'none']) ok(sanitizeTheme({ faces: f }).faces === f, 'faces "' + f + '" is accepted');
ok(sanitizeTheme({ icon: 'face' }).icon === 'face' && sanitizeTheme({ icon: 'chat' }).icon === 'chat', 'icon "face" is accepted and the old icons still work');
ok(sanitizeTheme({ colorDark: '#33ADFF' }).colorDark === '#33adff' && sanitizeTheme({ colorDark: '#F4F' }).colorDark === '#ff44ff' && sanitizeTheme({ colorDark: '' }).colorDark === '' && sanitizeTheme({ colorDark: null }).colorDark === '', 'colorDark: hex is normalised, empty or null clears it');
ok(Object.keys(sanitizeTheme({ faces: 'clean', colorDark: '#f4f4f5', hax: 1 })).sort().join() === 'colorDark,faces', 'faces and colorDark are known keys, unknown ones are still dropped');
ok(sanitizeTheme({ color: '#33adff' }).faces === undefined, 'an old theme without faces stays without it (the widget treats that as hand-drawn)');
const { DEMO } = await import('../api/w/[key].js');
ok(DEMO.theme.faces === 'hand' && DEMO.theme.icon === 'face' && sanitizeTheme(DEMO.theme) !== null, 'the demo config uses hand-drawn faces and passes the same validation');
const SB1 = await mk(A, 'Theme site', []);
for (const t of [{ color: 'red;}body{display:none' }, { font: 'Inter";}' }, { nudge: 'wild' }, { teaser: 'x'.repeat(41) }]) {
  const rr = await api(A, 'sites/' + SB1.id, { method: 'PATCH', body: { theme: t } });
  if (rr.code !== 400) ok(false, 'API should refuse theme ' + JSON.stringify(t));
}
ok((await q`SELECT theme FROM sites WHERE id = ${SB1.id}`)[0].theme && JSON.stringify((await q`SELECT theme FROM sites WHERE id = ${SB1.id}`)[0].theme) === '{}', 'the API refused them and stored nothing');
// the widget file: every theme value is checked again before it touches CSS
const fs = await import('node:fs');
const src = fs.readFileSync(new URL('../src/widget.js', import.meta.url), 'utf8');
ok(/\.tt'\).textContent = String\(theme\.teaser/.test(src) && !/innerHTML\s*=[^;]*teaser/.test(src), 'widget: the teaser text goes in with textContent only');
const wjs = fs.readFileSync(new URL('../public/w.js', import.meta.url), 'utf8');
ok(!/\beval\(|new Function|\son[a-z]+=/.test(wjs.replace(/&times;/g, '')) && !/localStorage|sessionStorage|document\.cookie|indexedDB/.test(wjs), 'built widget: no eval, no inline handlers, and no cookies or storage on the host origin');
ok(!/data-nudge/.test(wjs), 'built widget: no host-controlled nudge timing attribute');
ok(/\^#\[0-9a-f\]\{6\}\$/i.test(src) && /\^\[A-Za-z0-9 \]\{1,40\}\$/.test(src) && src.includes('encodeURIComponent(f)') && src.includes('Math.min(28') && !/\.innerHTML\s*=\s*[^;]*(theme|cfg|label)/.test(src), 'widget re-validates colour, font and radius, encodes the font URL, and never puts theme text into innerHTML');
// bulk: ownership across many ids, plus a rate limit
const SBX = await mk(A, 'Bulk site', []);
const mine = []; for (let i = 0; i < 5; i++) mine.push((await q`INSERT INTO feedback (site_id, rating, message) VALUES (${SBX.id}, 3, ${'m' + i}) RETURNING id`)[0].id);
const theirs = (await q`INSERT INTO feedback (site_id, rating, message) VALUES (${bo.id}, 3, 'bob') RETURNING id`)[0].id;
let bk = await api(A, 'feedback/bulk', { method: 'POST', body: { ids: [...mine, theirs], action: 'delete' } });
ok(bk.json.count === 5 && (await q`SELECT 1 FROM feedback WHERE id = ${theirs}`).length === 1, 'bulk delete over a mixed list removes only the owner\'s own five');
ok((await api(A, 'feedback/bulk', { method: 'POST', body: { ids: Array(200).fill(theirs), action: 'delete' } })).code === 400 && (await q`SELECT 1 FROM feedback WHERE id = ${theirs}`).length === 1, 'oversized id lists are refused (size limit) and cannot touch another owner\'s rows');
let lim = 0; for (let i = 0; i < 70; i++) if ((await api(A, 'feedback/bulk', { method: 'POST', body: { ids: [theirs], action: 'done' } })).code === 429) lim++;
ok(lim > 0, 'bulk actions are rate limited per owner (429 after 60 a minute)');

console.log('\n-- emails');
const hostile = { site: { id: 's1', name: 'Shop <script>alert(1)</script> & "co"' }, f: { rating: 3, message: '<img src=x onerror=alert(1)> & <b>bold</b>', email: 'a"><svg onload=1>@x.co', page: 'https://x.co/?"><script>', device: '<i>d</i>', os: '', browser: '' }, link: 'https://feedback.test/app#/site/s1' };
const ae = alertEmail(hostile);
ok(!/<script|<svg|<img src=x|<b>bold|<i>d/.test(ae.html) && ae.html.includes('&lt;img src=x onerror=alert(1)&gt; &amp; &lt;b&gt;bold&lt;/b&gt;'), 'alert HTML escapes the message, site name, email, page and device');
ok((ae.html.match(/<img /g) || []).length === 1 && ae.html.includes('alt="BK"') && ae.html.includes('width="40"') && ae.html.includes('https://feedback.test/email-mark.png'), 'only the logo is an image (absolute https URL, width/height/alt); no tracking pixels');
ok(typeof ae.text === 'string' && ae.text.includes('Open inbox: https://feedback.test/app#/site/s1') && ae.text.includes('reply to this email') && ae.text.includes('Feedback by Bright Kumedzro'), 'alert has a plain-text part with the inbox link');
ok(ae.subject.startsWith('New feedback on Shop') && ae.subject.includes('😐'), 'alert subject: "New feedback on <site>" plus the rating face');
ok(/Plus Jakarta Sans/.test(ae.html) && /#33adff/.test(ae.html) && /max-width:560px/.test(ae.html) && /<table/.test(ae.html) && ae.html.includes('Open inbox'), 'alert uses the brand system, table layout, 560 px card, Open inbox button');
ok(alertEmail({ site: { id: 's', name: 'Shop' }, f: { rating: null, message: 'm', email: null }, link: 'x' }).text.includes('No email left'), 'alert without a visitor email says so');
const se = signInEmail({ link: 'https://feedback.test/signin?token=abc"><script>x', minutes: 15 });
ok(!se.html.includes('<script') && se.html.includes('Sign in') && se.html.includes('15 minutes') && se.subject === 'Your sign-in link', 'sign-in HTML escapes the link and has the copy and button');
ok(se.text.includes('https://feedback.test/signin?token=') && se.text.includes('expires in 15 minutes') && se.text.includes('Ignore this email'), 'sign-in has a plain-text part with the link');
ok((se.html.match(/<img /g) || []).length === 1 && /display:none;max-height:0/.test(se.html), 'sign-in: one logo image, a hidden preheader');
ok(!se.html.includes('What happens next') && signInEmail({ link: 'https://x.test/s', firstTime: true }).html.includes('What happens next') && signInEmail({ link: 'https://x.test/s', firstTime: true }).text.includes('2. Paste one line of code'), 'sign-in: first-timers get the three next steps (HTML and text); returning owners do not');
const low = alertEmail({ site: { id: 's', name: 'Shop' }, f: { rating: 1, message: 'm', email: 'ama.mensah@x.co', page: 'https://x.co/pay' }, link: 'https://x.test/app' });
ok(low.html.includes('Needs attention') && low.html.includes('Reply today') && low.html.includes('Check the page they were on') && low.html.includes('href="mailto:ama.mensah@x.co?subject=Re%3A%20your%20feedback%20on%20Shop"') && low.html.includes('Reply to Ama') && low.text.includes('What to do next (Needs attention):'), 'low rating with an email: Needs attention, reply today, check the page, a Reply to <name> mailto button, same steps in text');
const love = alertEmail({ site: { id: 's', name: 'Shop' }, f: { rating: 5, message: 'm', email: null }, link: 'https://x.test/app' });
ok(love.html.includes('Nice one') && love.html.includes('Keep what worked') && !love.html.includes('mailto:') && love.html.includes('Open inbox'), 'high rating without an email: Nice one, keep what worked, no reply button, Open inbox is the main action');
ok(!/mailto:[^"]*["<>]/.test(ae.html.replace(/&quot;|&lt;|&gt;/g, '')) || !ae.html.includes('<svg'), 'a hostile visitor email cannot break out of the mailto link');

console.log('\n' + (bad ? `${bad} FAILED` : 'all passed'));
