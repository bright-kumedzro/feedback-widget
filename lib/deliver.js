/* Sends new feedback to a site's integrations (generic webhook, Slack, Discord). Used by the submit endpoint and "Send test".
   Each delivery: 5 s timeout, one retry, result recorded on the integration, never throws. */
import { createHmac, randomBytes } from 'node:crypto';
import { safePost } from './ssrf.js';
import { APP_URL } from './http.js';

export const KINDS = ['webhook', 'slack', 'discord'];
/* The one place integrations are gated by plan. Free is allowed during phase 1; to make them Pro, return plan === 'pro'. */
export const integrationsAllowed = (plan) => true;   // eslint-disable-line no-unused-vars

export const newSecret = () => 'whsec_' + randomBytes(24).toString('base64url');
/* Stripe-style: X-Feedback-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">. The timestamp is signed, so a receiver can
   refuse old deliveries (replays); see the verifier sample in the dashboard. */
export const sign = (secret, raw, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex')}`;

export function maskUrl(u) {
  try { const x = new URL(u); return `${x.protocol}//${x.host}/…${u.slice(-4)}`; } catch { return '…'; }
}

const FACES = ['', '😠', '🙁', '😐', '🙂', '😍'];
const NAMES = ['', 'Awful', 'Poor', 'Okay', 'Good', 'Love it'];
const cut = (s, n) => { s = String(s ?? ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const inbox = (site) => `${APP_URL()}/app#/site/${site.id}`;
const ratingText = (r) => (r ? `${FACES[r]} ${r}/5 ${NAMES[r]}` : 'No rating');
const device = (f) => [f.device, f.os, f.browser].filter(Boolean).join(' · ');

export function webhookBody(event, site, f) {
  return JSON.stringify({
    event,
    site: { id: site.id, name: site.name },
    feedback: {
      id: f.id, rating: f.rating ?? null, message: f.message ?? '', email: f.email ?? null, page_url: f.page_url ?? '',
      browser: f.browser ?? '', os: f.os ?? '', device: f.device ?? '', viewport: f.viewport ?? '', lang: f.lang ?? '',
      created_at: f.created_at instanceof Date ? f.created_at.toISOString() : f.created_at,
    },
  });
}

/* Slack treats & < > as control characters in mrkdwn (links, @mentions, <!channel>), so they are the only ones to escape. */
export const slackEsc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function slackBody(site, f, test) {
  const head = `${f.rating ? FACES[f.rating] : '💬'} *${slackEsc(cut(site.name, 80))}*${f.rating ? ` · ${f.rating}/5 ${NAMES[f.rating]}` : ''}${test ? ' · _test_' : ''}`;
  const meta = [f.page_url && slackEsc(cut(f.page_url, 200)), device(f) && slackEsc(device(f)), f.email && `from ${slackEsc(cut(f.email, 120))}`].filter(Boolean);
  const blocks = [
    { type: 'section', text: { type: 'mrkdwn', text: head } },
    { type: 'section', text: { type: 'mrkdwn', text: slackEsc(cut(f.message || '(no message)', 2800)) } },
  ];
  if (meta.length) blocks.push({ type: 'context', elements: [{ type: 'mrkdwn', text: meta.join('  ·  ') }] });
  blocks.push({ type: 'actions', elements: [{ type: 'button', text: { type: 'plain_text', text: 'View in inbox' }, url: inbox(site) }] });
  return JSON.stringify({ text: slackEsc(`New feedback on ${site.name}: ${ratingText(f.rating)}. ${cut(f.message, 200)}`), blocks });
}

/* Discord renders markdown in embeds, including [text](url) masked links; escape every markdown character so feedback text stays text (pings are off separately via allowed_mentions). */
export const discordEsc = (s) => String(s ?? '').replace(/[\\*_~`|>[\]()#<-]/g, '\\$&');

export function discordBody(site, f, test) {
  const fields = [{ name: 'Rating', value: ratingText(f.rating), inline: true }];
  if (f.page_url) fields.push({ name: 'Page', value: discordEsc(cut(f.page_url, 1000)), inline: false });
  if (device(f)) fields.push({ name: 'Device', value: discordEsc(cut(device(f), 1000)), inline: true });
  if (f.email) fields.push({ name: 'Email', value: discordEsc(cut(f.email, 1000)), inline: true });
  return JSON.stringify({
    allowed_mentions: { parse: [] },   // @everyone, @here and <@id> in feedback text can never ping anyone
    embeds: [{
      title: discordEsc(cut(site.name + (test ? ' (test)' : ''), 256)),
      url: inbox(site),
      description: cut(discordEsc(f.message || '(no message)'), 4000),
      color: 0x33adff,
      fields,
      timestamp: f.created_at instanceof Date ? f.created_at.toISOString() : f.created_at || new Date().toISOString(),
    }],
  });
}

export function buildRequest(integ, site, f, event = 'feedback.created') {
  const test = event === 'feedback.test';
  if (integ.kind === 'slack') return { body: slackBody(site, f, test), headers: { 'Content-Type': 'application/json' } };
  if (integ.kind === 'discord') return { body: discordBody(site, f, test), headers: { 'Content-Type': 'application/json' } };
  const body = webhookBody(event, site, f);
  return { body, headers: { 'Content-Type': 'application/json', 'User-Agent': 'Feedback-Webhook/1', 'X-Feedback-Event': event, 'X-Feedback-Signature': sign(integ.secret || '', body) } };
}

/* One integration: up to two attempts (a retry after a failure or a 5xx/429), 5 s each. Returns { ok, error? }. */
export async function deliverOne(integ, site, f, { event, timeoutMs = 5000, retryDelayMs = 400 } = {}) {
  const { body, headers } = buildRequest(integ, site, f, event);
  let error = '';
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await safePost(integ.url, body, headers, { timeoutMs });
      if (r.status >= 200 && r.status < 300) return { ok: true };
      error = `HTTP ${r.status}`;
      if (r.status < 500 && r.status !== 429) break;   // a 4xx will not get better by asking again
    } catch (e) { error = cut(e.message || 'failed', 100); }
    if (attempt === 0) await new Promise((r) => setTimeout(r, retryDelayMs));
  }
  return { ok: false, error };
}

async function record(q, id, res) {
  await q`UPDATE integrations SET last_status = ${res.ok ? 'ok' : 'failed'}, last_at = now(), last_error = ${res.ok ? null : res.error} WHERE id = ${id}`;
}

/* Fan out a new feedback to every enabled integration. Never throws; waits at most `capMs` so the visitor is not kept waiting. */
export async function deliverAll(q, site, f, { capMs = 8000, ...opts } = {}) {
  try {
    if (!integrationsAllowed(site.plan)) return;
    const list = await q`SELECT id, kind, url, secret FROM integrations WHERE site_id = ${site.id} AND enabled`;
    if (!list.length) return;
    const work = Promise.allSettled(list.map(async (i) => record(q, i.id, await deliverOne(i, site, f, opts))));
    await Promise.race([work, new Promise((r) => setTimeout(r, capMs))]);
  } catch (e) { console.error('deliver error', e?.message); }
}

export const SAMPLE = (site) => ({
  id: '00000000-0000-4000-8000-000000000000', rating: 5, message: 'This is a test message from Feedback. If you can read it, the integration works.',
  email: 'visitor@example.com', page_url: 'https://example.com/pricing', browser: 'Chrome 120', os: 'Windows', device: 'desktop', viewport: '1280x720', lang: 'en-GH',
  created_at: new Date().toISOString(),
});
