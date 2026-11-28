// Local server: serves public/ (with cleanUrls) and routes /api/* to the function modules, with an in-memory Postgres
// and a logged mailer. A second server on another port hosts scripts/testsite as a "customer site" that embeds the widget.
//   node scripts/dev.mjs            app on :3100, test site on :3200
// Mail is logged and also readable at GET /__dev/mail (dev only).
import { createServer } from 'node:http';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, extname, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

export async function startDev({ port = 3100, sitePort = 3200, persist = false, quiet = false } = {}) {
  process.env.APP_URL = `http://localhost:${port}`;
  process.env.SESSION_SECRET ||= 'dev-secret-dev-secret-dev-secret';
  process.env.SIGNUP ||= 'open';   // local only: open sign-up (production fails closed unless SIGNUP=open or ALLOWED_OWNERS is set)
  const { memSql } = await import('./lib/pg.mjs');
  const { __setSql } = await import('../lib/db.js');
  const { __setMailer } = await import('../lib/mail.js');
  const sql = await memSql(persist ? join(root, '.devdb') : undefined);
  __setSql(sql);
  const mails = [];
  __setMailer(async (m) => { mails.push({ ...m, at: Date.now() }); if (!quiet) console.log(`[mail] to ${m.to}: ${m.subject}\n${m.text}\n`); });

  // route table from the api/ folder: [id] = one segment, [...x] = the rest
  const routes = [];
  (function walk(dir, parts) {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (f.isDirectory()) walk(join(dir, f.name), [...parts, f.name]);
      else if (f.name.endsWith('.js')) {
        const name = f.name.slice(0, -3), segs = name === 'index' ? parts : [...parts, name];
        routes.push({ segs, file: join(dir, f.name) });
      }
    }
  })(join(root, 'api'), []);
  const rank = (r) => r.segs.reduce((n, s) => n + (s.startsWith('[...') ? 1 : s.startsWith('[') ? 10 : 100), 0);
  routes.sort((a, b) => rank(b) - rank(a));
  const mods = new Map();
  const rewrites = (JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')).rewrites || []).map((r) => ({
    re: new RegExp('^' + r.source.replace(/:\w+\*/, '(.*)') + '$'), dest: r.destination,
  }));

  function match(path) {
    const parts = path.split('/').filter(Boolean).slice(1);
    for (const r of routes) {
      const query = {};
      let ok = true, i = 0;
      for (let k = 0; k < r.segs.length; k++) {
        const s = r.segs[k];
        if (i >= parts.length) { ok = false; break; }
        // like Vercel: a [...catch-all] file matches ONE segment only
        if (s.startsWith('[')) query[s.replace('[...', '[').slice(1, -1)] = decodeURIComponent(parts[i]);
        else if (s !== parts[i]) { ok = false; break; }
        i++;
      }
      if (ok && i === parts.length) return { r, query };
    }
    return null;
  }

  function adapt(req, res) {   // the slice of Vercel's req/res the functions use
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
  }

  const app = createServer(async (req, res) => {
    const url = new URL(req.url, `http://localhost:${port}`);
    try {
      if (url.pathname === '/__dev/mail') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(mails)); }
      if (url.pathname.startsWith('/api/')) {
        let m = match(url.pathname), extra = {};
        if (!m) {   // like Vercel: the filesystem first, then vercel.json rewrites
          for (const rw of rewrites) {
            const hit = rw.re.exec(url.pathname);
            if (!hit) continue;
            const dest = new URL(rw.dest.replace(/:(\w+)\*/g, (_, n) => encodeURIComponent(hit[1] ?? '')).replace(/:\w+\*/g, ''), 'http://x');
            extra = Object.fromEntries(dest.searchParams);
            m = match(dest.pathname);
            break;
          }
        }
        if (!m) { res.statusCode = 404; return res.end('{}'); }
        const chunks = []; for await (const c of req) chunks.push(c);
        const raw = Buffer.concat(chunks).toString('utf8');
        const query = Object.fromEntries(url.searchParams); Object.assign(query, extra, m.query);
        req.query = query;
        req.body = /^application\/json/i.test(req.headers['content-type'] || '') ? (raw ? (() => { try { return JSON.parse(raw); } catch { return raw; } })() : undefined) : raw || undefined;
        adapt(req, res);
        mods.set(m.r.file, mods.get(m.r.file) || (await import(pathToFileURL(m.r.file).href)));
        return await mods.get(m.r.file).default(req, res);
      }
      if (!serveStatic(join(root, 'public'), url.pathname, res)) {   // like Vercel: unknown static paths get public/404.html with a 404 status
        res.statusCode = 404; res.setHeader('Content-Type', MIME['.html']); res.setHeader('Cache-Control', 'no-store');
        res.end(readFileSync(join(root, 'public', '404.html')));
      }
    } catch (e) { console.error('dev error', e); if (!res.headersSent) res.statusCode = 500; res.end('error'); }
  });

  const site = createServer((req, res) => { if (!serveStatic(join(root, 'scripts', 'testsite'), new URL(req.url, 'http://x').pathname, res)) { res.statusCode = 404; res.end('not found'); } });
  await new Promise((r) => app.listen(port, r));
  await new Promise((r) => site.listen(sitePort, r));
  return { app, site, mails, sql, close: () => Promise.all([new Promise((r) => app.close(r)), new Promise((r) => site.close(r))]) };
}

function serveStatic(base, pathname, res) {
  let p = decodeURIComponent(pathname);
  if (p.includes('..')) { res.statusCode = 400; res.end(); return true; }
  const cands = [p, p + '.html', join(p, 'index.html')];
  for (const c of cands) {
    const f = join(base, c);
    if (existsSync(f) && statSync(f).isFile()) {
      res.setHeader('Content-Type', MIME[extname(f)] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.end(readFileSync(f));
      return true;
    }
  }
  return false;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const d = await startDev({ persist: process.argv.includes('--persist') });
  console.log(`app        http://localhost:3100\ntest site  http://localhost:3200/?key=<site key>\nmagic links are printed here (no email is sent)`);
}
