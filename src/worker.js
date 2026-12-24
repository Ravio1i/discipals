import { POOL } from './pool.js';
import { Fehler, neueGruppe, beitreten, starteChallenge, hakeAb, nimmZurueck, heuteFuer } from './kern.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fehler = (status, code, message) => json({ error: { code, message } }, status);
const te = new TextEncoder();
export const hash = async s => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(s))))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const keks = req => (req.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-s=([\w-]+)/)?.[1];

// Kennung der angemeldeten Person oder null. In der Datenbank liegt nur der Hash der Sitzung.
// DEV_USER (nur in .dev.vars, nie im Deploy) meldet beim lokalen Entwickeln ohne Login an.
export async function angemeldet(req, env, jetzt = Date.now()) {
  const s = keks(req);
  if (s) {
    const id = await env.DB.prepare('SELECT user_id FROM sessions WHERE id=? AND expires_at>?').bind(await hash(s), jetzt).first('user_id');
    if (id) return id;
  }
  if (env.DEV_USER && ['localhost', '127.0.0.1'].includes(new URL(req.url).hostname)) {
    const id = 'dev-' + env.DEV_USER.toLowerCase().replace(/[^a-z0-9]/g, '');
    await env.DB.prepare('INSERT OR IGNORE INTO users(id, name, created_at) VALUES(?,?,?)').bind(id, env.DEV_USER, jetzt).run();
    return id;
  }
  return null;
}

async function koerper(req) {
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) throw new Fehler(415, 'json_required', 'Bitte als JSON senden.');
  try { const o = await req.json(); if (o && typeof o === 'object' && !Array.isArray(o)) return o; } catch (_) {}
  throw new Fehler(400, 'json_invalid', 'Das war kein gültiges JSON.');
}

// Alles unter /api/ läuft hier, die App-Dateien liefert Cloudflare direkt aus public/.
export async function api(req, env) {
  const url = new URL(req.url), { pathname } = url, m = req.method;
  if (pathname === '/api/health' && m === 'GET') {
    let db = false;
    try { db = (await env.DB.prepare('SELECT 1 AS ok').first('ok')) === 1; } catch (_) {}
    return json({ ok: true, db });
  }
  if (pathname === '/api/pool' && m === 'GET') return json({ pool: POOL });

  // Schreiben nur von der eigenen Seite aus
  if (m !== 'GET' && req.headers.get('origin') !== url.origin) return fehler(403, 'origin_forbidden', 'Das geht nur aus der App.');
  const ich = await angemeldet(req, env);
  if (!ich) return fehler(401, 'login_required', 'Bitte melde dich an.');
  const db = env.DB;
  let t;
  if (pathname === '/api/me' && m === 'GET') return json({ id: ich, name: await db.prepare('SELECT name FROM users WHERE id=?').bind(ich).first('name') });
  if (pathname === '/api/today' && m === 'GET') return json(await heuteFuer(db, ich));
  if (pathname === '/api/groups' && m === 'POST') return json(await neueGruppe(db, ich, await koerper(req)), 201);
  if (pathname === '/api/join' && m === 'POST') return json(await beitreten(db, ich, await koerper(req)));
  if ((t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/challenges$/)) && m === 'POST') return json(await starteChallenge(db, ich, t[1], await koerper(req)), 201);
  if (t = pathname.match(/^\/api\/challenges\/([\w-]{1,40})\/checkin$/)) {
    if (m === 'PUT') return json(await hakeAb(db, ich, t[1], await koerper(req)));
    if (m === 'DELETE') return json(await nimmZurueck(db, ich, t[1]));
  }
  return fehler(404, 'not_found', 'Diese Adresse gibt es nicht.');
}

export default {
  async fetch(req, env) {
    try { return await api(req, env); }
    catch (e) {
      if (e instanceof Fehler) return fehler(e.status, e.code, e.message);
      console.error(e); return fehler(500, 'internal', 'Da ist etwas schiefgegangen.');
    }
  },
};

