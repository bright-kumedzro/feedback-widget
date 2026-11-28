// Minifies src/widget.js into public/w.js and reports the gzipped size (target: under 10 KB).
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

await build({ entryPoints: ['src/widget.js'], outfile: 'public/w.js', bundle: false, minify: true, target: 'es2018', legalComments: 'none', charset: 'utf8' });
const buf = readFileSync('public/w.js');
const gz = gzipSync(buf, { level: 9 }).length;
console.log(`public/w.js  ${buf.length} bytes, ${gz} bytes gzipped (${(gz / 1024).toFixed(2)} KB)`);
if (gz > 10 * 1024) { console.error('over the 10 KB budget'); process.exitCode = 1; }
