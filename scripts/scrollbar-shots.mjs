import { createRequire } from 'node:module';
import { startDev } from './dev.mjs';
const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const dev = await startDev({ quiet: true });
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', ignoreDefaultArgs: ['--hide-scrollbars'], args: ['--no-sandbox'] });
try {
  for (const theme of ['light', 'dark']) for (const mode of ['before', 'after']) {
    const p = await browser.newPage();
    await p.setViewport({ width: 1100, height: 500 });
    await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: theme }]);
    await p.goto('http://localhost:3100/', { waitUntil: 'networkidle0' });
    if (mode === 'before') await p.addStyleTag({ content: 'html,*{scrollbar-width:auto!important;scrollbar-color:auto!important}' });
    await p.evaluate(() => window.scrollTo(0, 600));
    await new Promise(r => setTimeout(r, 500));
    await p.screenshot({ path: `out/scrollbar/${mode}-${theme}.png` });
    await p.close();
  }
} finally { await browser.close(); await dev.close?.(); process.exit(0); }
