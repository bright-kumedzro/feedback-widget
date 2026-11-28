// Minifies src/widget.js (with src/widget.css minified and inlined as __CSS__) into public/w.js and reports the gzipped size (target: about 7.5 KB, hard limit 10 KB).
import { build, transform } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const css = (await transform(readFileSync('src/widget.css', 'utf8'), { loader: 'css', minify: true })).code.trim();
await build({ entryPoints: ['src/widget.js'], outfile: 'public/w.js', bundle: false, minify: true, target: 'es2018', legalComments: 'none', charset: 'utf8', define: { __CSS__: JSON.stringify(css) } });
const buf = readFileSync('public/w.js');
const gz = gzipSync(buf, { level: 9 }).length;
console.log(`public/w.js  ${buf.length} bytes, ${gz} bytes gzipped (${(gz / 1024).toFixed(2)} KB)`);
if (gz > 10 * 1024) { console.error('over the 10 KB budget'); process.exitCode = 1; }
