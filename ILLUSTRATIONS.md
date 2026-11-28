# Illustrations (Storyset)

The empty and error states use illustrations from [Storyset](https://storyset.com) by Freepik, downloaded by hand in
the brand blue `#33adff` (Storyset's terms: no scraping; free use needs the attribution, which is in the landing footer
and the dashboard sidebar: "Illustrations by Storyset" → https://storyset.com).

The originals live in `../illustrations/`. `scripts/illus-dark.mjs` turns them into the files in `public/illus/`:
it drops any layer with words that would mislead (e.g. "PAGE NOT FOUND"), and recolours them for the dark UI:
outlines become light ink, dark fills (hair, clothes) become a readable slate, pale scenery becomes a subtle dark grey.
Brand blue and skin tones are untouched.

    node scripts/illus-dark.mjs ../illustrations public/illus --dark

| File | Used for | Storyset original | Layers dropped |
| --- | --- | --- | --- |
| `no-sites.svg` | no sites yet | Launching (Pana) | |
| `no-feedback.svg` | no feedback yet | Sent Message (Amico) | |
| `no-integrations.svg` | no integrations | 404 Error Page not Found with people connecting a plug (Bro) | Text |
| `no-results.svg` | filters with no results | Oil lamp (Rafiki) | |
| `link-expired.svg` | sign-in link expired or used | Time flies (Rafiki) | |
| `error.svg` | generic error | 504 Error Gateway Timeout (Bro) | Text |
| `offline.svg` | offline | No connection (Rafiki) | |
| `paused.svg` | paused site | Press pause (Pana) | |
| `not-found.svg` | 404 page | 404 error with portals (Pana) | |
| `too-many.svg` | rate limited (429) | Error 429 (Rafiki) | |

Not used: Documents (Rafiki).
