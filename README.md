# Feedback

One line on your site, a small floating button, an inbox. Phase 1: dogfooded on Bright's own sites.

```html
<script src="https://feedback.brightkumedzro.com/w.js" data-site="KEY" async></script>
```

## Layout
- `src/widget.js` -> `npm run build:widget` -> `public/w.js` (minified, committed; about 4.8 KB gzipped, budget 10 KB)
- `public/` landing (`index.html`), dashboard (`app.html`, `app/`), favicon. `vercel.json` sets `outputDirectory: public`.
- `api/auth/[action].js` email-link sign-in (request, verify, logout)
- `api/owner/[...path].js` dashboard API (sites, feedback, CSV export), session + ownership on every query
- `api/w/[key].js` public widget config; `api/w/[key]/feedback.js` public submit
- `lib/` db (Neon, tables created on first use), http helpers, auth, mail (Resend over fetch), site rules, CSV
- `scripts/` `test.mjs` (unit, in-memory Postgres), `dev.mjs` (local server), `e2e.mjs` (Chrome), `build.mjs`

## Environment
| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon Postgres (set by the Vercel integration) |
| `SESSION_SECRET` | 16+ random chars; salts rate-limit hashes |
| `RESEND_API_KEY` | sends sign-in links and feedback alerts |
| `FROM_EMAIL` | optional, default `Feedback <feedback@brightkumedzro.com>` |
| `APP_URL` | optional, default `https://feedback.brightkumedzro.com`; used in emailed links |
| `ALLOWED_OWNERS` | comma-separated emails; while set, only they can sign in (phase 1) |

## Plans and limits
`sites.plan` is `free` or `pro`, changed by hand in the database for now (`UPDATE sites SET plan = 'pro' WHERE ...`).
Only `pro` hides the badge; the server decides, the embed cannot. Free: 50 stored feedback per month and 300 submissions
a day per site, 10 an hour per visitor. Past the monthly cap, submit answers 429 `{"error":"cap"}`, the widget still
says thanks, and the dashboard shows how many were missed.

## Local
`npm install`, `npm test`, `npm run dev` (app :3100, a separate-origin customer site :3200, in-memory DB, sign-in links
printed in the console and at `/__dev/mail`), `npm run e2e` (screenshots in `out/shots`).
