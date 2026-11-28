/* Neon Postgres over the serverless HTTP driver (the Vercel integration sets DATABASE_URL). Tables are created on
   first use. Every query anywhere in this project is a tagged template, so values are always parameters. */

const DB_URL = () => process.env.DATABASE_URL || process.env.POSTGRES_URL;

let sql = null, ready = null;
export function __setSql(fn) { sql = fn; ready = null; }   // tests and the dev server swap in an in-memory Postgres

const SCHEMA = [
  (q) => q`CREATE TABLE IF NOT EXISTS owners (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now())`,
  (q) => q`CREATE TABLE IF NOT EXISTS login_tokens (
    token_hash text PRIMARY KEY,
    email text NOT NULL,
    expires_at timestamptz NOT NULL,
    used_at timestamptz)`,
  (q) => q`CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now())`,
  (q) => q`CREATE TABLE IF NOT EXISTS sites (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id uuid NOT NULL REFERENCES owners(id),
    public_key text NOT NULL UNIQUE,
    name text NOT NULL,
    domains text[] NOT NULL DEFAULT '{}',
    theme jsonb NOT NULL DEFAULT '{}',
    plan text NOT NULL DEFAULT 'free',
    alert_email boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now())`,
  // who can see a site: today only its creator, later teammates (sites.owner_id stays the original owner)
  (q) => q`CREATE TABLE IF NOT EXISTS site_members (
    site_id uuid NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    owner_id uuid NOT NULL REFERENCES owners(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'owner',
    PRIMARY KEY (site_id, owner_id))`,
  (q) => q`CREATE TABLE IF NOT EXISTS feedback (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id uuid NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    rating smallint,
    message text NOT NULL DEFAULT '',
    email text,
    page_url text, browser text, os text, device text, viewport text, lang text,
    status text NOT NULL DEFAULT 'new',
    created_at timestamptz NOT NULL DEFAULT now())`,
  (q) => q`CREATE INDEX IF NOT EXISTS feedback_site_created ON feedback (site_id, created_at DESC)`,
  (q) => q`CREATE INDEX IF NOT EXISTS members_owner ON site_members (owner_id)`,
  // rate limits and counters: key is a salted hash, never a raw IP or email. 
  (q) => q`CREATE TABLE IF NOT EXISTS rate (
    key text NOT NULL,
    window_start timestamptz NOT NULL,
    n int NOT NULL DEFAULT 0,
    PRIMARY KEY (key, window_start))`,
  // phase 1.1: pause switch and per-site integrations. ALTER is a no-op on fresh installs and the upgrade on live ones.
  (q) => q`ALTER TABLE sites ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true`,
  (q) => q`CREATE TABLE IF NOT EXISTS integrations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    site_id uuid NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
    kind text NOT NULL,
    url text NOT NULL,
    secret text,
    enabled boolean NOT NULL DEFAULT true,
    last_status text, last_at timestamptz, last_error text,
    created_at timestamptz NOT NULL DEFAULT now())`,
  (q) => q`CREATE INDEX IF NOT EXISTS integrations_site ON integrations (site_id)`,
  // phase 1.2: when the widget first asked for its config ("snippet installed")
  (q) => q`ALTER TABLE sites ADD COLUMN IF NOT EXISTS last_config_at timestamptz`,
];
// "migrated" = the newest column exists; every step is idempotent, so older databases just run the whole list once

export async function db() {
  if (!sql) {
    const url = DB_URL();
    if (!url) throw Object.assign(new Error('database not configured'), { code: 'NO_DB' });
    const { neon } = await import('@neondatabase/serverless');
    sql = neon(url);
  }
  const q = sql;
  ready ??= (async () => {
    const [r] = await q`SELECT 1 AS t FROM information_schema.columns WHERE table_name = 'sites' AND column_name = 'last_config_at' AND table_schema = current_schema()`;
    if (r?.t) return;
    for (const step of SCHEMA) await step(q);
  })().catch((e) => { ready = null; throw e; });
  await ready;
  return q;
}
