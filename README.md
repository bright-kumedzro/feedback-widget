# Feedback

One line on your site, a small floating button, an inbox. Phase 1: dogfooded on Bright's own sites.

```html
<script src="https://feedback.brightkumedzro.com/w.js" data-site="KEY" async></script>
```

## Layout
- `src/widget.js` + `src/widget.css` -> `npm run build:widget` -> `public/w.js` (minified, CSS inlined, committed; about 9.5 KB gzipped after the "blends in" redesign; soft budget was 7.5 KB, hard limit 10 KB)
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
| `SIGNUP` | set to exactly `open` to let anyone sign in. With `ALLOWED_OWNERS` empty and `SIGNUP` not `open`, nobody can sign in (fails closed) |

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
`FEEDBACK_ALLOW_LOCAL=1` (tests and e2e only) allows localhost capture servers; it is ignored when `VERCEL` is set or `NODE_ENV=production`.
`integrationsAllowed(plan)` in `lib/deliver.js` is the one-line switch to make integrations Pro later.
Emails are built in `lib/emails.js` (preview them with `node scripts/emails-preview.mjs`). `FROM_NOREPLY` overrides the sign-in sender.
`npm test` runs `scripts/test.mjs`, `scripts/test-manage.mjs` and `scripts/test-security.mjs` (hostile tests for the abuse caps, outbound deadlines, sign-in hardening, SSRF ranges, redaction, escaping and headers).

