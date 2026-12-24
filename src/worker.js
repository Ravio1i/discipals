import { POOL } from './pool.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fehler = (status, code, message) => json({ error: { code, message } }, status);

// Alles unter /api/ läuft hier, die App-Dateien liefert Cloudflare direkt aus public/.
export async function api(req, env) {
  const { pathname } = new URL(req.url);
  if (pathname === '/api/health' && req.method === 'GET') {
    let db = false;
    try { db = (await env.DB.prepare('SELECT 1 AS ok').first('ok')) === 1; } catch (_) {}
    return json({ ok: true, db });
  }
  if (pathname === '/api/pool' && req.method === 'GET') return json({ pool: POOL });
  return fehler(404, 'not_found', 'Diese Adresse gibt es nicht.');
}

export default {
  async fetch(req, env) {
    try { return await api(req, env); }
    catch (e) { console.error(e); return fehler(500, 'internal', 'Da ist etwas schiefgegangen.'); }
  },
};
