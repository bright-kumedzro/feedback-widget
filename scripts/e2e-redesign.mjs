// E2E for the "blends in" widget redesign: face styles, host colours and font, dark mode, contrast, flat panel, keyboard, and the dashboard control.
// node scripts/e2e-redesign.mjs   (E2E_PORT moves the servers; default 3530 / 3630). Screenshots: out/shots/R-*.png
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { startDev } from './dev.mjs';

const require = createRequire('c:/Users/BrightKumedzro/Downloads/Projects/Development/holeshot/package.json');
const puppeteer = require('puppeteer-core');
const SHOTS = new URL('../out/shots/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
mkdirSync(SHOTS, { recursive: true });
const PORT = +process.env.E2E_PORT || 3530;
const dev = await startDev({ quiet: true, port: PORT, sitePort: PORT + 100 });
const APP = 'http://localhost:' + PORT, SITE = 'http://localhost:' + (PORT + 100);
let fails = 0;
const ok = (c, m) => { console.log(c ? 'ok  ' : 'FAIL', m); if (!c) { fails++; process.exitCode = 1; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox'] });
const shot = async (p, name) => { await p.screenshot({ path: `${SHOTS}R-${name}.png` }); console.log('     shot R-' + name); };
const sr = (pg) => (fn, ...a) => pg.evaluate(`(${fn})(document.querySelector('[data-feedback-widget]').shadowRoot, ...${JSON.stringify(a)})`);
const num = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number);
const lumOf = (a) => { const x = a.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * x[0] + 0.7152 * x[1] + 0.0722 * x[2]; };
const crOf = (a, b) => { const p = lumOf(a), q = lumOf(b); return (Math.max(p, q) + 0.05) / (Math.min(p, q) + 0.05); };

// sample host pages (local stand-ins, nothing from production): colours and fonts the widget has to blend into
const HOSTS = {
  serif: { bg: '#fbfaf7', fg: '#2b2118', font: 'Georgia, "Times New Roman", serif', name: "Kofi's Kente Shop", line: 'Handmade stoles, totes and caps from Bonwire.' },
  dark: { bg: '#121212', fg: '#ececec', font: 'Arial, Helvetica, sans-serif', name: 'Night Market', line: 'Open late. Good food, better company.' },
  folio: { bg: '#f6f6f4', fg: '#161616', font: '"Segoe UI", system-ui, sans-serif', name: 'Designer, owner, builder.', line: 'Working at the intersection of product design, product ownership, brand identity and programme management.' },
  foliodark: { bg: '#0c0c0c', fg: '#f1f1ef', font: '"Segoe UI", system-ui, sans-serif', name: 'Designer, owner, builder.', line: 'Working at the intersection of product design, product ownership, brand identity and programme management.' },
  nglo: { bg: '#ffffff', fg: '#161616', font: 'Georgia, serif', name: 'Ŋlɔ', line: 'Fonts for Ghanaian languages. Type it, copy it, ship it.' },
  nglodark: { bg: '#0f0f10', fg: '#f4f4f5', font: 'Georgia, serif', name: 'Ŋlɔ', line: 'Fonts for Ghanaian languages. Type it, copy it, ship it.' },
  clear: { bg: 'transparent', fg: 'oklch(0.3 0 0)', font: 'Verdana, sans-serif', name: 'Transparent body', line: 'No background colour on body or html, and a text colour the widget cannot read as rgb().' },
};
const hostUrl = (h, key, color) => `${SITE}/host.html?` + new URLSearchParams({ bg: h.bg, fg: h.fg, font: h.font, name: h.name, line: h.line, key, ...(color ? { color } : {}) });

const posts = [];
async function newHost(ctx, hostName, key, { color, w = 1000, h = 720, motion } = {}) {
  const p = await ctx.newPage();
  await p.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  if (motion) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: motion }]);
  await p.setRequestInterception(true);
  p.on('request', (r) => {
    const u = r.url();
    if (u.includes('fonts.googleapis.com')) return r.abort();
    if (r.method() === 'POST' && u.endsWith('/feedback')) { try { posts.push(JSON.parse(r.postData())); } catch {} }
    r.continue();
  });
  p.on('pageerror', (e) => { console.log('pageerror', e.message); fails++; });
  await p.goto(hostUrl(HOSTS[hostName], key, color), { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => document.querySelector('[data-feedback-widget]'));
  await sleep(150);
  return p;
}
const openPanel = async (p) => { await sr(p)((r) => r.querySelector('.l').click()); await sleep(450); };

