// Design screenshots with seeded data: node scripts/shots.mjs  ->  out/after/*.png (desktop 1280 and mobile 390)
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { startDev } from './dev.mjs';

const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const OUT = new URL('../out/after/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(OUT, { recursive: true });
const dev = await startDev({ quiet: true });
const APP = 'http://localhost:3100', SITE = 'http://localhost:3200';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
const DESK = { width: 1280, height: 860, deviceScaleFactor: 1 }, MOB = { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const shot = async (p, name, full = false) => { await p.screenshot({ path: `${OUT}${name}.png`, fullPage: full }); console.log('shot', name); };
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('console.error', m.text().slice(0, 160)); });

try {
  // landing frames
  for (const [tag, vp] of [['d', DESK], ['m', MOB]]) {
    await page.setViewport(vp);
    await page.goto(APP + '/', { waitUntil: 'networkidle0' });
    await shot(page, `01-landing-${tag}`, true);
    for (const f of ['open', 'typed', 'sent', 'done']) {
      await page.evaluate((n) => { document.getElementById('demo').scrollIntoView({ block: 'center' }); window.__demoFrame(n); }, f);
      await sleep(900);
      await shot(page, `02-hero-${f}-${tag}`);
    }
  }
  await page.setViewport(DESK);

  // sign in, empty state
  await page.goto(APP + '/app?error=link', { waitUntil: 'networkidle0' });
  await shot(page, '03-link-expired-d');
  await page.goto(APP + '/app', { waitUntil: 'networkidle0' });
  await shot(page, '03b-signin-d');
  await page.type('#email', 'bright@example.com');
  await page.click('button[type=submit]');
  await page.waitForFunction(() => document.body.innerText.includes('Check your email'));
  const mail = (await (await fetch(APP + '/__dev/mail')).json()).at(-1);
  const link = /https?:\/\/\S+signin\?token=[\w-]+/.exec(mail.text)[0];
  await page.goto(link, { waitUntil: 'networkidle0' });
  await page.click('#go');
  await page.waitForFunction(() => location.pathname === '/app');
  await page.waitForSelector('#empty-sites');
  await shot(page, '04-overview-empty-d', true);
  await page.setViewport(MOB); await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#empty-sites'); await shot(page, '04-overview-empty-m', true);
  await page.setViewport(DESK);

  // seed
  const q = dev.sql;
  const [owner] = await q`SELECT id FROM owners LIMIT 1`;
  const mkSite = async (name, domains, extra = {}) => {
    const key = Math.random().toString(36).slice(2, 18).padEnd(16, 'x');
    const [s] = await q`INSERT INTO sites (owner_id, public_key, name, domains, active, last_config_at) VALUES (${owner.id}, ${key}, ${name}, ${domains}::text[], ${extra.active ?? true}, ${extra.seen ? new Date().toISOString() : null}) RETURNING id, public_key`;
    await q`INSERT INTO site_members (site_id, owner_id) VALUES (${s.id}, ${owner.id})`;
    return s;
  };
  const kofi = await mkSite("Kofi's Kente Shop", ['kofiskente.com'], { seen: true });
  const nlo = await mkSite('Ŋlɔ', ['fonts.brightkumedzro.com'], { seen: true });
  const skills = await mkSite('AI Skills', ['skills.brightkumedzro.com'], { seen: false });
  const rage = await mkSite('Ragebait', ['ragebait.brightkumedzro.com'], { active: false, seen: true });
  const fb = async (site, rating, msg, ago, o = {}) => q`INSERT INTO feedback (site_id, rating, message, email, page_url, browser, os, device, viewport, lang, status, created_at)
    VALUES (${site.id}, ${rating}, ${msg}, ${o.email || null}, ${o.page || 'https://kofiskente.com/'}, ${o.browser || 'Chrome 120'}, ${o.os || 'Windows'}, ${o.device || 'desktop'}, ${o.vp || '1280x720'}, ${o.lang || 'en-GH'}, ${o.status || 'new'}, now() - ${ago + ' minutes'}::interval)`;
  await fb(kofi, 5, 'Love the kente stole. Checkout was slow on MTN data though, it took nearly a minute to load the payment page.', 12, { email: 'ama@example.com', page: 'https://kofiskente.com/shop/kente-stole', device: 'mobile', os: 'Android', browser: 'Chrome 120', vp: '390x844' });
  await fb(kofi, 2, 'The size guide is really hard to find. I had to leave and ask on WhatsApp.', 95, { page: 'https://kofiskente.com/shop/adinkra-tote', device: 'mobile', os: 'iOS', browser: 'Safari 17', vp: '390x844' });
  await fb(kofi, 4, 'Easy to order, thanks!', 240, { email: 'kwesi@example.com', page: 'https://kofiskente.com/cart' });
  await fb(kofi, null, 'Do you ship to Kumasi? Also can I pay with Mobile Money?', 60 * 20, { email: 'yaa@example.com', page: 'https://kofiskente.com/faq', device: 'mobile', os: 'Android' });
  await fb(kofi, 1, 'Payment failed twice and I was charged. Please help.', 60 * 26, { email: 'efua@example.com', page: 'https://kofiskente.com/checkout', device: 'mobile', os: 'Android', status: 'done' });
  await fb(kofi, 3, 'Fine, but the photos are too dark.', 60 * 50, { page: 'https://kofiskente.com/shop/bonwire-cap', device: 'tablet', os: 'iOS' });
  await fb(kofi, 5, 'Beautiful work. Arrived in two days to Takoradi!', 60 * 74, { email: 'nana@example.com', status: 'done' });
  await fb(kofi, 4, 'Great colours. Would love a dark mode.', 60 * 24 * 4, { page: 'https://kofiskente.com/' });
  await fb(kofi, 5, 'Best kente shop online.', 60 * 24 * 9, { status: 'done' });
  for (let d = 0; d < 28; d += 2) await fb(nlo, 3 + (d % 3), 'Nice tool, the Ewe characters work well.', d * 60 * 24 + 30, { page: 'https://fonts.brightkumedzro.com/' });
  await fb(nlo, 5, 'Made a font with my name in 2 minutes. Wow.', 45, { page: 'https://fonts.brightkumedzro.com/', email: 'kofi@example.com' });
  await fb(rage, 1, 'Level 3 is impossible and I love it', 60 * 30, { page: 'https://ragebait.brightkumedzro.com/' });

  // overview with data
  await page.goto(APP + '/app', { waitUntil: 'networkidle0' });
  await page.waitForSelector('.scard');
  await sleep(500);
  await shot(page, '05-overview-d', true);
  await page.setViewport(MOB); await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('.scard'); await shot(page, '05-overview-m', true);
  await page.setViewport(DESK);
  await page.goto(`${APP}/app#/site/${skills.id}`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('#checklist'); await sleep(300);
  await shot(page, '06-site-waiting-onboarding-d', true);

  // inbox
  const inbox = `${APP}/app#/site/${kofi.id}`;
  await page.goto(inbox, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.fbrow'); await sleep(400);
  await shot(page, '07-inbox-d', true);
  await page.click('.chip[data-rating="5"]'); await page.click('.chip[data-status="new"]'); await sleep(600);
  await shot(page, '08-inbox-filtered-d');
  await page.click('.chip[data-rating="5"]'); await page.click('.chip[data-status=""]'); await sleep(500);
  await page.hover('.fbrow:nth-of-type(2)'); await sleep(200);
  await shot(page, '09-inbox-hover-d');
  await page.click('.fbrow .msg'); await page.waitForSelector('.drawer'); await sleep(400);
  await shot(page, '10-inbox-drawer-d');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { document.querySelectorAll('.fbrow .chk input')[0].click(); document.querySelectorAll('.fbrow .chk input')[2].click(); }); await sleep(200);
  await shot(page, '11-inbox-bulk-d');
  await page.type('#search', 'zzzz'); await sleep(700);
  await shot(page, '12-inbox-no-results-d');
  await page.setViewport(MOB); await page.goto(inbox, { waitUntil: 'networkidle0' }); await page.waitForSelector('.fbrow'); await sleep(300);
  await shot(page, '07-inbox-m', true);
  await page.click('.fbrow .msg'); await page.waitForSelector('.drawer'); await sleep(400); await shot(page, '10-inbox-drawer-m');
  await page.setViewport(DESK);

  // widget tab
  await page.goto(`${inbox}/widget`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('.pv iframe'); await sleep(900);
  await page.click('.swatches button[data-color="#7c3aed"]'); await page.$eval('#c-label', (e) => { e.value = ''; }); await page.type('#c-label', 'Tell us'); await sleep(500);
  await shot(page, '13-widget-tab-d', true);
  await page.evaluate(() => document.querySelector('#savebar').scrollIntoView());
  await page.click('.pv .seg[aria-label="Preview device"] button[data-v="mobile"]'); await page.click('.pv .seg[aria-label="Preview page"] button[data-v="dark"]'); await sleep(700);
  await page.evaluate(() => document.querySelector('.pv').scrollIntoView({ block: 'center' }));
  await shot(page, '14-widget-preview-mobile-dark-d');
  await page.setViewport(MOB); await page.goto(`${inbox}/widget`, { waitUntil: 'networkidle0' }); await page.waitForSelector('.pv iframe'); await sleep(800); await shot(page, '13-widget-tab-m', true);
  await page.setViewport(DESK);

  // integrations, settings
  await page.goto(`${inbox}/integrations`, { waitUntil: 'networkidle0' }); await page.waitForSelector('#card-slack'); await sleep(300);
  await shot(page, '15-integrations-d', true);
  await page.setViewport(MOB); await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#card-slack'); await shot(page, '15-integrations-m', true); await page.setViewport(DESK);
  await page.goto(`${inbox}/settings`, { waitUntil: 'networkidle0' }); await page.waitForSelector('#s-name'); await shot(page, '16-settings-d', true);
  await page.goto(`${APP}/app#/site/${rage.id}`, { waitUntil: 'networkidle0' }); await page.waitForSelector('#resume'); await sleep(300); await shot(page, '17-site-paused-d');
  await page.setViewport(MOB); await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#resume'); await shot(page, '16-settings-m'); await page.setViewport(DESK);

  // the widget itself on a light and a dark host page
  const key = kofi.public_key;
  await q`UPDATE sites SET theme = ${JSON.stringify({ color: '#33adff', label: 'Feedback' })}::jsonb, domains = '{}' WHERE id = ${kofi.id}`;
  for (const mode of ['light', 'dark']) {
    const ctx = await browser.createBrowserContext();
    const c = await ctx.newPage(); await c.setViewport({ width: 1000, height: 640 });
    await c.goto(`${SITE}/?key=${key}${mode === 'dark' ? '&dark=1' : ''}`, { waitUntil: 'networkidle0' });
    await c.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
    const root = (fn) => c.evaluate(`(${fn})(document.querySelector('[data-feedback-widget]').shadowRoot)`);
    await shot(c, `18-widget-closed-${mode}`);
    await root((r) => r.querySelector('.l').click()); await sleep(1700);
    await root((r) => r.querySelector('.rb[data-v="4"]').click());
    await root((r) => { const t = r.querySelector('#m'); t.value = 'Love it, but checkout is slow on MTN data.'; t.dispatchEvent(new Event('input')); });
    await sleep(300); await shot(c, `19-widget-open-${mode}`);
    await root((r) => r.querySelector('.go').click()); await sleep(1100); await shot(c, `20-widget-success-${mode}`);
    await ctx.close();
  }
  const mc = await (await browser.createBrowserContext()).newPage(); await mc.setViewport(MOB);
  await mc.goto(`${SITE}/?key=${key}`, { waitUntil: 'networkidle0' }); await mc.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await mc.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.l').click()); await sleep(1700);
  await mc.evaluate(() => document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.rb[data-v="5"]').click()); await sleep(300);
  await shot(mc, '19-widget-open-mobile');
} catch (e) { console.error('SHOTS ERROR', e); process.exitCode = 1; }
await browser.close(); await dev.close(); process.exit(process.exitCode || 0);
