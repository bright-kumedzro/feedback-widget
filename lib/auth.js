import { randomBytes } from 'node:crypto';
import { sha256 } from './http.js';
import { db } from './db.js';

/* __Host- prefix: the browser only accepts it if it is Secure, Path=/ and has no Domain, so a sibling subdomain can't plant a session cookie. */
export const COOKIE = '__Host-fb_session';
export const SESSION_DAYS = 30;
export const TOKEN_MINUTES = 15;

export const normEmail = (e) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
export const validEmail = (e) => e.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(e);

/* Fails closed. ALLOWED_OWNERS (comma separated) is the allow list while it is set. With no list, nobody can sign in
   unless SIGNUP=open is set explicitly (public sign-up, after launch). */
export function allowed(email) {
  const list = (process.env.ALLOWED_OWNERS || '').split(',').map(normEmail).filter(Boolean);
  if (list.length) return list.includes(email);
  return process.env.SIGNUP === 'open';
}

/* a•••@gmail.com: the first character of the local part and the whole domain, enough to recognise your own address. */
export function maskEmail(e) {
  const [l, d] = String(e).split('@');
  return `${[...l][0] || ''}•••@${d || ''}`;
}

export const newToken = () => randomBytes(32).toString('base64url');

export const sessionCookie = (token) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export function cookieToken(req) {
  const m = new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{20,100})`).exec(req.headers.cookie || '');
  return m ? m[1] : null;
}

/* The signed-in owner, or null. Re-checks the allow list so removing someone ends their access immediately. */
export async function getOwner(req) {
  const t = cookieToken(req);
  if (!t) return null;
  const q = await db();
  const [o] = await q`SELECT o.id, o.email FROM sessions s JOIN owners o ON o.id = s.owner_id
    WHERE s.token_hash = ${sha256(t)} AND s.expires_at > now()`;
  return o && allowed(o.email) ? o : null;
}
