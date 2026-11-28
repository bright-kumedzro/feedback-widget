// Widget design screenshots: node scripts/shots-widget.mjs  ->  out/widget/*.png
// Closed with teaser, mid-wiggle, open (before / after picking a face), sending, success, error, on a light and a dark host page, desktop 1440 and phone 390,
// plus the dashboard's Widget tab. E2E_PORT moves the servers (app, site +100) if 3100 is busy.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { startDev } from './dev.mjs';

const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const OUT = new URL('../out/widget/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(OUT, { recursive: true });
const PORT = +process.env.E2E_PORT || 3100;
const dev = await startDev({ quiet: true, port: PORT, sitePort: PORT + 100 });
const APP = 'http://localhost:' + PORT, SITE = 'http://localhost:' + (PORT + 100);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
const DESK = { width: 1440, height: 900, deviceScaleFactor: 1 }, MOB = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const shot = async (p, name) => { await p.screenshot({ path: `${OUT}${name}.png` }); console.log('shot', name); };
const root = (p, fn, ...a) => p.evaluate(`(${fn})(document.querySelector('[data-feedback-widget]').shadowRoot, ...${JSON.stringify(a)})`);

try {
  const page = await browser.newPage();
  await page.setViewport(DESK);
  await page.goto(APP + '/app', { waitUntil: 'networkidle0' });
  await page.type('#email', 'bright@example.com');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => document.body.innerText.includes('Check your email'));
  const mail = (await (await fetch(APP + '/__dev/mail')).json()).at(-1);
  await page.goto(/https?:\/\/\S+signin\?token=[\w-]+/.exec(mail.text)[0], { waitUntil: 'networkidle0' });
  await page.click('#go');
  await page.waitForFunction(() => location.pathname === '/app');
  const q = dev.sql;
  const [owner] = await q`SELECT id FROM owners LIMIT 1`;
  const mk = async (name, theme) => {
    const key = Math.random().toString(36).slice(2, 18).padEnd(16, 'x');
    const [s] = await q`INSERT INTO sites (owner_id, public_key, name, domains, active, last_config_at, theme) VALUES (${owner.id}, ${key}, ${name}, '{}'::text[], true, now(), ${JSON.stringify(theme)}::jsonb) RETURNING id, public_key`;
    await q`INSERT INTO site_members (site_id, owner_id) VALUES (${s.id}, ${owner.id})`;
    return s;
  };
  const kofi = await mk("Kofi's Kente Shop", { color: '#33adff', label: 'Feedback', nudge: 'subtle' });
  const warm = await mk('Adwoa Bakes', { color: '#e8590c', label: 'Say hi', icon: 'smile', position: 'bottom-left', nudge: 'playful', teaser: 'Tell us how we did', radius: 20 });

  for (const [vpName, vp] of [['desk', DESK], ['mob', MOB]]) for (const mode of ['light', 'dark']) {
    const ctx = await browser.createBrowserContext();
    const c = await ctx.newPage();
    await c.setViewport(vp);
    await c.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: mode }]);
    await c.evaluateOnNewDocument(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 3500 ? 1200 : ms, ...a); });
    await c.setRequestInterception(true);
    let hold = 0, fail = 0;
    c.on('request', (r) => {
      if (r.method() === 'POST' && r.url().endsWith('/feedback')) { if (fail) return r.abort(); setTimeout(() => r.respond({ status: 204, headers: { 'access-control-allow-origin': '*' } }), hold); }
      else r.continue();
    });
    const tag = `${vpName}-${mode}`;
    await c.goto(`${SITE}/?key=${kofi.public_key}${mode === 'dark' ? '&dark=1' : ''}`, { waitUntil: 'networkidle0' });
    await c.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
    await shot(c, `01-closed-${tag}`);
    await c.waitForFunction(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').classList.contains('wg'), { timeout: 8000 });
    await sleep(230); await shot(c, `02-wiggle-teaser-${tag}`);
    await c.waitForFunction(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.tz').classList.contains('on'));
    await sleep(900);
    await root(c, (r) => r.querySelector('.tt').click());
    await sleep(1700); await shot(c, `03-open-${tag}`);
    await root(c, (r) => r.querySelector('.rb[data-v="4"]').click());
    await sleep(700); await shot(c, `04-picked-${tag}`);
    await root(c, (r) => { const t = r.querySelector('#m'); t.value = 'Love the kente stole. Checkout was slow on MTN data though.'; t.dispatchEvent(new Event('input')); });
    await sleep(200); await shot(c, `05-typed-${tag}`);
    hold = 2500; await root(c, (r) => r.querySelector('.go').click());
    await sleep(500); await shot(c, `06-sending-${tag}`);
    await c.waitForFunction(() => !document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.ok').hidden, { timeout: 8000 });
    await sleep(750); await shot(c, `07-success-${tag}`);
    await sleep(500); await shot(c, `07b-success-settled-${tag}`);
    await root(c, (r) => r.querySelector('.cl').click());
    fail = 1;
    await root(c, (r) => r.querySelector('.l').click()); await sleep(1700);
    await root(c, (r) => { r.querySelector('.rb[data-v="2"]').click(); const t = r.querySelector('#m'); t.value = 'The size guide is hard to find.'; t.dispatchEvent(new Event('input')); r.querySelector('.go').click(); });
    await sleep(900); await shot(c, `08-error-${tag}`);
    await ctx.close();
  }

  // a warmer theme: bottom-left, playful ring, custom teaser
  for (const [vpName, vp] of [['desk', DESK], ['mob', MOB]]) {
    const ctx = await browser.createBrowserContext(); const c = await ctx.newPage(); await c.setViewport(vp);
    await c.evaluateOnNewDocument(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 3500 ? 1200 : ms, ...a); });
    await c.goto(`${SITE}/?key=${warm.public_key}`, { waitUntil: 'networkidle0' });
    await c.waitForFunction(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').classList.contains('wg'), { timeout: 8000 });
    await sleep(400); await shot(c, `09-playful-bl-${vpName}`);
    await root(c, (r) => r.querySelector('.l').click()); await sleep(1500);
    await root(c, (r) => r.querySelector('.rb[data-v="2"]').click()); await sleep(700); await shot(c, `10-picked-bl-${vpName}`);
    await ctx.close();
  }

  // the dashboard's Widget tab
  for (const [vpName, vp] of [['desk', DESK], ['mob', MOB]]) for (const th of ['light', 'dark']) {
    await page.setViewport(vp);
    await page.evaluate((t) => { localStorage.theme = t; }, th);
    await page.goto(`${APP}/app#/site/${kofi.id}/widget`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#nudge-sec');
    await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('[data-feedback-widget]'));
    await sleep(700);
    await page.$eval('#nudge-sec', (e) => e.scrollIntoView({ block: 'center' })); await sleep(300);
    await shot(page, `11-widget-tab-${vpName}-${th}`);
    if (vpName === 'desk') {
      await page.click('#replay-nudge'); await sleep(1900); await shot(page, `12-widget-tab-replay-${th}`);
    }
  }
} catch (e) { console.error('SHOTS ERROR', e); process.exitCode = 1; }
await browser.close(); await dev.close(); process.exit(process.exitCode || 0);
