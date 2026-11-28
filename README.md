# Feedback

One line on your site, a small floating button, an inbox. Phase 1: dogfooded on Bright's own sites.

```html
<script src="https://feedback.brightkumedzro.com/w.js" data-site="KEY" async></script>
```

## Layout
- `src/widget.js` -> `npm run build:widget` -> `public/w.js` (minified, committed; about 4.8 KB gzipped, budget 10 KB)
- `public/` landing (`index.html`), dashboard (`app.html`, `app/`), favicon. `vercel.json` sets `outputDirectory: public`.
- `api/auth/[action].js` email-link sign-in (request, verify, logout)
- `api/owner.js` dashboard API (vercel.json rewrites `/api/owner/:path*` to it, as Vercel's catch-all only matches one segment) (sites, feedback, CSV export), session + ownership on every query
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

## Site management and integrations
Settings tab: edit name and domains, pause/resume (a paused site's config answers 410, so the widget renders nothing, and
submits are refused; config is cached 60 s), delete by typing the site name (feedback and integrations cascade).
Integrations tab: generic signed webhooks, Slack, Discord. All outbound calls go through `lib/ssrf.js` (https, port 443,
no IP literals or internal names, every DNS answer must be public, connection pinned to the vetted address, no redirects).
`FEEDBACK_ALLOW_LOCAL=1` (tests and e2e only; never set it in Vercel) allows localhost capture servers.
`integrationsAllowed(plan)` in `lib/deliver.js` is the one-line switch to make integrations Pro later.
Emails are built in `lib/emails.js` (preview them with `node scripts/emails-preview.mjs`). `FROM_NOREPLY` overrides the sign-in sender.
`npm test` runs `scripts/test.mjs` and `scripts/test-manage.mjs`.
