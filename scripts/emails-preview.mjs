// Renders both emails to out/*.html and screenshots them at 1000 px and 390 px. node scripts/emails-preview.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { signInEmail, alertEmail } from '../lib/emails.js';

const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const out = new URL('../out/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(out, { recursive: true });

const signin = signInEmail({ link: 'https://feedback.brightkumedzro.com/signin?token=Zx9kQ2mV7pLr0TnYb3HcWd8JfAeUo5GsRiXl1NvBtMw', minutes: 15 });
const alert = alertEmail({
  site: { id: '3b1c7f0e-0000-4000-8000-000000000001', name: "Kofi's Kente Shop" },
  f: { rating: 4, message: 'Love the kente stole. Checkout was slow on MTN data though.\nCould you add Mobile Money?', email: 'ama@example.com', page: 'https://kofiskente.com/cart', device: 'mobile', os: 'Android', browser: 'Chrome 120' },
  link: 'https://feedback.brightkumedzro.com/app#/site/3b1c7f0e-0000-4000-8000-000000000001', at: new Date('2026-11-28T11:42:00Z'),
});
// absolute image URL points at production; swap to the local file so the screenshot shows the real mark
const local = (h) => h.replace('https://feedback.brightkumedzro.com/email-mark.png', new URL('../public/email-mark.png', import.meta.url).href);
const files = { 'email-signin': signin.html, 'email-alert': alert.html };
for (const [n, h] of Object.entries(files)) writeFileSync(out + n + '.html', local(h));
writeFileSync(out + 'email-signin.txt', signin.text); writeFileSync(out + 'email-alert.txt', alert.text);

const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files'] });
for (const n of Object.keys(files)) {
  for (const [label, w] of [['desktop', 1000], ['390', 390]]) {
    const p = await b.newPage();
    await p.setViewport({ width: w, height: 800, deviceScaleFactor: 2 });
    await p.goto('file:///' + out.replace(/\\/g, '/') + n + '.html');
    await p.screenshot({ path: `${out}${n}-${label}.png`, fullPage: true });
    await p.close();
  }
}
await b.close();
console.log('rendered to', out);
