// Renders public/mark.svg to public/email-mark.png (144 px, shown at 40 px in emails). node scripts/brand-assets.mjs
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const svg = readFileSync(new URL('../public/mark.svg', import.meta.url), 'utf8');
const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new' });
const p = await b.newPage();
await p.setViewport({ width: 144, height: 144 });
await p.setContent(`<body style="margin:0;background:transparent">${svg.replace('width="32" height="32"', 'width="144" height="144"')}</body>`);
writeFileSync(new URL('../public/email-mark.png', import.meta.url), await p.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 144, height: 144 } }));
// a contact sheet at the sizes it is used
await p.setViewport({ width: 400, height: 120 });
await p.setContent(`<body style="margin:0;background:#0c0c0c;display:flex;gap:20px;align-items:center;padding:20px">${[16, 24, 40, 72].map((s) => `<div style="width:${s}px">${svg.replace('width="32" height="32"', `width="${s}" height="${s}"`)}</div>`).join('')}<div style="background:#fff;padding:14px">${svg.replace('width="32" height="32"', 'width="40" height="40"')}</div></body>`);
writeFileSync(new URL('../out/mark-sheet.png', import.meta.url), await p.screenshot());
await b.close();
