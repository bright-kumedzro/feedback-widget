import { randomBytes } from 'node:crypto';
import { sha256 } from './http.js';
import { db } from './db.js';

export const COOKIE = 'fb_session';
export const SESSION_DAYS = 30;
export const TOKEN_MINUTES = 15;

export const normEmail = (e) => (typeof e === 'string' ? e.trim().toLowerCase() : '');
export const validEmail = (e) => e.length <= 254 && /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/.test(e);

/* ALLOWED_OWNERS (comma separated) closes sign-up while it is set; unset means anyone may sign in. */
export function allowed(email) {
  const list = (process.env.ALLOWED_OWNERS || '').split(',').map(normEmail).filter(Boolean);
  return list.length === 0 || list.includes(email);
}

export const newToken = () => randomBytes(32).toString('base64url');

const secureCookie = () => (process.env.APP_URL || 'https://').startsWith('https');
export const sessionCookie = (token) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secureCookie() ? '; Secure' : ''}`;
export const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie() ? '; Secure' : ''}`;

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
