// The widget's face drawings, for the dashboard (the Face style control and its preview). The same paths as src/widget.js; stroke = currentColor.
// Built with createElementNS, never innerHTML.
const OUT = 'M24.6 5.6c10.1-.2 18 7.9 18.1 18 .2 10.5-7.6 18.9-18.1 19.1C14.2 43 5.8 35.1 5.6 24.9 5.4 14.6 13.4 6.1 23.6 5.7c1.4 0 2.9.1 4.2.5';
const HAND = [
  [['M13.9 17.4c2.3.4 4.4 1.4 6 2.9', 'M34 17.2c-2.4.5-4.4 1.5-6 3'], ['M17.2 23.1h.1', 'M30.6 23.1h.1'], 'M15.9 34.6c2.4-4.1 13.4-4.6 16.4.1'],
  [0, ['M17.4 22.4h.1', 'M30.5 22.2h.1'], 'M17.2 33.1c3-2.4 11-2.6 13.9.3'],
  [0, ['M17.3 22.2h.1', 'M30.6 22.3h.1'], 'M17.4 31.2c4.6.6 9.3-.4 13.6.2'],
  [0, ['M17.3 21.9h.1', 'M30.6 21.8h.1'], 'M16.4 28.6c2.7 4.8 12.7 5.1 15.3-.4'],
  [0, ['M14.9 22.4c1.1-2.3 4.1-2.4 5.2-.1', 'M27.9 22.2c1.1-2.3 4.1-2.3 5.2 0'], 'M15.6 27.3c.9 8.5 15.9 8.8 17-.3-5.7 1.3-11.3 1.4-17 .3z'],
];
const CLEAN = [
  [['M14.5 17l6 2.6', 'M33.5 17l-6 2.6'], ['M17.5 23.5h.1', 'M30.5 23.5h.1'], 'M16.5 35q7.5-7 15 0'],
  [0, ['M17.5 22h.1', 'M30.5 22h.1'], 'M17 33q7-5 14 0'],
  [0, ['M17.5 22h.1', 'M30.5 22h.1'], 'M17.5 32h13'],
  [0, ['M17.5 21.5h.1', 'M30.5 21.5h.1'], 'M16.5 28q7.5 8 15 0'],
  [0, ['M14.5 23q3-4.5 6 0', 'M27.5 23q3-4.5 6 0'], 'M15.5 28h17a8.5 8.5 0 0 1-17 0z'],
];
export const EMOJI = ['😠', '🙁', '😐', '🙂', '😍'];
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, attrs) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };

/* style: 'hand' | 'clean'; i: 0..4 (Bad..Great). Returns an <svg class="fc"> in currentColor. */
export function faceSvg(style, i) {
  const f = (style === 'clean' ? CLEAN : HAND)[i];
  const s = el('svg', { class: 'fc', viewBox: '0 0 48 48', 'aria-hidden': 'true' });
  s.append(style === 'clean' ? el('circle', { cx: 24, cy: 24, r: 19 }) : el('path', { d: OUT }));
  for (const d of [...(f[0] || []), ...f[1], f[2]]) s.append(el('path', { d, ...(/h\.1$/.test(d) ? { class: 'dt' } : {}) }));
  return s;
}
