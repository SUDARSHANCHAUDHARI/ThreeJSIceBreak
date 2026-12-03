// Cloudflare Pages Function: the visit counter at /api/visits.
// GET returns the count; POST adds one visit and returns the new count. The page posts at most once per browser
// per day. Counts live in the shared D1 database bound as `DB`, one row per site; the table is created on first use.

const SITE = 'icebreak'; // this site's subdomain
const HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: HEADERS });

const CREATE = 'CREATE TABLE IF NOT EXISTS counters (name TEXT PRIMARY KEY, value INTEGER NOT NULL)';
const READ = 'SELECT value FROM counters WHERE name = ?1';
const ADD = 'INSERT INTO counters (name, value) VALUES (?1, 1) ON CONFLICT(name) DO UPDATE SET value = value + 1 RETURNING value';

export async function onRequest({ request, env }) {
  if (request.method !== 'GET' && request.method !== 'POST') {
    return new Response(null, { status: 405, headers: { allow: 'GET, POST' } });
  }
  if (!env.DB) return json({ error: 'The visit counter database is not connected.' }, 503);
  try {
    await env.DB.prepare(CREATE).run();
    const stmt = env.DB.prepare(request.method === 'POST' ? ADD : READ).bind(SITE);
    const row = await stmt.first();
    return json({ count: row ? Number(row.value) : 0 });
  } catch (e) {
    return json({ error: 'The visit counter could not be read.' }, 500);
  }
}
