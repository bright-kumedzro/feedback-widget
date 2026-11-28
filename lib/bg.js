/* Work that happens after the response: on Vercel it is handed to waitUntil (the function stays alive until it settles,
   the visitor is not kept waiting). Anywhere else (tests, the dev server) it is simply awaited so results are deterministic.
   The promise is always caught, so a failure here can never reach the caller. */
import { waitUntil } from '@vercel/functions';

export async function background(fn, label = 'background') {
  const run = Promise.resolve().then(fn).catch((e) => console.error(label + ' error', e?.code || e?.message));
  if (process.env.VERCEL) waitUntil(run);
  else await run;
}