try {
  // sign in once, to own the sites and to see the dashboard
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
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
  const base = { color: '#0a72cc', colorDark: '#33adff', icon: 'face', radius: 20, nudge: 'off', label: 'Feedback' };
  const sites = {};
  for (const f of ['hand', 'clean', 'emoji', 'none']) sites[f] = await mk('Style ' + f, { ...base, faces: f });
  const NAMES = ['Bad', 'Poor', 'Okay', 'Good', 'Great'];

  // ---- every face style on a light serif host and a dark sans host
  for (const [hn, scheme] of [['serif', 'light'], ['dark', 'dark']]) {
    for (const f of ['hand', 'clean', 'emoji', 'none']) {
      const ctx = await browser.createBrowserContext();
      const p = await newHost(ctx, hn, sites[f].public_key);
      const S = sr(p), tag = `${f}-${scheme}`;
      await shot(p, `${tag}-1-launcher`);
      const L = await S((r) => { const l = r.querySelector('.l'), cs = getComputedStyle(l); return { bg: cs.backgroundColor, fg: cs.color, svg: !!l.querySelector('.fc'), label: r.querySelector('.lb').textContent, pill: cs.borderRadius }; });
      ok(L.svg && L.label === 'Feedback' && parseFloat(L.pill) >= 23, `${tag}: launcher is a pill with the hand-drawn face and its label`);
      ok(crOf(num(L.bg), num(L.fg)) >= 4.5, `${tag}: launcher text contrast ${crOf(num(L.bg), num(L.fg)).toFixed(2)}:1 (AA)`);
      const wantBg = scheme === 'dark' ? [51, 173, 255] : [10, 114, 204];
      ok(num(L.bg).join() === wantBg.join(), `${tag}: launcher uses ${scheme === 'dark' ? 'colorDark' : 'color'} (${L.bg})`);
      await openPanel(p);
      const info = await S((r) => {
        const pn = r.querySelector('.p'), cs = getComputedStyle(pn), bis = [...r.querySelectorAll('*')].filter((e) => getComputedStyle(e).backgroundImage !== 'none').map((e) => e.className || e.tagName);
        const rb = [...r.querySelectorAll('.rb')];
        return {
          bg: cs.backgroundColor, bi: cs.backgroundImage, anyBi: bis, font: getComputedStyle(r.querySelector('.ti')).fontFamily, bw: cs.borderTopWidth, radius: cs.borderTopLeftRadius,
          title: r.querySelector('.ti').textContent, sub: r.querySelector('.sb').textContent, rbN: rb.length, labels: rb.map((b) => b.getAttribute('aria-label')), roles: rb.map((b) => b.getAttribute('role')).join(),
          group: r.querySelector('[role=radiogroup]')?.hidden, msgShown: r.querySelector('.rw').getBoundingClientRect().height > 20, badge: !r.querySelector('.b').hidden,
          svgs: rb.filter((b) => b.querySelector('.fc')).length, emo: rb.map((b) => b.querySelector('.e')?.textContent || '').join(''), jn: r.querySelector('.jn').hidden, fg: cs.color,
        };
      });
      const hostBg = hn === 'serif' ? [251, 250, 247] : [18, 18, 18];
      ok(num(info.bg).join() === hostBg.join(), `${tag}: panel takes the host page background (${info.bg})`);
      ok(info.bi === 'none' && info.anyBi.length === 0, `${tag}: no gradients or background images anywhere in the panel (${info.anyBi.join() || 'none'})`);
      ok(info.bw === '1px' && info.radius === '20px', `${tag}: 1px border, radius from the theme (${info.radius})`);
      ok(info.title === 'Send feedback' && info.sub === (f === 'none' ? 'We read every message.' : 'Tap a face. We read every message.'), `${tag}: title and line`);
      ok(info.badge, `${tag}: badge shows for a free site`);
      if (hn === 'serif') ok(/Georgia/.test(info.font), `${tag}: panel inherits the host's serif font (${info.font})`);
      else ok(/Arial/.test(info.font), `${tag}: panel inherits the host's sans font (${info.font})`);
      if (f === 'none') {
        ok(info.rbN === 0 && info.group === true && info.msgShown && info.jn === true, `${tag}: no faces, the message box is open straight away`);
      } else {
        ok(info.rbN === 5 && info.labels.join() === NAMES.join() && info.roles === 'radio,radio,radio,radio,radio', `${tag}: five radio buttons labelled Bad, Poor, Okay, Good, Great`);
        ok(f === 'emoji' ? info.emo === '😠🙁😐🙂😍' && info.svgs === 0 : info.svgs === 5 && !info.emo, `${tag}: ${f === 'emoji' ? 'system emoji as text' : 'drawn SVG faces'}`);
        ok(!info.msgShown, `${tag}: the message box opens after a face is picked`);
        await S((r) => r.querySelector('.rb[data-v="4"]').click()); await sleep(600);
        const sel = await S((r) => { const b = r.querySelector('.rb[aria-checked=true]'), cs = getComputedStyle(b), pa = getComputedStyle(r.querySelector('.p')); return { lb: b.getAttribute('aria-label'), nm: getComputedStyle(b.querySelector('.nm')).display, ring: getComputedStyle(b.querySelector('.rn')).display, col: cs.color, ph: r.querySelector('#m').placeholder, shown: r.querySelector('.rw').getBoundingClientRect().height > 60, bg: pa.backgroundColor, em: r.querySelector('#e').placeholder }; });
        ok(sel.lb === 'Good' && sel.nm === 'block' && sel.ring === 'block' && sel.shown, `${tag}: picking Good shows its name, the scribbled ring and the message box`);
        ok(sel.ph === 'What made you pick that? (optional)' && sel.em === "Your email, if you'd like a reply", `${tag}: friendly prompts (${sel.ph})`);
        if (f !== 'emoji') ok(crOf(num(sel.col), num(sel.bg)) >= 3, `${tag}: selected face colour has contrast ${crOf(num(sel.col), num(sel.bg)).toFixed(1)}:1 against the panel`);
      }
      await S((r, none) => { const t = r.querySelector('#m'); t.value = none ? 'Just a message, no face.' : 'The size guide was easy to find.'; t.dispatchEvent(new Event('input')); }, f === 'none');
      await shot(p, `${tag}-2-open`);
      // submit and check the payload
      const before = posts.length; await sleep(1500);   // the API refuses anything sent under 1.5 s after the panel opened
      ok(await S((r) => !r.querySelector('.go').disabled), `${tag}: Send is enabled`);
      await S((r) => r.querySelector('.go').click());
      await p.waitForFunction(() => !document.querySelector('[data-feedback-widget]').shadowRoot.querySelector('.ok').hidden, { timeout: 8000 });
      const body = posts[before];
      ok(body && (f === 'none' ? body.rating === null && body.message === 'Just a message, no face.' : body.rating === 4 && body.message.startsWith('The size guide')), `${tag}: submitted payload ${JSON.stringify({ rating: body?.rating })}`);
      if (scheme === 'light') await shot(p, `${tag}-3-thanks`);
      await ctx.close();
    }
  }
  const rows = await q`SELECT rating, message FROM feedback ORDER BY created_at`;
  ok(rows.filter((x) => x.rating === 4).length === 6 && rows.filter((x) => x.rating === null && x.message.startsWith('Just a message')).length === 2, 'the API stored rating 4 for the three face styles (twice) and no rating for "none"');

  // ---- keyboard: arrow keys behave as a radio group, in every drawn style
  for (const f of ['hand', 'clean', 'emoji']) {
    const ctx = await browser.createBrowserContext();
    const p = await newHost(ctx, 'serif', sites[f].public_key), S = sr(p);
    await openPanel(p);
    await S((r) => r.querySelector('.rb').focus());
    await p.keyboard.press('ArrowRight');
    ok(await S((r) => r.querySelector('.rb[aria-checked=true]')?.getAttribute('aria-label') === 'Poor' && r.activeElement.getAttribute('aria-label') === 'Poor'), `${f}: ArrowRight selects the next face and moves focus`);
    await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft');
    ok(await S((r) => r.querySelector('.rb[aria-checked=true]')?.getAttribute('aria-label') === 'Great'), `${f}: ArrowLeft wraps round to Great`);
    ok(await S((r) => [...r.querySelectorAll('.rb')].filter((b) => b.tabIndex === 0).length === 1 && r.querySelector('.rb[tabindex="0"]').getAttribute('aria-checked') === 'true'), `${f}: only the selected face is in the tab order`);
    await S((r) => { const b = r.querySelector('.rb[aria-checked=true]'); b.focus(); });
    ok(await S((r) => { const cs = getComputedStyle(r.activeElement); return cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2; }), `${f}: focus is visible (outline)`);
    await ctx.close();
  }

  // ---- reduced motion: no ring animation, ring still fully drawn
  {
    const ctx = await browser.createBrowserContext();
    const p = await newHost(ctx, 'serif', sites.hand.public_key, { motion: 'reduce' }), S = sr(p);
    await openPanel(p); await S((r) => r.querySelector('.rb[data-v="2"]').click()); await sleep(300);
    ok(await S((r) => { const path = r.querySelector('.rb[aria-checked=true] .rn path'), cs = getComputedStyle(path); return cs.animationName === 'none' && cs.strokeDasharray === 'none' && getComputedStyle(r.querySelector('.rb[aria-checked=true] .nm')).animationName === 'none'; }), 'reduced motion: the ring and label appear without animation');
    await ctx.close();
  }

  // ---- dark mode: the page flips theme while open, and the launcher / accents follow (colorDark)
  {
    const ctx = await browser.createBrowserContext();
    const p = await newHost(ctx, 'serif', sites.hand.public_key), S = sr(p);
    const read = () => S((r) => { const l = getComputedStyle(r.querySelector('.l')), pn = getComputedStyle(r.querySelector('.p')); return { l: l.backgroundColor, lt: l.color, p: pn.backgroundColor }; });
    const a = await read();
    await openPanel(p); await S((r) => r.querySelector('.rb[data-v="4"]').click());
    await p.evaluate(() => document.body.classList.add('dk')); await sleep(900);
    const b = await read();
    ok(num(a.l).join() === '10,114,204' && num(b.l).join() === '51,173,255', `dark mode: launcher goes from ${a.l} to ${b.l} when the host page goes dark`);
    ok(num(b.p).join() === '18,18,18', `dark mode: the open panel follows the host (${b.p})`);
    ok(await S((r) => { const c = getComputedStyle(r.querySelector('.rb[aria-checked=true]')).color; return c === 'rgb(51, 173, 255)'; }), 'dark mode: the selected face uses colorDark');
    ok(crOf(num(b.l), num(b.lt)) >= 4.5, `dark mode: launcher contrast ${crOf(num(b.l), num(b.lt)).toFixed(1)}:1`);
    await p.evaluate(() => document.body.classList.remove('dk')); await sleep(900);
    ok(num((await read()).l).join() === '10,114,204', 'dark mode: and back to the light colour');
    await ctx.close();
    // the system scheme decides when the page paints nothing of its own
    const c2 = await browser.createBrowserContext(), p2 = await newHost(c2, 'clear', sites.hand.public_key);
    await p2.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await sleep(900);
    ok(num((await sr(p2)((r) => getComputedStyle(r.querySelector('.l')).backgroundColor))).join() === '10,114,204', 'transparent host, light system: light colour');
    await p2.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]); await sleep(900);
    ok(num((await sr(p2)((r) => getComputedStyle(r.querySelector('.l')).backgroundColor))).join() === '51,173,255', 'transparent host, system goes dark: the widget follows');
    await openPanel(p2);
    ok(await sr(p2)((r) => getComputedStyle(r.querySelector('.p')).backgroundColor) === 'rgb(20, 20, 20)', 'no usable host colours: the panel falls back to the clean dark neutrals #141414');
    await c2.close();
  }

  // ---- explicit panel mode wins over the host; theme.font overrides the inherited font
  {
    const sd = await mk('Forced dark', { ...base, faces: 'hand', mode: 'dark', font: 'Merriweather' });
    const ctx = await browser.createBrowserContext(), p = await newHost(ctx, 'serif', sd.public_key), S = sr(p);
    await openPanel(p);
    const v = await S((r) => { const pn = getComputedStyle(r.querySelector('.p')); return { bg: pn.backgroundColor, fg: pn.color, f: getComputedStyle(r.querySelector('.ti')).fontFamily, l: getComputedStyle(r.querySelector('.l')).backgroundColor }; });
    ok(v.bg === 'rgb(20, 20, 20)' && v.fg === 'rgb(241, 241, 239)' && v.l === 'rgb(51, 173, 255)', `mode "dark" on a light page: dark neutrals and colorDark (${v.bg})`);
    ok(/Merriweather/.test(v.f), `theme.font overrides the host font (${v.f})`);
    await ctx.close();
  }

  // ---- launcher text colour is chosen for contrast, for any brand colour
  {
    const bad = [];
    for (const col of ['#33adff', '#0a72cc', '#161616', '#f4f4f5', '#ffe14d', '#e8590c', '#7c3aed', '#16a34a', '#ef4444', '#767676', '#5b5b5b', '#bdbdbd', '#00b4d8', '#ff0066']) {
      const ctx = await browser.createBrowserContext(), p = await newHost(ctx, 'serif', sites.hand.public_key, { color: col });
      const v = await sr(p)((r) => { const cs = getComputedStyle(r.querySelector('.l')); return [cs.backgroundColor, cs.color]; });
      const c = crOf(num(v[0]), num(v[1]));
      if (c < 4.5) bad.push(col + ' ' + c.toFixed(2));
      await ctx.close();
    }
    ok(bad.length === 0, 'launcher text is white or near-black with AA contrast on 14 brand colours' + (bad.length ? ': ' + bad : ''));
  }

  // ---- a brand colour too close to the panel (a near-white button on a white panel) keeps readable accents
  {
    const sl = await mk('Pale brand', { ...base, color: '#f4f4f5', colorDark: '', faces: 'hand' });
    const ctx = await browser.createBrowserContext(), p = await newHost(ctx, 'nglo', sl.public_key), S = sr(p);
    await openPanel(p); await S((r) => r.querySelector('.rb[data-v="5"]').click()); await sleep(300);
    const v = await S((r) => { const b = getComputedStyle(r.querySelector('.rb[aria-checked=true]')).color, g = getComputedStyle(r.querySelector('.go')); return { b, gb: g.backgroundColor, gc: g.color, bg: getComputedStyle(r.querySelector('.p')).backgroundColor }; });
    ok(crOf(num(v.b), num(v.bg)) >= 3 && crOf(num(v.gb), num(v.bg)) >= 3 && crOf(num(v.gb), num(v.gc)) >= 4.5, `a pale brand colour on a white panel still gives visible accents (face ${v.b}, send ${v.gb})`);
    await ctx.close();
  }

  // ---- screenshots: the two real configs on local stand-ins for the sites
  {
    const folio = await mk('Portfolio', { color: '#0a72cc', colorDark: '#33adff', faces: 'hand', icon: 'face', font: '', radius: 20, nudge: 'off' });
    const nglo = await mk('Nglo fonts', { color: '#161616', colorDark: '#f4f4f5', faces: 'hand', icon: 'face', font: '', radius: 20, nudge: 'off' });
    for (const [site, tag, hl, hd] of [[folio, 'portfolio', 'folio', 'foliodark'], [nglo, 'nglo', 'nglo', 'nglodark']]) for (const [hn, sch] of [[hl, 'light'], [hd, 'dark']]) {
      const ctx = await browser.createBrowserContext(), p = await newHost(ctx, hn, site.public_key, { w: 1280, h: 800 }), S = sr(p);
      await shot(p, `${tag}-${sch}-1-launcher`);
      await openPanel(p); await S((r) => r.querySelector('.rb[data-v="4"]').click()); await sleep(700);
      await shot(p, `${tag}-${sch}-2-open`);
      if (tag === 'nglo') {
        const v = await S((r) => [getComputedStyle(r.querySelector('.l')).backgroundColor, getComputedStyle(r.querySelector('.l')).color]);
        ok(crOf(num(v[0]), num(v[1])) >= 4.5, `${tag}-${sch}: launcher ${v[0]} / ${v[1]} is AA`);
      }
      await ctx.close();
    }
  }

  // ---- mobile bottom sheet in the new layout
  {
    const ctx = await browser.createBrowserContext(), p = await newHost(ctx, 'serif', sites.hand.public_key, { w: 390, h: 844 }), S = sr(p);
    await openPanel(p); await S((r) => r.querySelector('.rb[data-v="2"]').click()); await sleep(600);
    const m = await S((r) => { const b = r.querySelector('.p').getBoundingClientRect(); return { l: b.left, r: innerWidth - b.right, sw: r.querySelector('.p').scrollWidth, cw: r.querySelector('.p').clientWidth, send: r.querySelector('.go').getBoundingClientRect().width }; });
    ok(m.l === 0 && m.r === 0 && m.sw <= m.cw && m.send > 300, 'phone: full-width sheet, nothing overflows, Send fills the row');
    await shot(p, 'hand-mobile-open');
    await ctx.close();
  }

  // ---- the dashboard: Face style control, dark button colour, live preview
  {
    await page.setViewport({ width: 1360, height: 1000 });
    await page.goto(`${APP}/app#/site/${sites.hand.id}/widget`, { waitUntil: 'networkidle0' });
    await page.waitForSelector('#faces-sec');
    await page.waitForFunction(() => document.querySelector('iframe')?.contentDocument?.querySelector('[data-feedback-widget]'));
    await sleep(600);
    const pv = () => page.evaluate(() => { const r = document.querySelector('iframe').contentDocument.querySelector('[data-feedback-widget]').shadowRoot; return { n: r.querySelectorAll('.rb').length, svg: r.querySelectorAll('.rb .fc').length, emo: r.querySelectorAll('.rb .e').length, msg: r.querySelector('.rw').getBoundingClientRect().height > 20 }; });
    ok(await page.$$eval('#faces-sec .fchoice', (b) => b.map((x) => x.lastChild.textContent).join('|')) === 'Hand-drawn|Clean lines|Emoji|No faces', 'dashboard: Face style offers hand-drawn, clean, emoji, none');
    ok(await page.$eval('#faces-sec', (e) => !e.querySelector('select') && e.querySelector('[role=group]')?.getAttribute('aria-labelledby') === 'faces-lb' && [...e.querySelectorAll('.fchoice')].every((b) => b.hasAttribute('aria-pressed'))), 'dashboard: Face style is a custom accessible control (no native select)');
    ok(await page.$$eval('#faces-sec .fchoice', (bs) => bs.every((b) => b.querySelector('.fprev').children.length > 0)), 'dashboard: each option previews its faces');
    ok((await pv()).svg === 5, 'preview starts on hand-drawn faces');
    for (const [v, check] of [['clean', (s) => s.svg === 5], ['emoji', (s) => s.emo === 5 && s.svg === 0], ['none', (s) => s.n === 0 && s.msg], ['hand', (s) => s.svg === 5]]) {
      await page.click(`#faces-sec .fchoice[data-v="${v}"]`); await sleep(500);
      const s = await pv();
      ok(check(s) && await page.$eval(`#faces-sec .fchoice[data-v="${v}"]`, (b) => b.getAttribute('aria-pressed') === 'true'), `dashboard: choosing "${v}" updates the live preview ${JSON.stringify(s)}`);
    }
    await page.click('#faces-sec .fchoice[data-v="clean"]');
    ok(await page.$eval('#cd-hex', (e) => e.value === '#33adff'), 'dashboard: "Button colour in dark mode" shows the saved value');
    await page.$eval('#cd-hex', (e) => { e.value = ''; }); await page.type('#cd-hex', '#f4f4f5'); await sleep(200);
    await page.$eval('#save-theme', (b) => b.click()); await sleep(900);
    const saved = (await q`SELECT theme FROM sites WHERE id = ${sites.hand.id}`)[0].theme;
    ok(saved.faces === 'clean' && saved.colorDark === '#f4f4f5', 'dashboard: Save stores faces and colorDark ' + JSON.stringify({ f: saved.faces, d: saved.colorDark }));
    await page.click('#cd-clear'); await sleep(200);
    await page.$eval('#save-theme', (b) => b.click()); await sleep(900);
    ok((await q`SELECT theme FROM sites WHERE id = ${sites.hand.id}`)[0].theme.colorDark === '', 'dashboard: clearing the dark colour saves an empty value');
    await page.click('#faces-sec .fchoice[data-v="hand"]'); await sleep(500);
    await page.$eval('#faces-sec', (e) => e.scrollIntoView({ block: 'start' })); await sleep(400);
    await shot(page, 'dashboard-face-style');
    await page.evaluate(() => { localStorage.theme = 'light'; }); await page.reload({ waitUntil: 'networkidle0' }); await page.waitForSelector('#faces-sec'); await sleep(900);
    await page.$eval('#faces-sec', (e) => e.scrollIntoView({ block: 'start' })); await sleep(400);
    await shot(page, 'dashboard-face-style-light');
    const evil = await page.evaluate(async (id) => (await Promise.all([{ faces: 'x;}' }, { colorDark: 'red;}body{display:none' }].map((t) => fetch(`/api/owner/sites/${id}`, { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ theme: t }) }).then((r) => r.status)))), sites.hand.id);
    ok(evil.join() === '400,400', 'dashboard API: an invalid faces or colorDark value is refused (400)');
  }
} catch (e) {
  console.error('E2E ERROR', e); process.exitCode = 1;
} finally {
  await browser.close();
  await dev.close();
}
console.log(fails || process.exitCode ? 'REDESIGN E2E had failures' : 'REDESIGN E2E all passed');
process.exit(process.exitCode || 0);
