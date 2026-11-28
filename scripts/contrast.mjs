// WCAG 2.x contrast check of the theme tokens in public/app/ui.css, for both themes.
//   node scripts/contrast.mjs        prints a table; exits 1 if a pair is below its target (4.5 text, 3 large text / UI)
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/app/ui.css', import.meta.url), 'utf8');
const block = (sel) => {
  const i = css.indexOf(sel + ' {');
  if (i < 0) throw new Error('no block ' + sel);
  const body = css.slice(i + sel.length + 2, css.indexOf('\n}', i));
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})\s*;/g)].map((m) => [m[1], m[2]]));
};
const themes = { light: block(':root'), dark: block(':root[data-theme="dark"]') };
// the light block only overrides nothing from dark and vice versa, so each is complete

const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const rgb = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((x) => x + x).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const lum = (h) => { const [r, g, b] = rgb(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [foreground token, background token, minimum, what it is]
const TEXT = 4.5, UI = 3;
const PAIRS = [
  ['ink', 'bg', TEXT, 'body text on page'], ['ink', 'surface', TEXT, 'text on cards'], ['ink', 'surface2', TEXT, 'text on hover rows'], ['ink', 'surface3', TEXT, 'text on selected pills'],
  ['body', 'bg', TEXT, 'secondary body text'], ['body', 'surface', TEXT, 'secondary text on cards'], ['body', 'surface3', TEXT, 'secondary text on selected'],
  ['soft', 'bg', TEXT, 'muted text on page'], ['soft', 'surface', TEXT, 'muted text on cards'], ['soft', 'surface2', TEXT, 'muted text on hover'], ['soft', 'surface3', TEXT, 'muted text on selected'],
  ['mute', 'bg', TEXT, 'quiet text (times, labels) on page'], ['mute', 'surface', TEXT, 'quiet text on cards'], ['mute', 'surface2', TEXT, 'quiet text on hover'],
  ['accent-text', 'bg', TEXT, 'links and accent text on page'], ['accent-text', 'surface', TEXT, 'accent text on cards'], ['accent-text', 'surface3', TEXT, 'accent text on selected'],
  ['leaf', 'bg', TEXT, '"Delivered" status text'], ['leaf', 'surface', TEXT, 'status text on cards'], ['bad', 'bg', TEXT, 'error text'], ['bad', 'surface', TEXT, 'error text on cards'],
  ['r1', 'surface', TEXT, 'rating word: Awful'], ['r2', 'surface', TEXT, 'rating word: Poor'], ['r3', 'surface', TEXT, 'rating word: Okay'], ['r4', 'surface', TEXT, 'rating word: Good'], ['r5', 'surface', TEXT, 'rating word: Love it'],
  ['r1', 'bg', TEXT, 'rating word on page'], ['r2', 'bg', TEXT, 'rating word on page'], ['r5', 'bg', TEXT, 'rating word on page'],
  ['bg', 'ink', TEXT, 'primary button / toast text'], ['on-accent', 'accent', TEXT, 'text on accent (badge)'], ['on-leaf', 'leaf', UI, 'check mark on green'],
  ['accent', 'bg', UI, 'accent as UI (switch, focus border, unread dot)'], ['focus', 'bg', UI, 'focus ring on page'], ['focus', 'surface', UI, 'focus ring on cards'],
  ['line2', 'bg', 1.1, 'hairline borders (decorative, not required)'], ['line3', 'bg', 1.2, 'hover borders (decorative, not required)'],
  ['r1', 'surface', UI, 'rating ring: Awful'], ['r2', 'surface', UI, 'rating ring: Poor'], ['r3', 'surface', UI, 'rating ring: Okay'], ['r4', 'surface', UI, 'rating ring: Good'], ['r5', 'surface', UI, 'rating ring: Love it'],
];

let bad = 0;
for (const [name, t] of Object.entries(themes)) {
  console.log(`\n${name.toUpperCase()} theme`);
  for (const [f, b, min, what] of PAIRS) {
    if (!t[f] || !t[b]) throw new Error(`token missing in ${name}: ${f}/${b}`);
    const r = ratio(t[f], t[b]), pass = Math.round(r * 100) / 100 >= min;
    if (!pass) bad++;
    console.log(`${pass ? 'ok  ' : 'FAIL'} ${r.toFixed(2).padStart(5)}:1 (min ${min})  ${f} ${t[f]} on ${b} ${t[b]}  - ${what}`);
  }
}
console.log(bad ? `\n${bad} pair(s) below target` : '\nall pairs meet their target');
process.exit(bad ? 1 : 0);
