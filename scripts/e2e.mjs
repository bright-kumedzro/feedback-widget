// End-to-end: real Chrome against the dev server (in-memory DB, logged mail) and a separate-origin "customer site".
// node scripts/e2e.mjs   -> screenshots in out/shots
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { startDev } from './dev.mjs';

const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const SHOTS = new URL('../out/shots/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(SHOTS, { recursive: true });

const dev = await startDev({ quiet: true });
const APP = 'http://localhost:3100', SITE = 'http://localhost:3200';
let fails = 0;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) { fails++; process.exitCode = 1; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
const shot = async (page, name, fullPage = false) => { await page.screenshot({ path: SHOTS + name + '.png', fullPage }); console.log('     shot', name); };
const dialogs = [];

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 860 });
  page.on('dialog', async (d) => { if (d.type() === 'confirm') await d.accept(); else dialogs.push(d.message()); await d.dismiss().catch(() => {}); });
  page.on('pageerror', (e) => { console.log('pageerror', e.message); fails++; });

  // 1. landing + demo widget
  await page.goto(APP + '/', { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await shot(page, '01-landing');

  // 2. sign in
  await page.goto(APP + '/app', { waitUntil: 'networkidle0' });
  await shot(page, '02-signin');
  await page.type('#email', 'bright@example.com');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => document.body.innerText.includes('Check your email'));
  await shot(page, '03-check-email');
  const mail = (await (await fetch(APP + '/__dev/mail')).json()).at(-1);
  ok(mail.to === 'bright@example.com', 'magic link emailed (logged by the dev mailer)');
  ok(mail.from.includes('no-reply@'), 'sign-in email is from the no-reply address');
  const link = /https?:\/\/\S+signin\?token=[\w-]+/.exec(mail.text)[0];
  const token = link.split('token=')[1];
  // a scanner prefetching the link (GET page, GET API) must not burn the token
  await fetch(link); await fetch(`${APP}/api/auth/verify?token=${token}`, { redirect: 'manual' });
  await page.goto(link, { waitUntil: 'networkidle0' });
  ok(page.url().includes('/signin?token='), 'the emailed link opens a page and signs nobody in yet');
  await shot(page, '03b-signin-button');
  await page.click('#go');
  await page.waitForFunction(() => location.pathname === '/app');
  ok(true, 'the Sign in button consumes the token and lands on /app (token survived the prefetches)');
  const cookies = await page.cookies();
  const sc = cookies.find((c) => c.name === 'fb_session');
  ok(sc?.httpOnly && sc.sameSite === 'Lax', 'session cookie is HttpOnly + SameSite=Lax (Secure only on https)');
  await page.waitForSelector('h1');
  await shot(page, '04-no-sites');
  // the same link must not work twice
  const reuse = await fetch(APP + '/api/auth/verify', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: APP }, body: JSON.stringify({ token }) });
  ok(reuse.status === 400 && !reuse.headers.get('set-cookie'), 'reusing the link is refused (400, no cookie)');
  const p2 = await (await browser.createBrowserContext()).newPage();
  await p2.goto(APP + '/app?error=link', { waitUntil: 'networkidle0' });
  ok((await p2.evaluate(() => document.body.innerText)).includes('expired or was already used'), 'signed-out visitor sees the expired-link message');
  await shot(p2, '04b-expired-link');
  await p2.close();

  // 3. add a site
  await page.click('.btn.primary');
  await page.type('#sname', "Kofi's Kente Shop");
  await page.type('#sdomains', 'localhost');
  await shot(page, '05-add-site');
  await page.click('#addform button[type=submit]');
  await page.waitForSelector('.code');
  const snippet = await page.$eval('.code', (e) => e.firstChild.textContent);
  const key = /data-site="([\w-]+)"/.exec(snippet)[1];
  const siteId = (await page.evaluate(() => location.hash)).split('/')[2];
  ok(key.length === 16, 'embed snippet shown with a 16-char key: ' + snippet);
  await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('[data-feedback-widget]'));
  await sleep(400);
  await shot(page, '06-widget-tab', true);

  // 4. customise, check the live preview follows
  await page.$eval('#c-hex', (e) => { e.value = ''; });
  await page.type('#c-hex', '#7c3aed');
  await page.$eval('#c-label', (e) => { e.value = ''; });
  await page.type('#c-label', 'Tell us');
  await page.select('#c-pos', 'bottom-left');
  await page.select('#c-icon', 'smile');
  await page.select('#c-mode', 'dark');
  await page.$eval('#c-radius', (e) => { e.value = 22; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(300);
  const frame = page.frames().find((f) => f.url().includes('/app/preview'));
  const prev = await frame.evaluate(() => {
    const sr = document.querySelector('[data-feedback-widget]').shadowRoot;
    const w = sr.querySelector('.w');
    return { label: sr.querySelector('.lb').textContent, cls: w.className, color: w.style.getPropertyValue('--c'), badge: !sr.querySelector('.b').hidden };
  });
  ok(prev.label === 'Tell us' && prev.cls.includes('bl') && prev.cls.includes('d') && prev.color === '#7c3aed', 'live preview follows unsaved edits: ' + JSON.stringify(prev));
  ok(prev.badge, 'preview shows the badge on the free plan');
  await shot(page, '07-customise-preview', true);
  await page.click('.btn.primary:not(.small)');
  await page.waitForFunction(() => document.body.innerText.includes('Saved.'));
  await shot(page, '08-saved');

  // 5. the customer's site, desktop
  const ctx = await browser.createBrowserContext();
  const cust = await ctx.newPage();
  await cust.setViewport({ width: 1280, height: 800 });
  await cust.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await cust.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  const sr = (fn, ...a) => cust.evaluate(`(${fn})(document.querySelector('[data-feedback-widget]').shadowRoot, ...${JSON.stringify(a)})`);
  ok(await sr((r) => r.querySelector('.lb').textContent === 'Tell us' && r.querySelector('.w').className.includes('bl')), 'customer site gets the saved theme (label, corner)');
  await shot(cust, '09-customer-launcher');
  await cust.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(300);
  ok(await sr((r) => !r.querySelector('.p').hidden && r.querySelector('.b').textContent === 'Feedback by Bright Kumedzro' && r.querySelector('.b').href === 'https://feedback.brightkumedzro.com/?ref=badge'), 'panel opens, badge links out');
  ok(await sr((r) => r.activeElement?.classList.contains('rb')), 'focus moves into the panel (rating group)');
  await cust.keyboard.press('ArrowRight'); await cust.keyboard.press('ArrowRight'); await cust.keyboard.press('ArrowRight'); await cust.keyboard.press('ArrowRight');
  ok(await sr((r) => r.querySelector('.rb[aria-checked=true]')?.getAttribute('aria-label') === 'Great'), 'arrow keys move through the radio group');
  // focus trap: shift+tab from the first stop wraps to the last
  await cust.keyboard.down('Shift'); await cust.keyboard.press('Tab'); await cust.keyboard.press('Tab'); await cust.keyboard.up('Shift');
  const trapped = await sr((r) => r.querySelector('.p').contains(r.activeElement));
  ok(trapped, 'focus stays inside the panel when tabbing backwards');
  await cust.keyboard.press('Escape');
  ok(await sr((r) => r.querySelector('.p').hidden && r.activeElement === r.querySelector('.l')), 'Esc closes and returns focus to the button');
  await cust.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(1700);   // the form must have been open for 1.5 s
  await sr((r) => r.querySelector('.rb[data-v="4"]').click());
  await sr((r) => { const t = r.querySelector('#m'); t.focus(); });
  await cust.keyboard.type('Love the kente stole. Checkout was slow on MTN data though. <img src=x onerror=alert(1)>');
  await sr((r) => r.querySelector('#e').focus());
  await cust.keyboard.type('ama@example.com');
  await shot(cust, '10-customer-form');
  await sr((r) => r.querySelector('.go').click());
  await sr((r) => new Promise((res) => { const i = setInterval(() => { if (!r.querySelector('.ok').hidden) { clearInterval(i); res(); } }, 50); }));
  await sleep(200);
  await shot(cust, '11-customer-success');
  const mails = await (await fetch(APP + '/__dev/mail')).json();
  const alertMail = mails.at(-1);
  ok(alertMail.replyTo === 'ama@example.com' && alertMail.from.includes('feedback@'), 'alert email replies to the visitor and comes from the alerts address');
  ok(alertMail.subject.includes("Kofi's Kente Shop") && alertMail.text.includes('Checkout was slow') && alertMail.html.includes('&lt;img'), 'alert email sent, content HTML-escaped');

  // 6. mobile, 390 and 320 wide
  const mob = await ctx.newPage();
  await mob.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await mob.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  await mob.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await mob.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  const msr = (fn) => mob.evaluate(`(${fn})(document.querySelector('[data-feedback-widget]').shadowRoot)`);
  await msr((r) => r.querySelector('.l').click());
  await sleep(1700);
  const box = await msr((r) => { const b = r.querySelector('.p').getBoundingClientRect(); return { l: b.left, r: innerWidth - b.right, bottom: innerHeight - b.bottom }; });
  ok(box.l === 0 && box.r === 0 && box.bottom === 0, 'at 390 px the panel is a full-width bottom sheet: ' + JSON.stringify(box));
  await msr((r) => r.querySelector('.rb[data-v="2"]').click());
  await msr((r) => { const t = r.querySelector('#m'); t.value = 'Button is small on my phone'; });
  await shot(mob, '12-mobile-390-form');
  await msr((r) => r.querySelector('.go').click());
  await mob.waitForFunction(() => !document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.ok').hidden);
  await shot(mob, '13-mobile-390-success');
  const m320 = await ctx.newPage();
  await m320.setViewport({ width: 320, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await m320.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await m320.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await m320.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(500);
  const over = await m320.evaluate(() => { const r = document.querySelector('[data-feedback-widget]').shadowRoot; const p = r.querySelector('.p'); return { sw: p.scrollWidth, cw: p.clientWidth, doc: document.documentElement.scrollWidth }; });
  ok(over.sw <= over.cw && over.doc <= 320, 'at 320 px nothing overflows horizontally: ' + JSON.stringify(over));
  await shot(m320, '14-mobile-320');

  // 7. inbox
  await page.goto(APP + '/app', { waitUntil: 'networkidle0' });
  await page.waitForSelector('a.site');
  await shot(page, '15-sites-with-new');
  await page.click('a.site');
  await page.waitForSelector('.fb');
  const items = await page.$$eval('.fb', (els) => els.map((e) => ({ text: e.innerText, done: e.classList.contains('isdone') })));
  ok(items.length === 2, 'inbox shows both feedback items, newest first: ' + items.map((i) => i.text.split('\n')[1]).join(' | '));
  ok(items[0].text.includes('Button is small'), 'newest first');
  ok(await page.$$eval('.fb img', (e) => e.length) === 0 && dialogs.length === 0, 'hostile <img onerror> in a message is shown as text, not run');
  ok(items.some((i) => i.text.includes('mobile') && i.text.includes('iOS')) && items.some((i) => i.text.includes('desktop')), 'device/OS/browser captured on each');
  await shot(page, '16-inbox');
  const row = await page.$$('.fb');
  await (await row[0].$('button')).click();
  await page.waitForSelector('.fb.isdone');
  ok(true, 'mark done');
  await page.select('select[aria-label="Filter by status"]', 'new');
  await sleep(500);
  ok((await page.$$('.fb')).length === 1, 'filter status=new hides the done one');
  await shot(page, '17-inbox-filtered');
  await page.select('select[aria-label="Filter by status"]', '');
  await sleep(400);
  const csv = await page.evaluate(async () => (await fetch(document.querySelector('a[download]').href, { credentials: 'same-origin' })).text());
  ok(csv.startsWith('"id"') && csv.includes('Button is small') && csv.includes('Checkout was slow') && csv.includes('<img src=x onerror=alert(1)>'), 'CSV export contains both messages');
  ok((await page.$eval('a[download]', (a) => a.getAttribute('href'))).includes('/export.csv'), 'export link points at the CSV endpoint');
  // undo
  await (await (await page.$$('.fb'))[0].$('button')).click();
  await sleep(400);

  // 8. a site not allowed to send: change domains, then submit from the test site
  await page.goto(`${APP}/app#/site/${siteId}/settings`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#s-domains');
  await page.$eval('#s-domains', (e) => { e.value = ''; });
  await page.type('#s-domains', 'example.org');
  await page.click('.btn.primary');
  await page.waitForFunction(() => document.body.innerText.includes('Saved.'));
  const ctx2 = await browser.createBrowserContext();
  const bad = await ctx2.newPage();
  await bad.setViewport({ width: 1000, height: 700 });
  await bad.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await bad.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await bad.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(1700);
  await bad.evaluate(() => { const r = document.querySelector('[data-feedback-widget]').shadowRoot; r.querySelector('.rb[data-v="5"]').click(); r.querySelector('.go').click(); });
  await sleep(800);
  ok(await bad.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.er').textContent.includes('Could not send')), 'origin not on the allow-list: widget shows the error state with retry');
  await shot(bad, '18-error-state');
  // unknown key: no button at all
  const none = await ctx2.newPage();
  await none.goto(`${SITE}/?key=doesnotexist1234`, { waitUntil: 'networkidle0' });
  await sleep(500);
  ok(!(await none.evaluate(() => !!document.querySelector('[data-feedback-widget]'))), 'unknown key: fails quietly, no button');

  // 9. site management: edit, pause / resume, integrations, delete
  await page.goto(`${APP}/app#/site/${siteId}/settings`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#s-name');
  await shot(page, '19-settings', true);
  await page.$eval('#s-name', (e) => { e.value = ''; });
  await page.type('#s-name', "Kofi's Kente Shop Ltd");
  await page.$eval('#s-domains', (e) => { e.value = ''; });
  await page.type('#s-domains', 'localhost, *.kofiskente.com');
  await page.click('#save-details');
  await page.waitForFunction(() => document.body.innerText.includes('Saved.'));
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('#s-name');
  ok((await page.$eval('#s-name', (e) => e.value)) === "Kofi's Kente Shop Ltd" && (await page.$eval('#s-domains', (e) => e.value)) === 'localhost, *.kofiskente.com', 'name and domains edited in Settings and persisted');

  // pause: the widget disappears for visitors
  await page.click('#toggle-pause');
  await page.waitForSelector('#resume');
  ok((await page.$eval('h1', (e) => e.parentElement.innerText)).includes('Paused'), 'site header shows the Paused badge with a Resume button');
  await shot(page, '20-paused-header');
  const cfg = await fetch(`${APP}/api/w/${key}`);
  ok(cfg.status === 410, 'paused: config endpoint answers 410');
  const ctx3 = await browser.createBrowserContext();
  const paused = await ctx3.newPage();
  await paused.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await sleep(500);
  ok(!(await paused.evaluate(() => !!document.querySelector('[data-feedback-widget]'))), 'paused: the customer site shows no button at all');
  await paused.close();
  await page.goto(APP + '/app', { waitUntil: 'networkidle0' });
  await page.waitForSelector('a.site');
  ok((await page.$eval('a.site', (e) => e.innerText)).includes('Paused'), 'paused badge shows in the sites list');
  await shot(page, '21-sites-list-paused');
  await page.goto(`${APP}/app#/site/${siteId}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#resume');
  await page.click('#resume');
  await page.waitForFunction(() => !document.querySelector('#resume'));
  ok((await fetch(`${APP}/api/w/${key}`)).status === 200, 'resume: config works again');

  // integrations: a webhook to a local capture server (test mode only)
  process.env.FEEDBACK_ALLOW_LOCAL = '1';
  const { createServer } = await import('node:http');
  const { createHmac } = await import('node:crypto');
  const got = [];
  const cap = createServer((rq, rs) => { let b = ''; rq.on('data', (d) => (b += d)); rq.on('end', () => { got.push({ h: rq.headers, b }); rs.writeHead(200); rs.end('ok'); }); });
  await new Promise((r) => cap.listen(3300, '127.0.0.1', r));
  await page.goto(`${APP}/app#/site/${siteId}/integrations`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#i-url');
  await page.select('#i-kind', 'slack');
  await page.type('#i-url', 'http://example.com/nope');
  await page.click('form button[type=submit]');
  await page.waitForFunction(() => document.querySelector('.err')?.textContent.length > 0);
  ok((await page.$eval('.err', (e) => e.textContent)).length > 5, 'a Slack URL that is not hooks.slack.com is refused with a message');
  await page.select('#i-kind', 'webhook');
  await page.$eval('#i-url', (e) => { e.value = ''; });
  await page.type('#i-url', 'http://localhost:3300/hook');
  await page.click('form button[type=submit]');
  await page.waitForSelector('#secret-value');
  const secret = await page.$eval('#secret-value', (e) => e.firstChild.textContent);
  ok(/^whsec_/.test(secret), 'webhook added; signing secret shown once');
  await page.waitForSelector('.integ');
  ok(!(await page.$eval('.integ', (e) => e.innerText)).includes('/hook'), 'the saved URL is masked in the list');
  await shot(page, '22-integrations-added', true);
  await page.click('.integ .btn.small');   // Send test
  await page.waitForFunction(() => document.querySelector('.integ .status.ok'));
  ok(got.at(-1)?.h['x-feedback-event'] === 'feedback.test', 'Send test reached the capture server');
  // a real submission from the customer site (its domain is allowed again)
  const live = await (await browser.createBrowserContext()).newPage();
  await live.setViewport({ width: 1000, height: 700 });
  await live.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await live.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await live.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(1700);
  await live.evaluate(() => { const r = document.querySelector('[data-feedback-widget]').shadowRoot; r.querySelector('.rb[data-v="5"]').click(); r.querySelector('#m').value = 'Webhook please'; r.querySelector('.go').click(); });
  await live.waitForFunction(() => !document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.ok').hidden);
  await sleep(300);
  const real = got.find((g) => g.h['x-feedback-event'] === 'feedback.created');
  ok(real && real.h['x-feedback-signature'] === 'sha256=' + createHmac('sha256', secret).update(real.b).digest('hex') && JSON.parse(real.b).feedback.message === 'Webhook please', 'new feedback was POSTed to the webhook with a valid signature');
  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('.integ .status');
  ok((await page.$eval('.integ .status', (e) => e.innerText)).startsWith('Last delivery ok'), 'last delivery status shows ok with a time');
  await shot(page, '23-integrations-delivered', true);
  await page.click('.integ .switch input');
  await sleep(400);
  ok((await page.$eval('.integ', (e) => e.className)).includes('off'), 'integration can be switched off');
  await new Promise((r) => cap.close(r));
  delete process.env.FEEDBACK_ALLOW_LOCAL;

  // delete the site: confirm by typing the name
  await page.goto(`${APP}/app#/site/${siteId}/settings`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#s-confirm');
  ok(await page.$eval('#delete-site', (e) => e.disabled), 'delete button is disabled until the name is typed');
  await page.type('#s-confirm', 'wrong name');
  ok(await page.$eval('#delete-site', (e) => e.disabled), '...and stays disabled for a wrong name');
  await page.$eval('#s-confirm', (e) => { e.value = ''; });
  await page.type('#s-confirm', "Kofi's Kente Shop Ltd");
  await shot(page, '24-danger-zone', true);
  await page.click('#delete-site');
  await page.waitForFunction(() => location.hash === '#/');
  await page.waitForFunction(() => document.body.innerText.includes('Add your first site'));
  ok((await fetch(`${APP}/api/w/${key}`)).status === 404, 'site deleted: back to the list, the embed key is dead');

  // 9. sign out
  console.log('     signing out');
  await page.click('#logout');
  await page.waitForFunction(() => document.body.innerText.includes('Sign in'));
  ok(true, 'sign out returns to the sign-in page');
} catch (e) {
  console.error('E2E ERROR', e); process.exitCode = 1;
} finally {
  await browser.close();
  await dev.close();
}
console.log(fails || process.exitCode ? 'E2E had failures' : 'E2E all passed');
process.exit(process.exitCode || 0);
