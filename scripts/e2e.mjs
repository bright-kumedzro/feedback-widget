// End-to-end: real Chrome against the dev server (in-memory DB, logged mail) and a separate-origin "customer site".
// node scripts/e2e.mjs   -> screenshots in out/shots
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { startDev } from './dev.mjs';

const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const SHOTS = new URL('../out/shots/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(SHOTS, { recursive: true });

const PORT = +process.env.E2E_PORT || 3100;   // E2E_PORT=3400 npm run e2e moves the app, test site (+100) and webhook catcher (+200)
const dev = await startDev({ quiet: true, port: PORT, sitePort: PORT + 100 });
const APP = 'http://localhost:' + PORT, SITE = 'http://localhost:' + (PORT + 100);
let fails = 0;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) { fails++; process.exitCode = 1; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
// headless Chrome defaults to a light system theme; the pre-existing checks were written against the dark UI, so every page starts as a dark-system visitor (the theme section below overrides this explicitly)
const darkPage = (np) => async (...a) => { const p = await np(...a); await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]); return p; };
browser.newPage = darkPage(browser.newPage.bind(browser));
const cbc = browser.createBrowserContext.bind(browser);
browser.createBrowserContext = async (...a) => { const c = await cbc(...a); c.newPage = darkPage(c.newPage.bind(c)); return c; };
const shot2 = async (page, name) => { await page.screenshot({ path: SHOTS + 'theme/' + name + '.png' }); };
const shot = async (page, name, fullPage = false) => { await page.screenshot({ path: SHOTS + name + '.png', fullPage }); console.log('     shot', name); };
const dialogs = [];
const shadow = (pg) => (fn, ...a) => pg.evaluate(`(${fn})(document.querySelector('[data-feedback-widget]').shadowRoot, ...${JSON.stringify(a)})`);
const clickText = (pg, sel, text) => pg.evaluate((s, t) => { const b = [...document.querySelectorAll(s)].find((x) => x.textContent.trim() === t); b.click(); }, sel, text);

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 860 });
  page.on('dialog', async (d) => { dialogs.push(d.type() + ': ' + d.message()); await d.dismiss().catch(() => {}); });
  page.on('pageerror', (e) => { console.log('pageerror', e.message); fails++; });

  // 1. landing: demo widget, scripted hero, reduced motion
  await page.goto(APP + '/', { waitUntil: 'networkidle0' });
  await page.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await shot(page, '01-landing');
  ok(await page.$eval('.site-foot', (e) => e.textContent.includes('Illustrations by Storyset') && !!e.querySelector('a[href="https://storyset.com"]') && !!e.querySelector('a[href="https://www.brightkumedzro.com"]')), 'landing footer links to the portfolio and credits Storyset');
  await page.evaluate(() => document.getElementById('demo').scrollIntoView({ block: 'center' }));
  await sleep(14000);
  const played = await page.evaluate(() => [...document.getElementById('demo').classList].filter((c) => c.startsWith('s-')));
  ok(played.includes('s-open'), 'hero animation is playing by itself: ' + played.join(' '));
  const rm = await browser.newPage();
  await rm.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await rm.goto(APP + '/', { waitUntil: 'networkidle0' });
  ok(await rm.$eval('#demo', (e) => ['s-open', 's-sent', 's-inbox', 's-notif', 's-mail'].every((c) => e.classList.contains(c))), 'prefers-reduced-motion: the hero shows its end state, no animation');
  await rm.close();

  // 2. sign in with the two-step link
  await page.goto(APP + '/app', { waitUntil: 'networkidle0' });
  await page.type('#email', 'bright@example.com');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => document.body.innerText.includes('Check your email'));
  const mail = (await (await fetch(APP + '/__dev/mail')).json()).at(-1);
  ok(mail.to === 'bright@example.com' && mail.from.includes('no-reply@'), 'sign-in email sent from the no-reply address');
  const link = /https?:\/\/\S+signin\?token=[\w-]+/.exec(mail.text)[0];
  const token = link.split('token=')[1];
  await fetch(link); await fetch(`${APP}/api/auth/verify?token=${token}`, { redirect: 'manual' });
  await page.goto(link, { waitUntil: 'networkidle0' });
  await page.click('#go');
  await page.waitForFunction(() => location.pathname === '/app');
  ok(true, 'the Sign in button consumes the token (it survived the prefetches)');
  const sc = (await page.cookies()).find((c) => c.name === '__Host-fb_session');
  ok(sc?.httpOnly && sc.sameSite === 'Lax', 'session cookie is HttpOnly + SameSite=Lax');
  const reuse = await fetch(APP + '/api/auth/verify', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: APP }, body: JSON.stringify({ token }) });
  ok(reuse.status === 400, 'reusing the link is refused');
  const p2 = await (await browser.createBrowserContext()).newPage();
  await p2.goto(APP + '/app?error=link', { waitUntil: 'networkidle0' });
  ok((await p2.evaluate(() => document.body.innerText)).includes('That link has run out') && await p2.$eval('img[src="/illus/link-expired.svg"]', (i) => i.alt === '' && i.loading === 'lazy'), 'expired link shows a friendly message with its illustration slot (decorative, lazy)');
  await p2.close();

  // 3. empty overview, add a site
  await page.waitForSelector('#empty-sites');
  ok(await page.$eval('img[src="/illus/no-sites.svg"]', (i) => i.alt === '' && i.loading === 'lazy'), 'empty state uses the illustration slot');
  await page.waitForFunction(() => document.querySelector('img[src="/illus/no-sites.svg"]').complete);
  ok(await page.$eval('img[src="/illus/no-sites.svg"]', (i) => i.naturalWidth > 0), '...and the file ships with the project (no hotlinking)');
  await shot(page, '02-overview-empty');
  ok(!(await page.$('#addform, #checklist, .scard')), 'empty overview: no inline form, no checklist, no cards; one button');
  // 3b. the focused add-site dialog: Esc and Cancel leave without creating anything; focus goes back to the trigger
  await page.click('#add-btn'); await page.waitForSelector('.addm');
  ok((await page.evaluate(() => location.hash)) === '#/new' && await page.evaluate(() => document.activeElement.id === 'sname') && await page.$eval('#app', (e) => e.inert), 'Add site opens a dialog at #/new: name focused, the page behind is inert');
  ok(await page.$eval('.addm details.more', (d) => !d.open) && await page.$eval('.addm', (m) => m.innerText.includes('Web address') && m.innerText.toLowerCase().includes('1 add') && m.innerText.includes('Continue')), 'step 1: name + web address, "More options" closed by default');
  await shot(page, '02b-add-step1');
  await page.keyboard.press('Escape'); await sleep(300);
  ok(!(await page.$('.addm')) && (await page.evaluate(() => location.hash)) === '#/' && await page.evaluate(() => document.activeElement.id === 'add-btn') && !(await page.$eval('#app', (e) => e.inert)), 'Esc closes it, returns to the overview and gives focus back to the button');
  await page.click('#add-btn'); await page.waitForSelector('.addm');
  for (let n = 0; n < 12; n++) { await page.keyboard.press('Tab'); if (!(await page.evaluate(() => !!document.activeElement.closest('.addm')))) break; }
  ok(await page.evaluate(() => !!document.activeElement.closest('.addm')), 'focus is trapped inside the dialog');
  await page.click('#addm-cancel'); await sleep(300);
  ok(!(await page.$('.addm')) && (await page.evaluate(async () => (await (await fetch('/api/owner/sites', { credentials: 'same-origin' })).json()).sites.length)) === 0, 'Cancel closes it and leaves no half-created site behind');
  await page.goto(APP + '/app#/new', { waitUntil: 'networkidle0' }); await page.waitForSelector('.addm');
  ok(await page.$('#empty-sites') !== null, 'the #/new URL opens the dialog over the overview');
  // validation: plain inline errors
  await page.click('.addm button[type=submit]');
  ok((await page.$eval('.addm .err', (e) => e.textContent)).includes('name'), 'empty name: a plain inline error');
  await page.type('#sname', "Kofi's Kente Shop");
  await page.type('#sweb', 'not a web address'); await page.click('.addm button[type=submit]');
  ok((await page.$eval('.addm .err', (e) => e.textContent)).includes('web address'), 'a bad web address: a plain inline error');
  await page.$eval('#sweb', (e) => { e.value = ''; });
  await page.type('#sweb', SITE + '/shop?x=1#top');
  await page.click('.addm button[type=submit]');
  await page.waitForSelector('.addm .code');
  const snippet = await page.$eval('.addm .code', (e) => e.firstChild.textContent);
  const key = /data-site="([\w-]+)"/.exec(snippet)[1];
  ok(key.length === 16 && (await page.$eval('.addm', (m) => m.innerText.includes('Paste this just before </body>') && m.innerText.toLowerCase().includes('2 install'))), 'step 2: one snippet (16-char key), the instruction and the step indicator');
  const created = await page.evaluate(async () => (await (await fetch('/api/owner/sites', { credentials: 'same-origin' })).json()).sites);
  ok(created.length === 1 && created[0].domains.join() === 'localhost' && created[0].public_key === key, 'a pasted full URL was reduced to its hostname');
  ok(await page.$eval('#install-status', (e) => e.innerText.includes('Waiting for your site')), 'live status starts at "Waiting for your site…"');
  await shot(page, '02c-add-step2');
  await fetch(`${APP}/api/w/${key}`);   // the widget loads on the customer's site for the first time
  await page.waitForFunction(() => document.querySelector('#install-status')?.innerText.includes('Connected'), { timeout: 9000 });
  ok(true, 'the status ticks itself to "Connected" when the widget first loads');
  await shot(page, '02d-add-connected');
  await page.click('#addm-done');
  await page.waitForFunction(() => /^#\/site\/[0-9a-f-]{36}$/.test(location.hash) && document.querySelector('.shead'));
  const siteId = (await page.evaluate(() => location.hash)).split('/')[2];
  ok(!(await page.$('.addm')) && await page.$eval('.side', (s) => s.innerText.includes("Kofi's Kente Shop")), 'Done lands on the new site; the sidebar lists it');
  await page.goto(`${APP}/app#/site/${siteId}/widget`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.pv iframe');
  await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('[data-feedback-widget]'));
  await sleep(500);
  await shot(page, '03-widget-tab', true);

  // 4. customise: swatch, label, corner, icon, mode, radius; preview follows; save bar
  ok(!(await page.$eval('#savebar', (e) => e.classList.contains('show'))), 'no "Unsaved changes" bar until something changes');
  await page.click('.swatches button[data-color="#7c3aed"]');
  await page.$eval('#c-label', (e) => { e.value = ''; });
  await page.type('#c-label', 'Tell us');
  await page.$eval('.corners', (e) => e.scrollIntoView({ block: 'center' })); await page.click('.corners button[data-v="bottom-left"]'); await page.waitForFunction(() => document.querySelector('.corners button[data-v="bottom-left"]').getAttribute('aria-pressed') === 'true');
  await page.click('.choice[data-v="smile"]');
  await clickText(page, '.wgrid .seg button', 'Dark');
  await page.$eval('#c-radius', (e) => { e.value = 22; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await sleep(400);
  const frame = page.frames().find((f) => f.url().includes('/app/preview'));
  const prev = await frame.evaluate(() => { const sr = document.querySelector('[data-feedback-widget]').shadowRoot, w = sr.querySelector('.w'); return { label: sr.querySelector('.lb').textContent, cls: w.className, color: w.style.getPropertyValue('--c'), badge: !sr.querySelector('.b').hidden, r: w.style.getPropertyValue('--r') }; });
  ok(prev.label === 'Tell us' && prev.cls.includes('bl') && prev.cls.includes('d') && prev.color === '#7c3aed' && prev.r === '22px', 'live preview follows unsaved edits: ' + JSON.stringify(prev));
  ok(prev.badge, 'preview shows the badge on the free plan');
  ok(await page.$eval('#savebar', (e) => e.classList.contains('show')), 'the sticky "Unsaved changes" bar appears');
  await clickText(page, '.pv .seg[aria-label="Preview device"] button', 'Mobile');
  await clickText(page, '.pv .seg[aria-label="Preview page"] button', 'Dark page');
  await sleep(500);
  ok(await page.$eval('.pv .frame', (e) => e.classList.contains('mobile')) && await frame.evaluate(() => document.body.classList.contains('dark')), 'preview toggles: mobile width and dark host page');
  await shot(page, '04-customise-preview');
  await page.click('#discard'); await sleep(400);
  ok((await page.$eval('#c-label', (e) => e.value)) === 'Feedback' && !(await page.$eval('#savebar', (e) => e.classList.contains('show'))), 'Discard restores the saved theme and hides the bar');
  await page.click('.swatches button[data-color="#7c3aed"]');
  await page.$eval('#c-label', (e) => { e.value = ''; });
  await page.type('#c-label', 'Tell us');
  await page.$eval('.corners', (e) => e.scrollIntoView({ block: 'center' })); await page.click('.corners button[data-v="bottom-left"]'); await page.waitForFunction(() => document.querySelector('.corners button[data-v="bottom-left"]').getAttribute('aria-pressed') === 'true');
  await page.click('.choice[data-v="smile"]');
  await clickText(page, '.wgrid .seg button', 'Dark');
  await page.click('#save-theme');
  await page.waitForFunction(() => document.querySelector('.toast')?.innerText.includes('Saved'));
  ok(!(await page.$eval('#savebar', (e) => e.classList.contains('show'))), 'saved: the bar hides again');
  // a hostile theme straight at the API is refused
  const evil = await page.evaluate(async (id) => (await fetch(`/api/owner/sites/${id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: { color: 'red;}body{display:none', font: 'x";}' } }) })).status, siteId);
  ok(evil === 400, 'CSS-injection theme values are refused by the API');

  // 5. the customer's site (separate origin): desktop
  const ctx = await browser.createBrowserContext();
  const cust = await ctx.newPage();
  await cust.setViewport({ width: 1280, height: 800 });
  await cust.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await cust.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  const sr = shadow(cust);
  const custTheme = await sr((r) => ({ lb: r.querySelector('.lb').textContent, cls: r.querySelector('.w').className }));
  ok(custTheme.lb === 'Tell us' && custTheme.cls.includes('bl'), 'customer site gets the saved theme: ' + JSON.stringify(custTheme));
  await shot(cust, '05-customer-launcher');
  await cust.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(300);
  ok(await sr((r) => { const b = r.querySelector('.b'); return !r.querySelector('.p').hidden && b.textContent === 'Feedback by Bright Kumedzro' && b.href === 'https://www.brightkumedzro.com/?ref=feedback-badge' && b.rel === 'noopener' && b.target === '_blank'; }), 'panel opens; badge links to the portfolio in a new tab with rel=noopener');
  ok(await sr((r) => r.querySelector('.go').disabled), 'Send is disabled until there is a rating or a message');
  ok(await sr((r) => r.activeElement?.classList.contains('ti')), 'focus moves into the panel, onto its heading (no face looks pre-picked)');
  await cust.keyboard.press('Tab');
  ok(await sr((r) => r.activeElement?.classList.contains('rb')), 'Tab from the heading reaches the faces');
  await cust.keyboard.press('ArrowRight'); await cust.keyboard.press('ArrowRight'); await cust.keyboard.press('ArrowRight'); await cust.keyboard.press('ArrowRight');
  ok(await sr((r) => r.querySelector('.rb[aria-checked=true]')?.getAttribute('aria-label') === 'Great' && r.querySelector('.wd').textContent === 'Great' && !r.querySelector('.go').disabled), 'arrow keys pick a face, its word shows under it and Send enables');
  await cust.keyboard.down('Shift'); await cust.keyboard.press('Tab'); await cust.keyboard.press('Tab'); await cust.keyboard.up('Shift');
  ok(await sr((r) => r.querySelector('.p').contains(r.activeElement)), 'focus stays inside the panel when tabbing backwards');
  await cust.keyboard.press('Escape');
  ok(await sr((r) => r.querySelector('.p').hidden && r.activeElement === r.querySelector('.l')), 'Esc closes and returns focus to the button');
  await cust.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(1700);
  await sr((r) => r.querySelector('.rb[data-v="5"]').click());
  await sr((r) => r.querySelector('#m').focus());
  await cust.keyboard.type('Love the kente stole. Checkout was slow on MTN data though. <img src=x onerror=alert(1)>');
  await sr((r) => r.querySelector('#e').focus());
  await cust.keyboard.type('ama@example.com');
  await sr((r) => { const t = r.querySelector('#m'); t.value = 'x'.repeat(1850); t.dispatchEvent(new Event('input')); });
  ok(await sr((r) => r.querySelector('.ct').textContent === '1850 / 2000'), 'the character counter appears near the limit');
  await sr((r) => { const t = r.querySelector('#m'); t.value = 'Love the kente stole. Checkout was slow on MTN data though. <img src=x onerror=alert(1)>'; t.dispatchEvent(new Event('input')); });
  await shot(cust, '06-customer-form');
  await sr((r) => r.querySelector('.go').click());
  await sr((r) => new Promise((res) => { const i = setInterval(() => { if (!r.querySelector('.ok').hidden) { clearInterval(i); res(); } }, 50); }));
  await sleep(300);
  await shot(cust, '07-customer-success');
  ok(await sr((r) => (t => t.includes('Thanks!') && t.includes("Kofi's Kente Shop will read this."))(r.querySelector('.ok').innerText) && !!r.querySelector('.ck') && r.querySelectorAll('.pt').length > 0), 'success state: animated check, confetti, "Thanks! <site name> will read this."');
  const alertMail = (await (await fetch(APP + '/__dev/mail')).json()).at(-1);
  ok(alertMail.subject.includes("Kofi's Kente Shop") && alertMail.html.includes('&lt;img') && alertMail.replyTo === 'ama@example.com' && alertMail.html.includes('href="https://www.brightkumedzro.com"'), 'alert email: content escaped, reply-to is the visitor, footer links to the portfolio');
  await sleep(4400);
  ok(await sr((r) => r.querySelector('.p').hidden), 'the success panel closes itself after a few seconds');

  // 6. mobile 390 and 320
  const mob = await ctx.newPage();
  await mob.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await mob.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  await mob.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await mob.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  const msr = shadow(mob);
  await msr((r) => r.querySelector('.l').click());
  await sleep(1700);
  const box = await msr((r) => { const b = r.querySelector('.p').getBoundingClientRect(); return { l: b.left, r: innerWidth - b.right, bottom: innerHeight - b.bottom }; });
  ok(box.l === 0 && box.r === 0 && box.bottom === 0, 'at 390 px the panel is a full-width bottom sheet');
  await msr((r) => r.querySelector('.rb[data-v="2"]').click());
  await msr((r) => { const t = r.querySelector('#m'); t.value = 'Button is small on my phone'; t.dispatchEvent(new Event('input')); });
  await shot(mob, '08-mobile-390-form');
  await msr((r) => r.querySelector('.go').click());
  await mob.waitForFunction(() => !document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.ok').hidden);
  const m320 = await ctx.newPage();
  await m320.setViewport({ width: 320, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await m320.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await m320.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await m320.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(500);
  const over = await m320.evaluate(() => { const p = document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.p'); return { sw: p.scrollWidth, cw: p.clientWidth, doc: document.documentElement.scrollWidth }; });
  ok(over.sw <= over.cw && over.doc <= 320, 'at 320 px nothing overflows horizontally');
  await shot(m320, '09-mobile-320');

  // 6b. host-page CSS custom properties: --feedback-offset lifts the launcher and panel, --feedback-launcher hides the launcher
  const hp = await (await browser.createBrowserContext()).newPage();
  await hp.setViewport({ width: 1000, height: 700 });
  await hp.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await hp.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  const geo = () => hp.evaluate(() => { const r = document.querySelector('[data-feedback-widget]').shadowRoot, l = r.querySelector('.l'), p = r.querySelector('.p'); return { gap: innerHeight - l.getBoundingClientRect().bottom, vis: getComputedStyle(l).visibility, pgap: p.hidden ? null : innerHeight - p.getBoundingClientRect().bottom }; });
  const base = await geo();
  await hp.evaluate(() => document.documentElement.style.setProperty('--feedback-offset', '56px')); await sleep(100);
  const lifted = await geo();
  ok(Math.abs(lifted.gap - base.gap - 56) < 1, '--feedback-offset: 56px lifts the launcher by 56px (' + base.gap + ' -> ' + lifted.gap + ')');
  await hp.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click()); await sleep(1700);
  const open = await geo();
  ok(open.pgap !== null && open.pgap >= 76 + 56 - 1, '...and lifts the open panel above it too (panel gap ' + open.pgap + ')');
  await hp.keyboard.press('Escape');
  await hp.evaluate(() => { document.documentElement.style.removeProperty('--feedback-offset'); document.documentElement.style.setProperty('--feedback-launcher', 'hidden'); }); await sleep(100);
  ok((await geo()).vis === 'hidden' && base.vis === 'visible', '--feedback-launcher: hidden hides the launcher');
  await hp.evaluate(() => document.documentElement.style.removeProperty('--feedback-launcher')); await sleep(100);
  ok((await geo()).vis === 'visible' && Math.abs((await geo()).gap - base.gap) < 1, 'removing both properties restores the launcher where it was');
  await hp.setViewport({ width: 390, height: 780, isMobile: true, hasTouch: true }); await sleep(200);
  await hp.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click()); await sleep(1700);
  ok((await geo()).vis === 'hidden', 'on a phone, the open panel hides the launcher (bottom sheet)');
  await hp.close();

  // 7. inbox
  await page.goto(`${APP}/app#/site/${siteId}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.fbrow');
  await sleep(300);
  const rows = await page.$$eval('.fbrow', (els) => els.map((e) => ({ text: e.innerText, done: e.classList.contains('done') })));
  ok(rows.length === 2 && rows[0].text.includes('Button is small'), 'inbox lists both items, newest first');
  ok(await page.$$eval('.fbrow img', (e) => e.length) === 0 && dialogs.length === 0, 'hostile <img onerror> in a message is shown as text, not run');
  ok(rows.some((r) => r.text.includes('mobile') && r.text.includes('Safari')) && rows.some((r) => r.text.includes('desktop')), 'device and browser shown on each row');
  ok(await page.$$eval('.day', (e) => e[0].textContent === 'Today'), 'grouped by day, starting with Today');
  await shot(page, '10-inbox');
  // hover actions: mark done
  await page.hover('.fbrow');
  await page.click('.fbrow .acts button[aria-label="Mark as done"]');
  await page.waitForSelector('.fbrow.done');
  ok(true, 'mark done from the hover action');
  await page.click('.chip[data-status="new"]'); await sleep(500);
  ok((await page.$$('.fbrow')).length === 1, 'filter chip New hides the done one');
  await page.click('.chip[data-status=""]'); await sleep(400);
  await page.click('.chip[data-rating="5"]'); await sleep(500);
  ok((await page.$$('.fbrow')).length === 1, 'rating chip filters to Love it');
  await page.click('.chip[data-rating="5"]'); await sleep(400);
  await page.type('#search', 'kente'); await sleep(700);
  ok((await page.$$('.fbrow')).length === 1, 'search finds the kente message');
  await page.$eval('#search', (e) => { e.value = ''; }); await page.type('#search', 'zzzz'); await sleep(700);
  ok(await page.$eval('#empty', (e) => e.innerText.includes('Nothing matches')) && await page.$eval('#empty img', (i) => i.getAttribute('src') === '/illus/no-results.svg'), 'no results: friendly state with its illustration slot');
  await page.$eval('#search', (e) => { e.value = ''; e.dispatchEvent(new Event('input')); }); await sleep(600);
  // drawer
  await page.evaluate(() => [...document.querySelectorAll('.fbrow')].find((r) => r.textContent.includes('kente')).querySelector('.msg').click()); await page.waitForSelector('.drawer');
  ok(await page.$eval('#drawer-msg', (e) => e.textContent.length > 10) && (await page.$eval('#drawer-reply', (a) => a.getAttribute('href'))).startsWith('mailto:'), 'clicking a row opens the drawer with the full message and a mailto reply');
  await shot(page, '11-drawer');
  await page.keyboard.press('Escape'); await sleep(300);
  ok(!(await page.$('.drawer')), 'Esc closes the drawer');
  // keyboard
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('j'); await sleep(200);
  ok(await page.$eval('.fbrow.focus', () => true).catch(() => false), 'j moves the focus to a row');
  await page.keyboard.press('?'); await page.waitForSelector('.modal');
  ok(await page.$eval('.modal', (m) => m.innerText.includes('Mark done')), '? shows the shortcut help');
  await page.keyboard.press('Escape');
  // delete with undo
  const before = (await page.$$('.fbrow')).length;
  await page.hover('.fbrow');
  await page.click('.fbrow .acts button[aria-label="Delete"]');
  await sleep(200);
  ok((await page.$$('.fbrow')).length === before - 1 && await page.$eval('.toast', (t) => t.innerText.includes('Undo')), 'delete removes the row and offers Undo (no confirm dialog)');
  await page.click('.toast button'); await sleep(300);
  ok((await page.$$('.fbrow')).length === before, 'Undo brings it back');
  await page.hover('.fbrow');
  await page.click('.fbrow .acts button[aria-label="Delete"]');
  await sleep(6800);
  const left = await page.evaluate(async (id) => (await (await fetch(`/api/owner/sites/${id}/feedback`, { credentials: 'same-origin' })).json()).items.length, siteId);
  ok(left === before - 1, 'after the undo window the delete is committed on the server');
  // bulk
  const cust2 = await ctx.newPage(); await cust2.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('.fbrow');
  const csv = await page.evaluate(async () => (await fetch(document.querySelector('#export').href, { credentials: 'same-origin' })).text());
  ok(csv.startsWith('"id"') && csv.includes('Button is small') || csv.includes('Checkout was slow'), 'CSV export works');
  await page.$$eval('.fbrow .chk input', (i) => i.forEach((x) => x.click())); await sleep(200);
  ok(await page.$eval('#bulk', (b) => b.innerText.includes('selected')), 'selecting rows shows the bulk bar');
  await page.click('#bulk-done'); await sleep(600);
  ok((await page.$$('.fbrow.new')).length === 0, 'bulk mark done');
  await cust2.close();

  // 8. overview with data; onboarding checklist ticks itself
  await page.goto(APP + '/app#/', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.scard');
  ok(await page.$eval('.scard', (c) => c.innerText.includes('Live') && c.querySelectorAll('svg.bars rect').length === 30 && c.querySelector('.face')), 'site card: status, 30-day bars, rating face, latest message');
  await shot(page, '12-overview');
  ok(!(await page.$('#addform, #checklist')), 'overview with sites: no inline form and no setup checklist');
  await page.goto(APP + '/app#/new', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.addm');
  await page.type('#sname', 'Second site'); await page.click('.addm button[type=submit]');
  await page.waitForSelector('.addm .code');
  const key2 = (/data-site="([\w-]+)"/.exec(await page.$eval('.addm .code', (e) => e.firstChild.textContent)))[1];
  await page.click('#addm-done');
  await page.waitForFunction(() => /^#\/site\/[0-9a-f-]{36}$/.test(location.hash));
  const id2 = (await page.evaluate(() => location.hash)).split('/')[2];
  await page.goto(`${APP}/app#/site/${id2}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#checklist');
  ok(await page.$eval('#checklist', (c) => c.querySelectorAll('.it.done').length === 1), 'checklist: only "Add your site" is ticked at first');
  ok(await page.$eval('#empty img', (i) => i.getAttribute('src') === '/illus/no-feedback.svg' && i.alt === ''), 'empty inbox shows its illustration slot and how to test');
  await shot(page, '13-onboarding');
  await fetch(`${APP}/api/w/${key2}`);   // the widget loading on the site for the first time
  await page.waitForFunction(() => document.querySelectorAll('#checklist .it.done').length === 2, { timeout: 9000 });
  ok(true, 'checklist ticks "Install the snippet" by itself after the widget loads');

  // 9. pause / resume from Settings
  await page.goto(`${APP}/app#/site/${siteId}/settings`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#s-name');
  await page.$eval('#s-name', (e) => { e.value = ''; }); await page.type('#s-name', "Kofi's Kente Shop Ltd");
  await page.$eval('#s-domains', (e) => { e.value = ''; }); await page.type('#s-domains', 'localhost, *.kofiskente.com');
  await page.click('#save-details');
  await page.waitForFunction(() => document.body.innerText.includes('Saved.'));
  await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#s-name');
  ok((await page.$eval('#s-name', (e) => e.value)) === "Kofi's Kente Shop Ltd" && (await page.$eval('#s-domains', (e) => e.value)) === 'localhost, *.kofiskente.com', 'name and domains edited and persisted');
  await shot(page, '14-settings', true);
  await page.click('#toggle-pause'); await page.waitForSelector('#resume');
  ok(await page.$eval('.shead', (e) => e.innerText.includes('Paused')) && await page.$eval('.pausebar img', (i) => i.getAttribute('src') === '/illus/paused.svg'), 'paused: badge in the header, Resume button and the paused illustration slot');
  ok((await fetch(`${APP}/api/w/${key}`)).status === 410, 'paused: config answers 410');
  const pctx = await browser.createBrowserContext(); const paused = await pctx.newPage();
  await paused.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' }); await sleep(500);
  ok(!(await paused.evaluate(() => !!document.querySelector('[data-feedback-widget]'))), 'paused: no button on the customer site');
  await paused.close();
  await page.goto(APP + '/app#/', { waitUntil: 'networkidle0' }); await page.waitForSelector('.scard');
  ok(await page.$eval('.side', (s) => !!s.querySelector('.pdot')) && await page.$eval('.scard', (c) => c.innerText.includes('Paused')), 'paused dot in the sidebar and status on the card');
  await page.goto(`${APP}/app#/site/${siteId}`, { waitUntil: 'networkidle0' }); await page.waitForSelector('#resume'); await page.click('#resume');
  await page.waitForFunction(() => !document.querySelector('#resume'));
  ok((await fetch(`${APP}/api/w/${key}`)).status === 200, 'resume: config works again');

  // 10. integrations
  process.env.FEEDBACK_ALLOW_LOCAL = '1';
  const got = [];
  const cap = createServer((rq, rs) => { let b = ''; rq.on('data', (d) => (b += d)); rq.on('end', () => { got.push({ h: rq.headers, b }); rs.writeHead(200); rs.end('ok'); }); });
  await new Promise((r) => cap.listen(PORT + 200, '127.0.0.1', r));
  await page.goto(`${APP}/app#/site/${siteId}/integrations`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#card-slack');
  ok(await page.$eval('#card-whatsapp', (c) => c.innerText.includes('Coming soon')), 'WhatsApp is a "coming soon" card');
  await page.type('#card-slack .i-url', 'http://example.com/nope'); await page.click('#card-slack button[type=submit]');
  await page.waitForFunction(() => document.querySelector('#card-slack .err')?.textContent.length > 5);
  ok(true, 'a Slack URL that is not hooks.slack.com is refused with a message');
  await page.type('#card-webhook .i-url', 'http://localhost:' + (PORT + 200) + '/hook'); await page.click('#card-webhook button[type=submit]');
  await page.waitForSelector('#secret-value');
  const secret = await page.$eval('#secret-value', (e) => e.firstChild.textContent);
  ok(/^whsec_/.test(secret), 'webhook connected; signing secret shown once');
  await page.waitForSelector('#card-webhook .integ');
  ok(!(await page.$eval('#card-webhook .integ', (e) => e.innerText)).includes('/hook'), 'the saved URL is masked');
  await shot(page, '15-integrations', true);
  await clickText(page, '#card-webhook .integ .btn', 'Send test');
  await page.waitForFunction(() => document.querySelector('#card-webhook .st.ok'));
  ok(got.at(-1)?.h['x-feedback-event'] === 'feedback.test', 'Send test reached the capture server');
  const live = await (await browser.createBrowserContext()).newPage();
  await live.setViewport({ width: 1000, height: 700 });
  await live.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await live.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await live.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(1700);
  await live.evaluate(() => { const r = document.querySelector('[data-feedback-widget]').shadowRoot; r.querySelector('.rb[data-v="5"]').click(); const t = r.querySelector('#m'); t.value = 'Webhook please'; t.dispatchEvent(new Event('input')); r.querySelector('.go').click(); });
  await live.waitForFunction(() => !document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.ok').hidden);
  await sleep(400);
  const real = got.find((g) => g.h['x-feedback-event'] === 'feedback.created');
  ok(real && (() => { const p = Object.fromEntries(String(real.h['x-feedback-signature']).split(',').map((x) => x.split('='))); return p.v1 === createHmac('sha256', secret).update(p.t + '.' + real.b).digest('hex') && Math.abs(Date.now() / 1000 - p.t) < 60; })() && JSON.parse(real.b).feedback.message === 'Webhook please', 'new feedback was POSTed to the webhook with a valid signature');
  await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#card-webhook .st');
  ok((await page.$eval('#card-webhook .st', (e) => e.innerText)).startsWith('Last delivery ok'), 'last delivery status shows ok with a time');
  await page.click('#alert-toggle'); await page.waitForFunction(() => document.querySelector('.toast')?.innerText.includes('Email alerts off'));
  ok(true, 'email alerts live in Integrations and toggle with a toast');
  // 10b. the shared confirmation dialog (no native pop-ups): New secret and Delete, mouse + keyboard, cancel + confirm
  {
    const open = async (card, label) => { await clickText(page, card + ' .integ .btn', label); await page.waitForSelector('.cfm'); };
    const gone = () => page.waitForFunction(() => !document.querySelector('.cfm') && !document.querySelector('.scrim'));
    const focusOn = (sel) => page.evaluate((s) => document.activeElement === document.querySelector(s), sel);
    const trigText = () => page.evaluate(() => document.activeElement.textContent.trim());
    const WH = '#card-webhook', SL = '#card-slack';
    await page.type(SL + ' .i-url', 'https://hooks.slack.com/services/T000/B000/XXXX'); await page.click(SL + ' button[type=submit]');
    await page.waitForSelector(SL + ' .integ');
    await open(WH, 'New secret');
    ok(await page.$eval('.cfm', (m) => m.getAttribute('role') === 'alertdialog' && m.getAttribute('aria-modal') === 'true' && m.innerText.includes('Make a new signing secret?') && m.innerText.includes('The old one stops working') && m.innerText.includes('Make new secret') && m.innerText.includes('Cancel')) && !(await page.$eval('#cfm-ok', (b) => b.classList.contains('danger'))) && await page.$eval('#app', (e) => e.inert), 'New secret opens the styled dialog (title, consequence, primary + Cancel), page behind inert, not destructive');
    ok(await focusOn('#cfm-cancel'), 'focus starts on Cancel');
    await page.keyboard.press('Tab'); ok(await focusOn('#cfm-ok'), 'Tab moves to the primary button');
    await page.keyboard.press('Tab'); ok(await focusOn('#cfm-cancel'), 'focus is trapped: Tab from the last button wraps to the first');
    await page.keyboard.down('Shift'); await page.keyboard.press('Tab'); await page.keyboard.up('Shift'); ok(await focusOn('#cfm-ok'), '...and Shift+Tab from the first wraps to the last');
    await page.keyboard.press('Escape'); await gone();
    ok(await trigText() === 'New secret' && !(await page.$eval('#app', (e) => e.inert)), 'Esc cancels and returns focus to the trigger');
    await open(WH, 'New secret'); await page.mouse.click(5, 5); await gone();
    ok(await trigText() === 'New secret', 'clicking the backdrop cancels, focus back on the trigger');
    await open(WH, 'New secret'); await page.click('#cfm-cancel'); await gone();
    ok(await trigText() === 'New secret' && !(await page.$(WH + ' .secret')), 'Cancel by mouse: no new secret was made');
    await open(WH, 'New secret'); await page.keyboard.press('Enter'); await gone();
    ok(!(await page.$(WH + ' .secret')), 'Enter on the focused Cancel cancels (the safe default)');
    await open(WH, 'New secret'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter');
    await page.waitForSelector(WH + ' .secret #secret-value');
    ok(await page.$eval('#secret-value', (e, o) => /^whsec_/.test(e.firstChild.textContent) && e.firstChild.textContent !== o, secret), 'confirming by keyboard (Tab, Enter) makes a new signing secret, different from the old one');
    await open(SL, 'Delete');
    ok(await page.$eval('.cfm', (m) => m.innerText.includes('Delete this integration?') && m.innerText.includes('cannot be undone')) && await page.$eval('#cfm-ok', (b) => b.textContent === 'Delete integration' && b.classList.contains('danger')) && await focusOn('#cfm-cancel'), 'Delete opens the dialog with a destructive "Delete integration" button, focus on Cancel');
    await shot(page, '15b-confirm-delete-light');
    await page.keyboard.press('Escape'); await gone();
    ok(await trigText() === 'Delete' && (await page.$$(SL + ' .integ')).length === 1, 'Esc on Delete leaves the integration in place');
    await open(SL, 'Delete'); await page.click('#cfm-cancel'); await gone();
    ok((await page.$$(SL + ' .integ')).length === 1, 'Cancel on Delete leaves the integration in place');
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await open(SL, 'Delete');
    ok(await page.$eval('#cfm-ok', (b) => { const c = getComputedStyle(b); return c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.color !== c.backgroundColor; }) && await page.$eval('.cfm', (m) => getComputedStyle(m).backgroundColor === 'rgb(26, 26, 26)'), 'dark theme: the dialog and the destructive button are styled');
    await shot(page, '15b-confirm-delete-dark');
    await page.click('#cfm-cancel'); await gone();
    await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
    await page.waitForFunction(() => !document.querySelector('.toast'), { timeout: 15000 });
    await page.setViewport({ width: 390, height: 780 });
    await open(SL, 'Delete');
    await sleep(450);   // let the sheet finish sliding in
    ok(await page.$eval('.cfm', (m) => { const r = m.getBoundingClientRect(); return Math.round(r.bottom) === innerHeight && Math.round(r.width) === innerWidth && getComputedStyle(m).borderTopLeftRadius === '20px'; }), 'on a phone the dialog is a bottom sheet, like Add site');
    await shot(page, '15b-confirm-delete-phone');
    await page.click('#cfm-cancel'); await gone();
    await page.setViewport({ width: 1280, height: 860 });
    await open(SL, 'Delete'); await page.click('#cfm-ok'); await gone();
    await page.waitForFunction(() => !document.querySelector('#card-slack .integ'));
    ok(await page.$eval(SL, (c) => c.innerText.includes('Not connected')), 'confirming Delete by mouse removes the integration');
    await page.type(SL + ' .i-url', 'https://hooks.slack.com/services/T000/B000/YYYY'); await page.click(SL + ' button[type=submit]');
    await page.waitForSelector(SL + ' .integ');
    await page.focus(SL + ' .integ .btn.danger'); await page.keyboard.press('Enter'); await page.waitForSelector('.cfm');
    await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await gone();
    await page.waitForFunction(() => !document.querySelector('#card-slack .integ'));
    ok(dialogs.length === 0, 'keyboard path (Enter on Delete, Tab to the primary, Enter) removes it too; no native alert/confirm/prompt ever fired');
  }
  await new Promise((r) => cap.close(r)); delete process.env.FEEDBACK_ALLOW_LOCAL;

  // 11. a site that does not allow the origin: the widget shows its error state
  await page.goto(`${APP}/app#/site/${siteId}/settings`, { waitUntil: 'networkidle0' }); await page.waitForSelector('#s-domains');
  await page.$eval('#s-domains', (e) => { e.value = ''; }); await page.type('#s-domains', 'example.org'); await page.click('#save-details');
  await page.waitForFunction(() => document.body.innerText.includes('Saved.'));
  const bad = await (await browser.createBrowserContext()).newPage();
  await bad.setViewport({ width: 1000, height: 700 });
  await bad.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
  await bad.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await bad.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click());
  await sleep(1700);
  await bad.evaluate(() => { const r = document.querySelector('[data-feedback-widget]').shadowRoot; r.querySelector('.rb[data-v="5"]').click(); r.querySelector('.go').click(); });
  await sleep(800);
  ok(await bad.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.er').textContent.includes('Could not send')), 'origin not on the allow-list: error state with retry');
  await shot(bad, '16-error-state');
  const none = await (await browser.createBrowserContext()).newPage();
  await none.goto(`${SITE}/?key=doesnotexist1234`, { waitUntil: 'networkidle0' }); await sleep(500);
  ok(!(await none.evaluate(() => !!document.querySelector('[data-feedback-widget]'))), 'unknown key: fails quietly, no button');

  // 12. mobile dashboard: top bar with a site switcher
  const md = await browser.newPage();
  await md.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await md.setCookie(...(await page.cookies()));
  await md.goto(`${APP}/app#/site/${siteId}`, { waitUntil: 'networkidle0' }); await md.waitForSelector('#switcher');
  ok(await md.$eval('.side', (e) => getComputedStyle(e).display === 'none') && await md.evaluate(() => document.documentElement.scrollWidth <= 390), 'at 390 px: top bar and site switcher, no sidebar, no horizontal scroll');
  await md.click('#switcher'); await md.waitForSelector('.menu');
  ok(await md.$eval('.menu', (m) => m.innerText.includes('Second site') && m.innerText.includes('Illustrations by Storyset')), 'the site switcher lists sites and carries the attribution');
  await shot(md, '17-mobile-dashboard');
  await md.close();

  // 12b. rate limited (HTTP 429): the dashboard shows the "too many" art and a friendly message, not the generic error
  const rl = await browser.newPage();
  await rl.setCookie(...(await page.cookies()));
  await rl.setRequestInterception(true);
  rl.on('request', (r) => (r.url().endsWith('/api/owner/sites') ? r.respond({ status: 429, contentType: 'application/json', body: '{"error":"rate"}' }) : r.continue()));
  await rl.goto(`${APP}/app#/`, { waitUntil: 'networkidle0' });
  await rl.waitForSelector('img[src="/illus/too-many.svg"]');
  ok((await rl.evaluate(() => document.body.innerText)).includes('Slow down a little') && !(await rl.$('img[src="/illus/error.svg"]')), 'a 429 from the API shows the too-many illustration and "Slow down a little", not the generic error');
  await rl.close();
  const rs = await (await browser.createBrowserContext()).newPage();
  await rs.setRequestInterception(true);
  rs.on('request', (r) => (r.url().endsWith('/api/auth/request') ? r.respond({ status: 429, contentType: 'application/json', body: '{"error":"slow down"}' }) : r.continue()));
  await rs.goto(APP + '/app', { waitUntil: 'networkidle0' });
  await rs.type('#email', 'x@example.com'); await rs.click('button[type=submit]');
  await rs.waitForSelector('#rate-limited img[src="/illus/too-many.svg"]');
  ok((await rs.evaluate(() => document.body.innerText)).includes('Slow down a little'), 'a rate-limited sign-in request shows the too-many state with a way to try again');
  await rs.close();

  // 12c. DOM clobbering: <img name="currentScript"> must not be able to point the widget at another site key
  const clob = await (await browser.createBrowserContext()).newPage();
  const seen = [];
  clob.on('request', (r) => { if (r.url().includes('/api/w/')) seen.push(r.url()); });
  await clob.goto(`${SITE}/?key=${key}&clobber=1`, { waitUntil: 'networkidle0' });
  await sleep(500);
  ok(await clob.evaluate(() => document.currentScript && document.currentScript.tagName === 'IMG'), '(setup) document.currentScript really is clobbered on this page');
  ok(await clob.evaluate(() => !!document.querySelector('[data-feedback-widget]')) && seen.some((u) => u.includes('/api/w/' + key)) && !seen.some((u) => u.includes('clobbered')), 'the widget ignores the clobbered currentScript and still loads for the real site key');
  await clob.close();

  // 12d. unknown static path: 404 status and the not-found page
  const nf = await fetch(APP + '/no/such/page');
  ok(nf.status === 404 && (await nf.text()).includes('This page wandered off'), 'unknown path: HTTP 404 with the not-found page');
  const nfp = await (await browser.createBrowserContext()).newPage();
  await nfp.setViewport({ width: 1280, height: 800 });
  await nfp.goto(APP + '/no/such/page', { waitUntil: 'networkidle0' });
  ok(await nfp.evaluate(async () => { const i = document.querySelector('img[src="/illus/not-found.svg"]'); return !!i && i.alt === '' && i.naturalWidth > 0 && document.querySelector('h1').innerText.includes('This page wandered off') && !!document.querySelector('a[href="/"]') && !!document.querySelector('a[href="/app"]') && !!document.querySelector('a[href="https://www.brightkumedzro.com"]') && !!document.querySelector('a[href="https://storyset.com"]'); }), 'the 404 page renders: illustration, heading, Go home, Open dashboard, portfolio and Storyset links');
  await shot(nfp, '18-not-found');
  await nfp.close();

  // 12e. light and dark themes: screenshots, persistence, first paint, system preference, illustration variants
  const cookies = await page.cookies();
  const TH = SHOTS + 'theme/';
  mkdirSync(TH, { recursive: true });
  const vis = (pg, sel) => pg.$eval(sel, (e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0);
  const themed = async (theme, vp, fn, { system = 'dark', motion = null, signedIn = true, saved = true } = {}) => {
    const ctx2 = await browser.createBrowserContext();
    const pg = await ctx2.newPage();
    await pg.setViewport(vp);
    pg.setDefaultTimeout(60000); pg.setDefaultNavigationTimeout(90000);
    pg.on('pageerror', (e) => { console.log('pageerror', e.message); fails++; });
    await pg.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: system }, ...(motion ? [{ name: 'prefers-reduced-motion', value: motion }] : [])]);
    if (signedIn) await pg.setCookie(...cookies);
    // seed the saved choice once per tab (sessionStorage survives reloads), so reload/navigation checks see the page's own choice
    if (saved) await pg.evaluateOnNewDocument((t) => { try { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('theme', t); sessionStorage.setItem('seeded', '1'); } } catch { /* none */ } }, theme);
    await pg.evaluateOnNewDocument(() => document.addEventListener('DOMContentLoaded', () => { window.__dcl = document.documentElement.getAttribute('data-theme'); }));
    try { return await fn(pg); } finally { await ctx2.close(); }
  };
  const DESK = { width: 1440, height: 900 }, MOB = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
  const noScroll = (pg, label) => pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1).then((v) => ok(v, label + ': no horizontal scroll'));
  const SCREENS = [
    ['landing', '/', async (pg) => { await pg.waitForFunction(() => document.querySelector('[data-feedback-widget]')); await pg.evaluate(() => document.getElementById('demo').scrollIntoView({ block: 'center' })); await sleep(400); }, { motion: 'reduce' }],
    ['dash-overview', '/app#/', (pg) => pg.waitForSelector('.scard')],
    ['dash-inbox', `/app#/site/${siteId}`, (pg) => pg.waitForSelector('.fbrow')],
    ['dash-drawer', `/app#/site/${siteId}`, async (pg) => { await pg.waitForSelector('.fbrow'); await pg.$eval('.fbrow .msg', (e) => e.click()); await pg.waitForSelector('.drawer'); await sleep(400); }],
    ['dash-widget', `/app#/site/${siteId}/widget`, async (pg) => { await pg.waitForSelector('.pv iframe'); await pg.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('[data-feedback-widget]')); await sleep(500); }],
    ['dash-integrations', `/app#/site/${siteId}/integrations`, (pg) => pg.waitForSelector('#card-slack')],
    ['dash-settings', `/app#/site/${siteId}/settings`, (pg) => pg.waitForSelector('#s-name')],
    ['dash-empty', `/app#/site/${id2}`, (pg) => pg.waitForSelector('#empty img')],
    ['dash-error', '/app#/', async (pg) => { await pg.waitForSelector('.center img.illus'); }, { intercept: true }],
    ['signin-app', '/app', (pg) => pg.waitForSelector('#email'), { signedIn: false }],
    ['signin-link', '/signin?token=nope', (pg) => pg.waitForSelector('#err:not(:empty)'), { signedIn: false, wait: 'domcontentloaded' }],   // the page's own POST never settles in puppeteer's network-idle view
    ['add-step1', '/app#/new', (pg) => pg.waitForSelector('.addm #sname')],
    ['add-step2', '/app#/new', async (pg) => { await pg.waitForSelector('.addm #sname'); await pg.type('#sname', 'Theme shop'); await pg.type('#sweb', 'themeshop.example'); await pg.click('.addm button[type=submit]'); await pg.waitForSelector('.addm .code'); await sleep(300); }],
    ['not-found', '/no/such/page', (pg) => pg.waitForSelector('img.illus'), { signedIn: false }],
  ];
  for (const theme of ['light', 'dark']) {
    for (const [vpName, vp] of [['desktop', DESK], ['mobile', MOB]]) {
      for (const [name, path, ready, opts = {}] of SCREENS) {
        await themed(theme, vp, async (pg) => {
          if (opts.intercept) { await pg.setRequestInterception(true); pg.on('request', (r) => (r.url().endsWith('/api/owner/sites') ? r.respond({ status: 500, contentType: 'application/json', body: '{"error":"boom"}' }) : r.continue())); }
          await pg.goto(APP + path, { waitUntil: opts.wait || 'networkidle0' });
          await ready(pg);
          await sleep(250);
          ok((await pg.evaluate(() => document.documentElement.getAttribute('data-theme'))) === theme, `${name} ${vpName}: data-theme=${theme}`);
          if (name !== 'dash-drawer') await noScroll(pg, `${name} ${theme} ${vpName}`);
          await shot2(pg, `${theme}-${vpName}-${name}`);
        }, { motion: opts.motion, signedIn: opts.signedIn !== false });
      }
    }
  }

  // toggle: icon, aria-label, focus ring, persistence across reload and across pages; saved choice present before first paint
  await themed('dark', DESK, async (pg) => {
    await pg.goto(APP + '/', { waitUntil: 'networkidle0' });
    ok(await pg.$eval('.nav [data-theme-toggle]', (b) => b.getAttribute('aria-label') === 'Switch to light mode'), 'dark: the landing toggle says "Switch to light mode"');
    ok(await pg.evaluate(() => window.__dcl) === 'dark', 'a saved choice is on <html> by DOMContentLoaded (landing)');
    await pg.focus('.nav a.btn'); await pg.keyboard.press('Tab');
    ok(await pg.$eval('.nav [data-theme-toggle]', (b) => { const s = getComputedStyle(b); return document.activeElement === b && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2; }), 'the toggle has a visible keyboard focus ring');
    await pg.click('.nav [data-theme-toggle]');
    ok(await pg.evaluate(() => document.documentElement.dataset.theme === 'light' && localStorage.getItem('theme') === 'light'), 'clicking flips to light and saves it');
    ok(await pg.$eval('.nav [data-theme-toggle]', (b) => b.getAttribute('aria-label') === 'Switch to dark mode') && await vis(pg, '.nav .i-moon') && !(await vis(pg, '.nav .i-sun')), 'light: label "Switch to dark mode" and the moon icon');
    ok(await pg.$eval('meta[name="theme-color"][data-for="light"]', (m) => m.media === 'all') && await pg.$eval('meta[name="theme-color"][data-for="dark"]', (m) => m.media === 'not all'), 'theme-color meta follows the chosen theme');
    await pg.reload({ waitUntil: 'networkidle0' });
    ok(await pg.evaluate(() => window.__dcl) === 'light', 'after reload the saved light choice is applied before first paint');
    await pg.goto(APP + '/app', { waitUntil: 'networkidle0' }); await pg.waitForSelector('.scard');
    ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'light' && await pg.evaluate(() => window.__dcl) === 'light', 'the choice carries to the dashboard');
    ok(await pg.$eval('.side [data-theme-toggle]', (b) => getComputedStyle(b).display !== 'none'), 'dashboard sidebar footer has the toggle');
    await pg.click('.side [data-theme-toggle]');
    ok(await pg.evaluate(() => document.documentElement.dataset.theme === 'dark' && localStorage.getItem('theme') === 'dark'), 'the dashboard toggle flips back to dark');
    await pg.goto(APP + '/no/such/page', { waitUntil: 'networkidle0' });
    ok(await pg.evaluate(() => window.__dcl) === 'dark' && await pg.$eval('.theme-toggle.corner', (b) => getComputedStyle(b).display !== 'none'), 'the choice carries to the 404 page, which has a corner toggle');
    await pg.goto(APP + '/signin?token=x', { waitUntil: 'domcontentloaded' }); await pg.waitForSelector('.theme-toggle.corner');
    ok(await pg.evaluate(() => window.__dcl) === 'dark' && await pg.$eval('.theme-toggle.corner', (b) => getComputedStyle(b).display !== 'none'), '...and to sign-in, which has a corner toggle');
  }, { system: 'light' });
  await themed('dark', MOB, async (pg) => {
    await pg.goto(APP + '/app#/', { waitUntil: 'networkidle0' }); await pg.waitForSelector('.topbar .theme-toggle');
    ok(await pg.$eval('.topbar .theme-toggle', (b) => getComputedStyle(b).display !== 'none' && b.getBoundingClientRect().width >= 32), 'the mobile top bar has the toggle');
    await pg.click('.topbar .theme-toggle');
    ok(await pg.evaluate(() => document.documentElement.dataset.theme === 'light'), 'mobile toggle works');
  });

  // no saved choice: follow the system, live
  await themed('', DESK, async (pg) => {
    await pg.goto(APP + '/', { waitUntil: 'networkidle0' });
    ok(await pg.evaluate(() => document.documentElement.dataset.theme === 'dark' && window.__dcl === 'dark' && localStorage.getItem('theme') === null), 'no saved choice + dark system: dark');
    await pg.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await sleep(150);
    ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'light' && await pg.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(255, 255, 255)', 'the system switching to light is followed live, no reload');
    await pg.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]); await sleep(150);
    ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'dark' && await pg.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(12, 12, 12)', '...and back to dark');
    await pg.click('.nav [data-theme-toggle]');
    ok(await pg.evaluate(() => document.documentElement.dataset.theme === 'light' && localStorage.getItem('theme') === 'light'), 'toggling with no saved choice saves the opposite of the system theme');
    await pg.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await pg.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]); await sleep(150);
    ok(await pg.evaluate(() => document.documentElement.dataset.theme) === 'light', 'once chosen, the system no longer overrides it');
  }, { saved: false, system: 'dark', signedIn: false });
  await themed('', DESK, async (pg) => {
    await pg.goto(APP + '/', { waitUntil: 'networkidle0' });
    ok(await pg.evaluate(() => document.documentElement.dataset.theme === 'light' && getComputedStyle(document.body).backgroundColor === 'rgb(255, 255, 255)'), 'no saved choice + light system: light');
  }, { saved: false, system: 'light', signedIn: false });

  // the right illustration variant per theme: visible one loaded, the other hidden and never fetched
  for (const theme of ['light', 'dark']) {
    const other = theme === 'light' ? 'dark' : 'light';
    await themed(theme, DESK, async (pg) => {
      const reqs = [];
      pg.on('request', (r) => { if (r.url().includes('/illus/')) reqs.push(new URL(r.url()).pathname); });
      await pg.goto(APP + '/no/such/page', { waitUntil: 'networkidle0' });
      const want = theme === 'light' ? '/illus/light/not-found.svg' : '/illus/not-found.svg', not = theme === 'light' ? '/illus/not-found.svg' : '/illus/light/not-found.svg';
      ok(await vis(pg, `img.il-${theme}`) && !(await vis(pg, `img.il-${other}`)), `404 ${theme}: the ${theme} illustration shows, the ${other} one is display:none`);
      ok(await pg.$eval(`img.il-${theme}`, (i) => i.naturalWidth > 0 && i.alt === '' && i.loading === 'lazy'), `404 ${theme}: ${want} is loaded, decorative and lazy`);
      ok(reqs.includes(want) && !reqs.includes(not), `404 ${theme}: only the ${theme} file was fetched`);
      await pg.goto(APP + `/app#/site/${id2}`, { waitUntil: 'networkidle0' }); await pg.waitForSelector('#empty img');
      ok(await vis(pg, `#empty img.il-${theme}`) && !(await vis(pg, `#empty img.il-${other}`)) && await pg.$eval(`#empty img.il-${theme}`, (i, t) => i.src.includes(t === 'light' ? '/illus/light/' : '/illus/') && i.naturalWidth > 0, theme), `dashboard empty state ${theme}: right variant shown and loaded`);
    });
  }
  ok(true, 'theme screenshots in out/shots/theme/ (desktop 1440x900, mobile 390x844)');

  // 12b. the attention nudge, the open flow and the dashboard's controls. Real timers except the two long repeats (45 s and 120 s become 9 s and 16 s
  //      in the page under test: no hook exists in the widget for this, the test just scales those two timers before the page's own scripts run).
  const mkN = (name, theme) => page.evaluate(async (name, theme) => {
    const H = { 'Content-Type': 'application/json' };
    const s = await (await fetch('/api/owner/sites', { method: 'POST', credentials: 'same-origin', headers: H, body: JSON.stringify({ name }) })).json();
    const p = await fetch('/api/owner/sites/' + s.id, { method: 'PATCH', credentials: 'same-origin', headers: H, body: JSON.stringify({ theme }) });
    if (!p.ok) throw new Error('theme refused: ' + (await p.text()));
    return s.public_key;
  }, name, theme);
  const kSub = await mkN('Nudge subtle', { nudge: 'subtle' });
  const kOff = await mkN('Nudge off', { nudge: 'off' });
  const kPlay = await mkN('Nudge playful', { nudge: 'playful', position: 'top-left' });
  const HOSTILE = '<img src=x onerror=window.__pwn=1>';
  const kBl = await mkN('Nudge bottom-left', { nudge: 'subtle', position: 'bottom-left', teaser: HOSTILE });
  const kLong = await mkN('Nudge long teaser', { nudge: 'subtle', teaser: 'This is a very long teaser text here ok!' });
  const kDef = await mkN('Nudge defaults', {});   // an older site that never saved a nudge: subtle, default text
  ok(await page.evaluate(async () => (await (await fetch('/api/owner/sites', { credentials: 'same-origin' })).json()).sites.length) >= 7, 'nudge test sites created through the owner API');
  const fastTimers = () => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 45000 ? 9000 : ms === 120000 ? 16000 : ms, ...a); };
  const watcher = () => {   // counts how often the launcher starts a wiggle / ring and how often the bubble appears
    window.__n = { wg: 0, pr: 0, on: 0 };
    const attach = (h) => {
      const r = h.shadowRoot, L = r.querySelector('.l'), tz = r.querySelector('.tz'), had = (m, c) => (m.oldValue || '').split(' ').includes(c);
      new MutationObserver((ms) => ms.forEach((m) => {
        const c = m.target.classList;
        if (m.target === L && c.contains('wg') && !had(m, 'wg')) window.__n.wg++;
        if (m.target === L && c.contains('pr') && !had(m, 'pr') && had(m, 'wg')) window.__n.pr++;
        if (m.target === tz && c.contains('on') && !had(m, 'on')) window.__n.on++;
      })).observe(r, { attributes: true, attributeOldValue: true, attributeFilter: ['class'], subtree: true });
    };
    new MutationObserver(() => { const h = document.querySelector('[data-feedback-widget]'); if (h && !h.__w) { h.__w = 1; attach(h); } }).observe(document, { childList: true, subtree: true });
  };
  const nPage = async (key, o = {}) => {
    const ctx = await browser.createBrowserContext(), pg = await ctx.newPage();
    await pg.setViewport(o.vp || { width: 1280, height: 800 });
    if (o.reduce) await pg.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await pg.evaluateOnNewDocument(fastTimers); await pg.evaluateOnNewDocument(watcher);
    if (o.init) await pg.evaluateOnNewDocument(o.init);
    await pg.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' });
    await pg.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
    pg.close2 = () => ctx.close();
    return pg;
  };
  const W = (pg, fn, ...a) => pg.evaluate(`(${fn})(document.querySelector('[data-feedback-widget]').shadowRoot, ...${JSON.stringify(a)})`);
  const cnt = (pg) => pg.evaluate(() => ({ ...window.__n }));
  const bubbleOn = (pg) => pg.waitForFunction(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.tz').classList.contains('on'), { timeout: 20000 });
  const bubbleGone = (pg) => pg.waitForFunction(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.tz').hidden, { timeout: 12000 });
  const wiggles = (pg, n) => pg.waitForFunction((n) => window.__n.wg >= n, { timeout: 40000 }, n);

  // timeline: wiggle + bubble ~3.5 s after load, bubble fades by itself, then two more wiggles and no more bubbles, never a fourth
  const A = (async () => {
    const pg = await nPage(kSub);
    await wiggles(pg, 1); await bubbleOn(pg);
    const first = await W(pg, (r) => { const t = r.querySelector('.tz'), l = r.querySelector('.l').getBoundingClientRect(), b = t.getBoundingClientRect(); return { text: r.querySelector('.tt').textContent, hidden: t.hidden, right: b.right <= l.left + 1, aria: r.querySelector('.tt').getAttribute('aria-hidden'), ring: r.querySelector('.l').classList.contains('pr') }; });
    ok(first.text === 'Got a sec? \u{1F44B}' && !first.hidden && first.right && first.aria === 'true' && !first.ring, 'subtle nudge: the launcher wiggles and the default teaser appears on its inner side (' + JSON.stringify(first) + ')');
    await shot(pg, '14-nudge-bubble');
    await bubbleGone(pg);
    ok(true, 'the bubble fades out by itself');
    await wiggles(pg, 3); await sleep(2500);
    const c = await cnt(pg);
    ok(c.wg === 3 && c.on === 1 && c.pr === 0, 'subtle: three wiggles per page view at most, a bubble only on the first, no ring (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  const Adef = (async () => {
    const pg = await nPage(kDef); await bubbleOn(pg);
    ok(await W(pg, (r) => r.querySelector('.tt').textContent) === 'Got a sec? \u{1F44B}', 'a site that never saved a nudge setting gets the subtle nudge with the default text');
    await pg.close2();
  })();
  const B = (async () => {   // hover stops it for good
    const pg = await nPage(kSub); await bubbleOn(pg);
    const r = await W(pg, (r) => { const b = r.querySelector('.l').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    await pg.mouse.move(r.x, r.y); await bubbleGone(pg);
    await sleep(11500);
    const c = await cnt(pg);
    ok(c.wg === 1 && c.on === 1, 'hovering the launcher stops the nudge for good: bubble gone and no later wiggle (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  const C = (async () => {   // focus stops it
    const pg = await nPage(kSub); await bubbleOn(pg);
    await W(pg, (r) => r.querySelector('.l').focus()); await bubbleGone(pg); await sleep(11500);
    const c = await cnt(pg);
    ok(c.wg === 1 && c.on === 1, 'focusing the launcher (keyboard) stops the nudge for good (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  const D = (async () => {   // opening stops it, even after the panel closes again
    const pg = await nPage(kSub); await bubbleOn(pg);
    await W(pg, (r) => r.querySelector('.l').click()); await sleep(300);
    ok(await W(pg, (r) => r.querySelector('.tz').hidden || !r.querySelector('.tz').classList.contains('on')), 'opening the panel hides the bubble');
    await pg.keyboard.press('Escape'); await sleep(11500);
    const c = await cnt(pg);
    ok(c.wg === 1 && c.on === 1, 'after opening, no later wiggle even though the panel closed again (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  const E = (async () => {   // the x on the bubble stops it
    const pg = await nPage(kSub); await bubbleOn(pg);
    ok(await W(pg, (r) => { const x = r.querySelector('.tx'); return x.getAttribute('aria-label') === 'Dismiss' && x.getBoundingClientRect().width > 0; }), 'the bubble has a labelled dismiss button');
    await W(pg, (r) => r.querySelector('.tx').click()); await bubbleGone(pg); await sleep(11500);
    const c = await cnt(pg);
    ok(c.wg === 1 && c.on === 1, 'dismissing the bubble stops the nudge for good (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  const F = (async () => {   // off: nothing, ever
    const pg = await nPage(kOff); await sleep(11500);
    const c = await cnt(pg);
    ok(c.wg === 0 && c.on === 0 && await W(pg, (r) => r.querySelector('.tz').hidden), 'nudge off: no wiggle and no bubble (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  await Promise.all([A, Adef, B, C, D, E, F]);

  const G = (async () => {   // playful: ring and bubble on the first two, still capped at three
    const pg = await nPage(kPlay);
    await wiggles(pg, 1); await bubbleOn(pg);
    const first = await W(pg, (r) => ({ ring: r.querySelector('.l').classList.contains('pr'), left: r.querySelector('.tz').getBoundingClientRect().left >= r.querySelector('.l').getBoundingClientRect().right - 1 }));
    ok(first.ring && first.left, 'playful nudge: a pulse ring with the wiggle, and a top-left launcher puts the bubble on its right (inner) side');
    await shot(pg, '15-nudge-playful');
    await wiggles(pg, 3); await sleep(2500);
    const c = await cnt(pg);
    ok(c.wg === 3 && c.on === 2 && c.pr === 3, 'playful: three wiggles with rings and the bubble on the first two only (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  const H = (async () => {   // reduced motion: nothing moves; the bubble shows once, standing still
    const pg = await nPage(kSub, { reduce: true }); await bubbleOn(pg);
    const st = await W(pg, (r) => { const l = r.querySelector('.l'), t = r.querySelector('.tz'); return { an: getComputedStyle(l).animationName, tr: getComputedStyle(t).transitionDuration, cls: l.className }; });
    ok(st.an === 'none' && st.tr === '0s' && !/wg|pr/.test(st.cls), 'reduced motion: no animation and no transition on the launcher or bubble (' + JSON.stringify(st) + ')');
    await bubbleGone(pg); await sleep(11500);
    const c = await cnt(pg);
    ok(c.wg === 0 && c.pr === 0 && c.on === 1, 'reduced motion: the bubble appears once and the launcher never wiggles (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  const I = (async () => {   // host hooks: --feedback-launcher: hidden takes the bubble with it; --feedback-offset lifts it
    const pg = await nPage(kSub, { init: () => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = ':root{--feedback-launcher:hidden;--feedback-offset:56px}'; document.head.appendChild(s); }); } });
    await bubbleOn(pg);
    const st = await W(pg, (r) => { const t = r.querySelector('.tz'), l = r.querySelector('.dk').getBoundingClientRect(); return { vis: getComputedStyle(t).visibility, lvis: getComputedStyle(r.querySelector('.l')).visibility, gap: innerHeight - l.bottom }; });
    ok(st.vis === 'hidden' && st.lvis === 'hidden', '--feedback-launcher: hidden hides the teaser bubble too (' + JSON.stringify(st) + ')');
    ok(Math.abs(st.gap - 72) < 1, '--feedback-offset lifts the launcher (and the bubble with it) by 56 px (gap ' + st.gap + ')');
    await pg.close2();
  })();
  const J = (async () => {   // never in a hidden tab
    const pg = await nPage(kSub, { init: () => { window.__hid = true; Object.defineProperty(document, 'hidden', { get: () => window.__hid }); } });
    await sleep(7000);
    let c = await cnt(pg);
    ok(c.wg === 0 && c.on === 0, 'nothing animates while the tab is hidden (' + JSON.stringify(c) + ')');
    await pg.evaluate(() => { window.__hid = false; document.dispatchEvent(new Event('visibilitychange')); });
    await wiggles(pg, 1); await bubbleOn(pg);
    ok(true, 'the nudge picks up when the tab becomes visible again');
    await pg.close2();
  })();
  const K = (async () => {   // waits for an idle moment: with a requestIdleCallback that never fires, nothing starts
    const pg = await nPage(kSub, { init: () => { window.requestIdleCallback = () => 1; } });
    await sleep(7000);
    const c = await cnt(pg);
    ok(c.wg === 0 && c.on === 0, 'the nudge is gated behind requestIdleCallback, so it never competes with the first paint (' + JSON.stringify(c) + ')');
    await pg.close2();
  })();
  const Lx = (async () => {   // hostile teaser text is inert; bottom-left puts the bubble on the right; phones keep it small
    const pg = await nPage(kBl); await bubbleOn(pg);
    const st = await W(pg, (r) => { const t = r.querySelector('.tz').getBoundingClientRect(), l = r.querySelector('.l').getBoundingClientRect(); return { text: r.querySelector('.tt').textContent, imgs: r.querySelectorAll('img').length, inner: t.left >= l.right - 1 }; });
    ok(st.text === HOSTILE && st.imgs === 0 && await pg.evaluate(() => window.__pwn === undefined) && st.inner, 'a teaser full of markup is shown as plain text, runs nothing, and sits on the inner side of a bottom-left launcher');
    await pg.close2();
    const ph = await nPage(kLong, { vp: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true } }); await bubbleOn(ph);
    await sleep(400);
    const m = await W(ph, (r) => { const t = r.querySelector('.tz').getBoundingClientRect(), l = r.querySelector('.l').getBoundingClientRect(), tt = r.querySelector('.tt'); return { w: t.width, h: t.height, left: t.left, right: t.right, lleft: l.left, truncated: tt.scrollWidth > tt.clientWidth, noScroll: document.documentElement.scrollWidth <= innerWidth }; });
    ok(m.w <= 221 && m.h <= 48 && m.left >= 8 && m.right <= m.lleft && m.noScroll, 'phone: the bubble stays small and on one line, beside the launcher, with no horizontal scroll (' + JSON.stringify(m) + ')');
    await shot(ph, '16-nudge-phone');
    await ph.setViewport({ width: 320, height: 640, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await sleep(300);
    const n = await W(ph, (r) => { const t = r.querySelector('.tz').getBoundingClientRect(); return { left: t.left, right: t.right }; });
    ok(n.left >= 0 && n.right <= 320, 'at 320 px the bubble shrinks to fit rather than leaving the screen (' + JSON.stringify(n) + ')');
    await ph.close2();
  })();
  await Promise.all([G, H, I, J, K, Lx]);

  // the open flow on the test site: face first, then the fields slide open; contextual prompts; message-only; celebration; auto-close
  const op = await nPage(kDef);
  await W(op, (r) => r.querySelector('.l').click()); await sleep(1700);
  const reach = (pg) => W(pg, (r) => { const v = (e) => { const b = e.getBoundingClientRect(); return b.height > 4 && getComputedStyle(e).visibility === 'visible'; }; return { msg: v(r.querySelector('#m')), mail: v(r.querySelector('#e')), go: v(r.querySelector('.go')), jn: v(r.querySelector('.jn')), sub: r.querySelector('.sb').textContent, title: r.querySelector('.ti').textContent }; });
  let rv = await reach(op);
  ok(!rv.msg && !rv.mail && !rv.go && rv.jn && rv.title === 'Send feedback' && rv.sub.length > 5, 'open: a warm title and subline, faces first; the message, email and send are not reachable yet');
  await shot(op, '17-open-before');
  const placeholders = [];
  for (const v of [1, 3, 5]) { await W(op, (r, v) => r.querySelector('.rb[data-v="' + v + '"]').click(), v); placeholders.push(await W(op, (r) => r.querySelector('#m').placeholder)); }
  ok(placeholders.join('|') === 'What went wrong? (optional)|What would make it better? (optional)|What made you pick that? (optional)', 'the message prompt follows the rating (' + placeholders.join(' / ') + ')');
  await sleep(700); rv = await reach(op);
  ok(rv.msg && rv.mail && rv.go && !rv.jn, 'after a face is picked the message, email and send slide open (and the "just write a message" link goes away)');
  const faces = await W(op, (r) => [...r.querySelectorAll('.rb')].map((b) => ({ c: b.getAttribute('aria-checked'), o: getComputedStyle(b).opacity, ring: getComputedStyle(b.querySelector('.rn')).display, nm: getComputedStyle(b.querySelector('.nm')).display })));
  ok(faces.filter((f) => f.c === 'true').length === 1 && faces.find((f) => f.c === 'true').ring === 'block' && faces.find((f) => f.c === 'true').nm === 'block' && faces.filter((f) => f.c === 'false').every((f) => f.ring === 'none' && f.nm === 'none' && f.o === '1'), 'the chosen face gets the scribbled ring and its name; the others stay as they were (flat, no dimming)');
  await shot(op, '18-open-after-face');
  await op.close2();

  const mo = await nPage(kDef);   // message only, no rating
  await W(mo, (r) => r.querySelector('.l').click()); await sleep(1700);
  await W(mo, (r) => r.querySelector('.jn').click());
  ok(await W(mo, (r) => r.activeElement === r.querySelector('#m') && r.querySelector('.rb[aria-checked=true]') === null), 'the "just write a message" link opens the fields and focuses the message, with no rating');
  await mo.keyboard.type('Just a note, no face.');
  ok(await W(mo, (r) => !r.querySelector('.go').disabled), 'a message alone enables Send');
  const bodies = []; mo.on('request', (rq) => { if (rq.method() === 'POST') bodies.push(rq.postData()); });
  await W(mo, (r) => r.querySelector('.go').click());
  await W(mo, (r) => new Promise((res) => { const i = setInterval(() => { if (!r.querySelector('.ok').hidden) { clearInterval(i); res(); } }, 40); }));
  ok(bodies.length === 1 && JSON.parse(bodies[0]).rating === null && JSON.parse(bodies[0]).message === 'Just a note, no face.', 'a message-only submission still goes through: rating null (the API contract is unchanged)');
  const cel = await W(mo, (r) => ({ t: r.querySelector('.ok').innerText, pts: r.querySelectorAll('.pt').length, hdt: r.querySelector('.hd>div').hidden }));
  ok(cel.t.includes('Thanks!') && cel.t.includes('Nudge defaults will read this.') && cel.pts === 12 && cel.hdt, 'celebration: Thanks! plus "<site name> will read this.", confetti specks, the old header steps aside');
  await sleep(4600);
  ok(await W(mo, (r) => r.querySelector('.p').hidden), 'the celebration closes itself after a few seconds');
  await mo.close2();

  const rmo = await nPage(kDef, { reduce: true });   // reduced motion: only the check, no specks
  await W(rmo, (r) => r.querySelector('.l').click()); await sleep(1700);
  await W(rmo, (r) => { r.querySelector('.rb[data-v="4"]').click(); r.querySelector('.go').click(); });
  await W(rmo, (r) => new Promise((res) => { const i = setInterval(() => { if (!r.querySelector('.ok').hidden) { clearInterval(i); res(); } }, 40); }));
  ok(await W(rmo, (r) => r.querySelectorAll('.pt').length === 0 && getComputedStyle(r.querySelector('.ck circle')).strokeDasharray === 'none'), 'reduced motion: the celebration is just the check, drawn and still');
  await rmo.close2();

  // keyboard only: launcher -> Enter -> arrows -> Tab to the fields -> Send -> Close -> focus back on the launcher
  const kb = await nPage(kDef);
  await W(kb, (r) => r.querySelector('.l').focus());
  const kbOpened = Date.now(); await kb.keyboard.press('Enter'); await sleep(300);
  ok(await W(kb, (r) => r.activeElement?.classList.contains('ti')), 'keyboard: Enter on the launcher opens the panel with focus on its heading');
  await kb.keyboard.press('Tab');
  ok(await W(kb, (r) => r.activeElement?.classList.contains('rb') && r.activeElement.getAttribute('data-v') === '1'), 'keyboard: Tab then lands on the first face');
  ok(await W(kb, (r) => r.querySelector('[role=radiogroup]') && r.querySelectorAll('[role=radio]').length === 5 && r.querySelector('.p').getAttribute('role') === 'dialog' && r.querySelector('.wd').getAttribute('aria-live') === 'polite' && r.querySelector('.er').getAttribute('role') === 'alert'), 'a11y: radiogroup with five radios, a dialog, a polite live label and an alert for errors');
  await kb.keyboard.press('ArrowRight'); await kb.keyboard.press('ArrowRight');
  ok(await W(kb, (r) => r.querySelector('.rb[aria-checked=true]').getAttribute('aria-label') === 'Okay' && r.querySelector('.wd').textContent === 'Okay'), 'arrow keys pick a face and the word follows');
  await kb.keyboard.press('Tab'); await sleep(400);
  ok(await W(kb, (r) => r.activeElement === r.querySelector('#m')), 'Tab goes from the faces straight to the message field once it has opened');
  await kb.keyboard.type('Keyboard only note'); await kb.keyboard.press('Tab'); await kb.keyboard.type('kb@example.com'); await kb.keyboard.press('Tab');
  ok(await W(kb, (r) => r.activeElement === r.querySelector('.go') && !r.querySelector('.go').disabled), 'Tab reaches Send');
  await kb.keyboard.press('Tab');
  ok(await W(kb, (r) => r.querySelector('.p').contains(r.activeElement)), 'Tab past Send stays inside the panel (focus trap)');
  await W(kb, (r) => r.querySelector('.go').focus()); await sleep(Math.max(0, 1800 - (Date.now() - kbOpened)));
  await kb.keyboard.press('Enter');
  await W(kb, (r) => new Promise((res) => { const i = setInterval(() => { if (!r.querySelector('.ok').hidden) { clearInterval(i); res(); } }, 40); }));
  ok(await W(kb, (r) => r.activeElement === r.querySelector('.cl')), 'after sending, focus lands on Close');
  await kb.keyboard.press('Enter'); await sleep(200);
  ok(await W(kb, (r) => r.querySelector('.p').hidden && r.activeElement === r.querySelector('.l')), 'Close with the keyboard returns focus to the launcher');
  await kb.close2();

  // phone bottom sheet with the fields open: reaches the bottom edge, never taller than the screen, no horizontal overflow
  const sh = await nPage(kDef, { vp: { width: 390, height: 664, deviceScaleFactor: 2, isMobile: true, hasTouch: true } });
  await W(sh, (r) => r.querySelector('.l').click()); await sleep(1700);
  await W(sh, (r) => r.querySelector('.rb[data-v="4"]').click()); await sleep(700);
  const sheet = await W(sh, (r) => { const b = r.querySelector('.p').getBoundingClientRect(); return { l: b.left, r: innerWidth - b.right, bottom: innerHeight - b.bottom, top: b.top, dock: getComputedStyle(r.querySelector('.l')).visibility, noScroll: document.documentElement.scrollWidth <= innerWidth }; });
  ok(sheet.l === 0 && sheet.r === 0 && sheet.bottom === 0 && sheet.top >= 0 && sheet.dock === 'hidden' && sheet.noScroll, 'phone sheet with the fields open: full width, on the bottom edge, inside the screen, launcher out of the way (' + JSON.stringify(sheet) + ')');
  await shot(sh, '19-phone-sheet-open');
  await sh.close2();

  // dashboard: the three-way control, the teaser field, saving, and the preview's Replay
  await page.goto(`${APP}/app#/site/${siteId}/widget`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#nudge-seg'); await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('[data-feedback-widget]'));
  ok(await page.$$eval('#nudge-seg button', (b) => b.map((x) => x.textContent + ':' + x.getAttribute('aria-pressed')).join()) === 'Off:false,Subtle:true,Playful:false' && (await page.$eval('#nudge-hint', (e) => e.textContent)).includes('gentle wiggle'), 'Widget tab: Off / Subtle / Playful with Subtle pressed by default and a one-line explanation');
  await clickText(page, '#nudge-seg button', 'Off');
  ok(await page.$eval('#c-teaser', (e) => e.disabled) && (await page.$eval('#nudge-hint', (e) => e.textContent)).includes('Nothing moves'), 'Off: the explanation changes and the teaser field is disabled');
  await clickText(page, '#nudge-seg button', 'Playful');
  ok(!(await page.$eval('#c-teaser', (e) => e.disabled)) && (await page.$eval('#nudge-hint', (e) => e.textContent)).includes('pulse'), 'Playful: its own explanation, and the teaser field is back');
  await page.$eval('#c-teaser', (e) => { e.value = ''; }); await page.type('#c-teaser', 'Hello there');
  const pframe = page.frames().find((f) => f.url().includes('/app/preview'));
  const reqs = []; page.on('request', (rq) => { if (rq.method() === 'POST') reqs.push(rq.url()); });
  await page.click('#replay-nudge');
  await pframe.waitForFunction(() => { const r = document.querySelector('[data-feedback-widget]').shadowRoot; return r.querySelector('.p').hidden && r.querySelector('.tz').classList.contains('on'); }, { timeout: 8000 });
  ok(await pframe.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.tt').textContent) === 'Hello there', 'Replay: the preview closes its panel and plays the nudge with the unsaved teaser text');
  await shot(page, '20-widget-tab-replay');
  await pframe.waitForFunction(() => !document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.p').hidden, { timeout: 20000 });
  ok(true, 'after the replay the preview opens its panel again');
  await pframe.evaluate(() => { const r = document.querySelector('[data-feedback-widget]').shadowRoot; r.querySelector('.rb[data-v="4"]').click(); r.querySelector('.go').click(); });
  await pframe.waitForFunction(() => !document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.ok').hidden, { timeout: 5000 });
  ok(!reqs.some((u) => u.includes('/feedback')), 'preview mode never sends anything, even when "sent"');
  await page.click('#save-theme'); await page.waitForFunction(() => document.querySelector('.toast')?.innerText.includes('Saved'));
  const savedTheme = await page.evaluate(async (id) => (await (await fetch('/api/owner/sites/' + id, { credentials: 'same-origin' })).json()).theme, siteId);
  ok(savedTheme.nudge === 'playful' && savedTheme.teaser === 'Hello there', 'saving stores the nudge and teaser: ' + JSON.stringify({ n: savedTheme.nudge, t: savedTheme.teaser }));
  const badNudge = await page.evaluate(async (id) => (await fetch('/api/owner/sites/' + id, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: { nudge: 'wild' } }) })).status, siteId);
  const badTeaser = await page.evaluate(async (id) => (await fetch('/api/owner/sites/' + id, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: { teaser: 'x'.repeat(41) } }) })).status, siteId);
  ok(badNudge === 400 && badTeaser === 400, 'the API refuses an unknown nudge and a teaser over 40 characters');

  // 13. delete the site by typing its name; sign out
  await page.goto(`${APP}/app#/site/${siteId}/settings`, { waitUntil: 'networkidle0' }); await page.waitForSelector('#s-confirm');
  ok(await page.$eval('#delete-site', (e) => e.disabled), 'delete is disabled until the name is typed');
  await page.type('#s-confirm', 'wrong'); ok(await page.$eval('#delete-site', (e) => e.disabled), '...and stays disabled for a wrong name');
  await page.$eval('#s-confirm', (e) => { e.value = ''; }); await page.type('#s-confirm', "Kofi's Kente Shop Ltd");
  await page.click('#delete-site');
  await page.waitForFunction(() => location.hash === '#/');
  ok((await fetch(`${APP}/api/w/${key}`)).status === 404, 'site deleted: the embed key is dead');
  await page.waitForSelector('#logout'); await page.click('#logout');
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