## Inviting widget: the attention nudge
Per-site theme fields (validated in `lib/site.js`, edited in the dashboard's Widget tab, with a Replay link in the live preview):
- `nudge`: `off` | `subtle` (default) | `playful`. While the launcher is closed it says hello: about 3.5 s after the page is idle (`requestIdleCallback`) one wiggle plus a small
  teaser bubble that fades after ~4 s, then at most two more wiggles at ~45 s and ~120 s with no bubble. `playful` adds a pulse ring and shows the bubble on the first two.
- `teaser`: bubble text, up to 40 characters, plain text (set with `textContent`); empty means "Got a sec? 👋".
It stops for good (that page view) on hover, focus, open, or the bubble's x; it never runs in a hidden tab; with `prefers-reduced-motion` nothing moves and the bubble shows once, still.
Nothing is stored on the host origin: the caps are per page view. `--feedback-launcher: hidden` hides the bubble too, `--feedback-offset` lifts it. The default panel title is "Send feedback" (sites that saved a title keep it).
All visible strings are in the `T` object at the top of `src/widget.js`. `node scripts/shots-widget.mjs` writes widget screenshots to `out/widget`.

## Look: blends in, faces, dark colour

The widget is built to look like part of the host site rather than a bolted-on blue box. Per-site theme fields (validated in `lib/site.js`, edited in the dashboard's Widget tab):
- `color`: the brand colour. The launcher is a pill in this colour with a small hand-drawn smiley (`icon: "face"`, the default for new sites; `chat`, `smile` and `none` still work). Its text is white or near-black, whichever passes WCAG AA.
- `colorDark` (optional, `#rrggbb`, empty = use `color`): the launcher and accents when the page is dark. Example: a dark button on a light site and a light button on a dark one.
- `faces`: `hand` (default, five hand-drawn faces), `clean` (the same five as geometric line icons), `emoji` (the visitor's own system emoji, so they look native) or `none` (just a message box). The rating values sent are the same 1 to 5; `none` sends no rating.
- `font`: empty (default) means the host page's own font; a name loads that Google Font instead.
- `radius` (0 to 28) shapes the panel; `mode`: `light`, `dark` or `auto` ("Match page" in the dashboard).

How it blends in: when the widget loads, when the panel opens, and whenever the host changes its theme (a class, style or `data-theme` change on html or body) or the system scheme changes, it reads two things from the host page: the computed `background-color` and `color` of `<body>` (falling back to `<html>`), and the computed `font-family` of `<body>`. It never reads page text, cookies or storage. The panel's background and text are those colours; the border and soft text are mixed from them. If the host gives nothing usable (transparent, an unreadable colour format, or low contrast between its own text and background) it falls back to clean neutrals: light `#ffffff / #161616 / #e6e5e1 / #5f5f5c`, dark `#141414 / #f1f1ef / #2a2a2a / #a7a7a3`. In `auto` mode the page counts as dark when its body background is dark (or, with no background, its text is light), else the system `prefers-color-scheme`. The panel is flat: no gradients, a 1 px border and a soft shadow. The brand colour is used only on the launcher, the selected face with its ring and name, Send, focus rings and the thanks check; if it is too close to the panel colour to see, accents fall back to the text colour.

### Configure the owner's two sites (set these in the dashboard's Widget tab)
| Site | Colour | Button colour in dark mode | Face style | Icon | Font | Corner radius |
| --- | --- | --- | --- | --- | --- | --- |
| Portfolio, www.brightkumedzro.com | `#0a72cc` | `#33adff` | Hand-drawn | Hand-drawn smile | Match my site (empty) | 20 |
| Ŋlɔ, fonts.brightkumedzro.com | `#161616` | `#f4f4f5` | Hand-drawn | Hand-drawn smile | Match my site (empty) | 20 |

Leave Panel theme on "Match page", keep the label "Feedback", and set the title to "Send feedback" if the saved one is older. The same values as theme JSON: `{"color":"#0a72cc","colorDark":"#33adff","faces":"hand","icon":"face","font":"","radius":20}` and `{"color":"#161616","colorDark":"#f4f4f5","faces":"hand","icon":"face","font":"","radius":20}`. Nothing is applied to production by the code in this repo.

## Sitting on top of your own buttons

The launcher honours two CSS custom properties set on the host page's `:root` (they inherit into the widget's shadow root):

```css
:root { --feedback-offset: 56px; }      /* lift the bottom-left / bottom-right launcher and panel above your own bar */
:root { --feedback-launcher: hidden; }  /* hide the launcher while your own bottom sheet is open; remove it to show it again */
```

On phones (480 px and narrower) the launcher also hides itself while the feedback panel is open. The same note, with a Copy button, is in the dashboard's Widget tab.

## Light and dark theme

The site (landing, dashboard, sign-in, 404) has a light and a dark theme, the same token system as brightkumedzro.com. `public/theme.js` (loaded first in every `<head>`, so there is no flash) sets `data-theme` on `<html>` from the saved choice (`localStorage.theme`) or, with none, the system setting, live. Tokens live at the top of `public/app/ui.css`; `node scripts/contrast.mjs` checks WCAG AA for both themes (part of `npm test`). Illustrations come in two sets: `public/illus/*.svg` (dark) and `public/illus/light/*.svg`. The embeddable widget and the emails keep their own theming.

## Abuse limits and hardening
- Rate-limit keys bucket IPv6 by /64 (`ipBucket` in `lib/http.js`); IPv4 stays per address.
- Per site and hour: 10 alert emails, 30 integration deliveries; overall 300 alert emails an hour and 200 sign-in emails an hour.
  Past a cap the feedback is still stored; only the push is skipped.
- Post-response work (alerts, integrations, the sign-in mail) runs through `waitUntil` from `@vercel/functions` on Vercel and is awaited elsewhere.
- Outbound requests have a hard overall deadline and a 2 KB response cap. "Send test" is limited to 5 a minute per owner.
- Session cookie is `__Host-fb_session`. The sign-in page shows the masked address before the button is pressed.
- Webhooks send `X-Feedback-Signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">`; receivers should reject timestamps older than 5 minutes (sample in the Integrations tab).
- Stored page URLs have secret-looking path segments replaced with `:redacted`.
- Before public sign-up opens: add BotID or Cloudflare Turnstile to the submit endpoint.

## Roadmap
- TODO: account deletion and a per-site feedback retention setting (feedback is kept until the owner deletes it).
