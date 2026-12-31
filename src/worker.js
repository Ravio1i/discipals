import { POOL, THEMEN } from './pool.js';
import { hash, starte, pruefe, pruefeCode, mailDa, abmelden, neueSitzung, KEIN_KEKS } from './anmeldung.js';
import * as passkey from './passkey.js';
import * as oidc from './oidc.js';
import * as wege from './wege.js';
import * as push from './push.js';
import { Fehler, neueGruppe, sortiere, beitreten, einladung, starteChallenge, hakeAb, nimmZurueck, heuteFuer, kalender, gruppenKalender, gruppe, benenneUm, aendere, bildPlatz, setzeBild, bildVon, stelleEin, stelleRhythmus, zeitraumDer, setzeAdmin, entferne, neuerLink, verlasse, loescheKonto, beende, loesche, fotoPlatz, darfFoto, fotos, schlageVor, stimme, nimmAn, verwirf } from './kern.js';

const json = (o, status = 200, kopf = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...kopf } });
const fehler = (status, code, message) => json({ error: { code, message } }, status);
const FOTO_MAX = 1024 * 1024, LOKAL = ['localhost', '127.0.0.1'];
export { hash };
const keks = req => (req.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-s=([\w-]+)/)?.[1];

// Kennung der angemeldeten Person oder null. In der Datenbank liegt nur der Hash der Sitzung.
// DEV_USER (nur in .dev.vars, nie im Deploy) meldet beim lokalen Entwickeln ohne Login an.
export async function angemeldet(req, env, jetzt = Date.now()) {
  const s = keks(req);
  if (s) {
    const id = await env.DB.prepare('SELECT user_id FROM sessions WHERE id=? AND expires_at>?').bind(await hash(s), jetzt).first('user_id');
    if (id) return id;
  }
  if (env.DEV_USER && LOKAL.includes(new URL(req.url).hostname)) {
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
export async function api(req, env, ctx) {
  const url = new URL(req.url), { pathname } = url, m = req.method;
  // Push läuft nach der Antwort weiter, damit Abhaken nicht darauf wartet
  // UHR gibt es nur in Tests: so hängen sie nicht davon ab, ob gerade Nachtruhe ist
  const jetzt = env.UHR ? env.UHR() : Date.now();
  const pushOpt = { hole: env.HOLE || fetch, absender: url.origin, ...(env.UHR ? { jetzt: env.UHR() } : {}) };
  const danach = arbeit => { const p = arbeit().catch(e => console.error('Push:', e.message)); return ctx?.waitUntil ? ctx.waitUntil(p) : p; };
  if (pathname === '/api/health' && m === 'GET') {
    let db = false;
    try { db = (await env.DB.prepare('SELECT 1 AS ok').first('ok')) === 1; } catch (_) {}
    return json({ ok: true, db });
  }
  if (pathname === '/api/pool' && m === 'GET') return json({ pool: POOL, topics: THEMEN });
  // Die Vorschau einer Einladung sieht, wer den Link hat, schon vor der Anmeldung: nur Gruppe, Zahl der Leute und Challenge (ADR-0016)
  // Der Code kommt im Körper, nie in der Adresse: Adressen stehen in den Protokollen von Cloudflare, Körper nicht.
  if (pathname === '/api/invite' && m === 'POST') {
    if (req.headers.get('origin') !== url.origin) return fehler(403, 'origin_forbidden', 'Das geht nur aus der App.');
    return json(await einladung(env.DB, (await koerper(req))?.code, jetzt));
  }

  // Anmeldung über Google und Apple. Der Rückruf von Apple ist ein POST von dessen Seite, ihn schützt der Zustands-Keks.
  let o;
  if (o = pathname.match(/^\/api\/auth\/(google|apple)\/(start|callback)$/)) {
    const form = oidc.ANBIETER[o[1]].form;
    if (o[2] === 'start' && m === 'GET') return oidc.weiter(env, o[1], url);
    if (o[2] === 'callback' && m === (form ? 'POST' : 'GET')) return oidc.rueckruf(env, o[1], req, url, { hole: env.HOLE || fetch });
    return fehler(404, 'not_found', 'Diese Adresse gibt es nicht.');
  }
  if (pathname === '/api/auth/providers' && m === 'GET') return json({ email: mailDa(env), passkey: true, ...oidc.verfuegbar(env) });
  // Schreiben nur von der eigenen Seite aus
  if (m !== 'GET' && req.headers.get('origin') !== url.origin) return fehler(403, 'origin_forbidden', 'Das geht nur aus der App.');
  const db = env.DB;
  let t;
  if (pathname === '/api/auth/email/start' && m === 'POST') return json(await starte(env, await koerper(req), { ip: req.headers.get('cf-connecting-ip') || '', lokal: LOKAL.includes(url.hostname) }));
  if (pathname === '/api/auth/email/verify' && m === 'POST') {
    const r = await pruefe(env, await koerper(req));
    return json({ in: true, new: r.neu }, 200, { 'set-cookie': r.keks });
  }
  if (pathname === '/api/auth/passkey/challenge' && m === 'POST') return json(await passkey.neueFrage(db));
  if (pathname === '/api/auth/passkey/login' && m === 'POST') {
    const sitzung = await neueSitzung(db, await passkey.pruefe(db, await koerper(req), url));
    return json({ in: true }, 200, { 'set-cookie': sitzung.keks });
  }
  if (pathname === '/api/auth/logout' && m === 'POST') { await abmelden(db, keks(req)); return json({ in: false }, 200, { 'set-cookie': KEIN_KEKS }); }
  const ich = await angemeldet(req, env);
  if (!ich) return fehler(401, 'login_required', 'Bitte melde dich an.');
  if (pathname === '/api/me' && m === 'PUT') {
    const name = typeof (t = (await koerper(req)).name) === 'string' ? t.trim().replace(/\s+/g, ' ') : '';
    if (!name || name.length > 40) throw new Fehler(422, 'field_invalid', 'Der Name passt nicht.');
    await db.prepare('UPDATE users SET name=? WHERE id=?').bind(name, ich).run();
    return json({ id: ich, name });
  }
  if (pathname === '/api/me' && m === 'GET') return json({ id: ich, name: await db.prepare('SELECT name FROM users WHERE id=?').bind(ich).first('name') });
  // Beim lokalen Entwickeln mit DEV_USER gibt es keine Sitzung, die frisch sein könnte
  const frisch = async () => { if (keks(req) || !env.DEV_USER) await wege.nurFrisch(db, keks(req)); };
  if (pathname === '/api/auth/ways' && m === 'GET') return json(await wege.liste(db, ich));
  // Konto löschen: nur kurz nach einer Anmeldung, wie alles, was den Zugang betrifft. Die Fotos gehen danach aus dem Speicher.
  if (pathname === '/api/me' && m === 'DELETE') {
    await frisch();
    // Die App nennt das Konto, das sie gezeigt hat. Hat sich in einem anderen Tab jemand anderes angemeldet, wird nichts gelöscht.
    if (req.headers.has('content-type') && (await koerper(req)).id !== ich) throw new Fehler(409, 'account_changed', 'Inzwischen ist ein anderes Konto angemeldet. Lade die Seite neu.');
    const r = await loescheKonto(db, ich);
    for (const k of r.photoKeys) await env.FOTOS?.delete(k);
    return json({ deleted: true }, 200, { 'set-cookie': KEIN_KEKS });
  }
  if (pathname === '/api/auth/email/connect' && m === 'POST') {
    await frisch();
    await wege.verbinde(db, ich, 'email', await pruefeCode(env, await koerper(req)));
    return json(await wege.liste(db, ich));
  }
  if ((t = pathname.match(/^\/api\/auth\/(google|apple)\/connect$/)) && m === 'POST') {
    await frisch();
    const z = await oidc.weiterVerbinden(env, t[1], url, ich);
    return json({ url: z.href }, 200, { 'set-cookie': z.keks });
  }
  if ((t = pathname.match(/^\/api\/auth\/ways\/(google|apple|email)$/)) && m === 'DELETE') { await frisch(); return json(await wege.trenne(db, ich, t[1])); }
  if (pathname === '/api/passkeys') {
    if (m !== 'GET') await frisch();
    if (m === 'GET') return json(await passkey.anzahl(db, ich));
    if (m === 'POST') return json(await passkey.lege(db, ich, await koerper(req), url.origin), 201);
    if (m === 'DELETE') return json(await passkey.loesche(db, ich));
  }
  if ((t = pathname.match(/^\/api\/challenges\/([\w-]{1,40})\/tease$/)) && m === 'POST') return json(await push.stupse(db, ich, t[1], await koerper(req), pushOpt));
  if (pathname === '/api/push/key' && m === 'GET') return json(await push.oeffentlich(db));
  if (pathname === '/api/push/next' && m === 'GET') return json(await push.abholen(db, ich, pushOpt.jetzt));
  if (pathname === '/api/push/settings') {
    if (m === 'GET') return json(await push.schalter(db, ich));
    if (m === 'PUT') return json(await push.stelle(db, ich, await koerper(req)));
  }
  if (pathname === '/api/push/subscribe') {
    if (m === 'POST') return json(await push.abonniere(db, ich, await koerper(req)));
    if (m === 'DELETE') return json(await push.kuendige(db, ich, await koerper(req)));
  }
  if (pathname === '/api/today' && m === 'GET') { const [h, reminders] = await Promise.all([heuteFuer(db, ich), push.lage(db, ich)]); return json({ ...h, reminders }); }
  if (pathname === '/api/calendar' && m === 'GET') return json(await kalender(db, ich));
  if (pathname === '/api/groups' && m === 'POST') return json(await neueGruppe(db, ich, await koerper(req)), 201);
  if (pathname === '/api/me/groups' && m === 'PUT') return json(await sortiere(db, ich, await koerper(req)));
  if (pathname === '/api/join' && m === 'POST') return json(await beitreten(db, ich, await koerper(req)));
  const raeume = async keys => { for (const k of keys) await env.FOTOS?.delete(k); };
  if (t = pathname.match(/^\/api\/groups\/([\w-]{1,40})$/)) {
    if (m === 'GET') return json(await gruppe(db, ich, t[1]));
    if (m === 'PUT') {
      const e = await koerper(req), out = {};
      if (e.name != null) Object.assign(out, await benenneUm(db, ich, t[1], e));
      if (e.inviteBy != null || e.editBy != null) Object.assign(out, await stelleEin(db, ich, t[1], e));
      if (e.period != null || e.periodDays != null) Object.assign(out, await stelleRhythmus(db, ich, t[1], e));
      return json(out);
    }
  }
  if (t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/members\/([\w-]{1,40})$/)) {
    if (m === 'PUT') return json(await setzeAdmin(db, ich, t[1], t[2], await koerper(req)));
    if (m === 'DELETE') return json(await entferne(db, ich, t[1], t[2]));
  }
  if ((t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/invite$/)) && m === 'POST') return json(await neuerLink(db, ich, t[1]));
  if ((t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/membership$/)) && m === 'DELETE') {
    const r = await verlasse(db, ich, t[1]); await raeume(r.photoKeys);
    return json({ left: r.left, deleted: r.deleted });
  }
  if ((t = pathname.match(/^\/api\/challenges\/([\w-]{1,40})$/)) && m === 'PUT') return json(await aendere(db, ich, t[1], await koerper(req)));
  if ((t = pathname.match(/^\/api\/challenges\/([\w-]{1,40})$/)) && m === 'DELETE') {
    // Ohne Angabe endet die Challenge und die Einträge bleiben. Mit entries=delete ist sie samt Einträgen und Fotos weg.
    if (url.searchParams.get('entries') === 'delete') { const r = await loesche(db, ich, t[1]); await raeume(r.photoKeys); return json({ deleted: true }); }
    const r = await beende(db, ich, t[1]); await raeume(r.photoKeys);
    return json({ ended: r.ended, removed: r.removed });
  }
  if ((t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/periods\/(-?\d{1,3})$/)) && m === 'GET') return json(await zeitraumDer(db, ich, t[1], +t[2]));
  if ((t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/calendar$/)) && m === 'GET') return json(await gruppenKalender(db, ich, t[1], url.searchParams.get('month')));
  // Vorschläge: vorschlagen, dafür stimmen, zur Challenge machen, zurückziehen
  if ((t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/suggestions$/)) && m === 'POST') return json(await schlageVor(db, ich, t[1], await koerper(req)), 201);
  if ((t = pathname.match(/^\/api\/suggestions\/([\w-]{1,40})\/vote$/)) && (m === 'PUT' || m === 'DELETE')) return json(await stimme(db, ich, t[1], m === 'PUT'));
  if ((t = pathname.match(/^\/api\/suggestions\/([\w-]{1,40})\/start$/)) && m === 'POST') return json(await nimmAn(db, ich, t[1]), 201);
  if ((t = pathname.match(/^\/api\/suggestions\/([\w-]{1,40})$/)) && m === 'DELETE') return json(await verwirf(db, ich, t[1]));
  if ((t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/challenges$/)) && m === 'POST') return json(await starteChallenge(db, ich, t[1], await koerper(req), jetzt), 201);
  if (t = pathname.match(/^\/api\/challenges\/([\w-]{1,40})\/checkin$/)) {
    // Fotos kommen nur über /photo dazu, nie als Schlüssel vom Gerät
    if (m === 'PUT') {
      const { note, slip } = await koerper(req), r = await hakeAb(db, ich, t[1], { note, slip }, jetzt);
      if (r.first && !r.slip) await danach(() => push.nachAbhaken(db, ich, t[1], pushOpt));
      return json(r);
    }
    if (m === 'DELETE') {
      const r = await nimmZurueck(db, ich, t[1]);
      if (r.photoKey) await env.FOTOS?.delete(r.photoKey);
      return json({ day: r.day, removed: r.removed });
    }
  }
  // Solange der Fotospeicher in einer Umgebung fehlt, gibt es dort keine Fotos
  if (!env.FOTOS && /^\/api\/(challenges\/[\w-]+\/photo|photos\/.+|groups\/[\w-]+\/image)$/.test(pathname)) throw new Fehler(503, 'photos_unavailable', 'Fotos gehen hier noch nicht.');
  // Foto hochladen hakt zugleich ab. Das Gerät verkleinert vorher und schickt ein JPEG.
  if ((t = pathname.match(/^\/api\/challenges\/([\w-]{1,40})\/photo$/)) && m === 'PUT') {
    if (req.headers.get('content-type') !== 'image/jpeg') throw new Fehler(415, 'jpeg_required', 'Bitte ein JPEG senden.');
    if (+req.headers.get('content-length') > FOTO_MAX) throw new Fehler(413, 'photo_too_large', 'Das Foto ist zu groß.');
    const bild = new Uint8Array(await req.arrayBuffer());
    if (bild.length > FOTO_MAX) throw new Fehler(413, 'photo_too_large', 'Das Foto ist zu groß.');
    if (bild.length < 4 || bild[0] !== 0xff || bild[1] !== 0xd8 || bild[2] !== 0xff) throw new Fehler(422, 'photo_invalid', 'Das ist kein JPEG.');
    // Zwischen Schreiben und Hochladen kann sich in einem anderen Tab jemand anderes angemeldet haben. Dann landet der Text nicht unter dessen Namen
    if (req.headers.has('x-account') && req.headers.get('x-account') !== ich) throw new Fehler(409, 'account_changed', 'Inzwischen ist ein anderes Konto angemeldet. Lade die Seite neu.');
    // Der Text zum Foto steht kodiert im Kopf der Anfrage, nicht in der Adresse: Adressen landen in Protokollen
    let note;
    try { note = req.headers.has('x-note') ? decodeURIComponent(req.headers.get('x-note')) : undefined; } catch (_) { throw new Fehler(422, 'field_invalid', 'Der Text passt nicht.'); }
    const key = await fotoPlatz(db, ich, t[1]);
    await env.FOTOS.put(key, bild, { httpMetadata: { contentType: 'image/jpeg' } });
    let r;
    try { r = await hakeAb(db, ich, t[1], { photoKey: key, note }); } catch (e) { await env.FOTOS.delete(key); throw e; }
    if (r.replaced) await env.FOTOS.delete(r.replaced);
    if (r.first) await danach(() => push.nachAbhaken(db, ich, t[1], pushOpt));
    return json({ day: r.day, first: r.first, photo: key });
  }
  if ((t = pathname.match(/^\/api\/photos\/(.{1,200})$/)) && m === 'GET') {
    const o = await env.FOTOS.get(await darfFoto(db, ich, decodeURIComponent(t[1])));
    if (!o) throw new Fehler(404, 'photo_not_found', 'Dieses Foto gibt es nicht.');
    return new Response(o.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
  }
  // Bild der Gruppe: wie die Fotos vom Gerät verkleinert, als JPEG, nur für Mitglieder
  if (t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/image$/)) {
    if (m === 'GET') {
      const o = await env.FOTOS.get(await bildVon(db, ich, t[1]));
      if (!o) throw new Fehler(404, 'image_not_found', 'Dieses Bild gibt es nicht.');
      return new Response(o.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
    }
    if (m === 'PUT') {
      if (req.headers.get('content-type') !== 'image/jpeg') throw new Fehler(415, 'jpeg_required', 'Bitte ein JPEG senden.');
      if (+req.headers.get('content-length') > FOTO_MAX) throw new Fehler(413, 'photo_too_large', 'Das Foto ist zu groß.');
      const bild = new Uint8Array(await req.arrayBuffer());
      if (bild.length > FOTO_MAX) throw new Fehler(413, 'photo_too_large', 'Das Foto ist zu groß.');
      if (bild.length < 4 || bild[0] !== 0xff || bild[1] !== 0xd8 || bild[2] !== 0xff) throw new Fehler(422, 'photo_invalid', 'Das ist kein JPEG.');
      const key = await bildPlatz(db, ich, t[1]);
      await env.FOTOS.put(key, bild, { httpMetadata: { contentType: 'image/jpeg' } });
      let r;
      try { r = await setzeBild(db, ich, t[1], key); } catch (e) { await env.FOTOS.delete(key); throw e; }
      if (r.replaced) await env.FOTOS.delete(r.replaced);
      return json({ id: r.id, image: r.image });
    }
    if (m === 'DELETE') {
      const r = await setzeBild(db, ich, t[1], null);
      if (r.replaced) await env.FOTOS.delete(r.replaced);
      return json({ id: r.id, image: null });
    }
  }
  if ((t = pathname.match(/^\/api\/groups\/([\w-]{1,40})\/photos$/)) && m === 'GET') return json(await fotos(db, ich, t[1]));
  return fehler(404, 'not_found', 'Diese Adresse gibt es nicht.');
}

export default {
  // Stündlich: Erinnerung am Abend für alle, die noch fehlen, und am Morgen das, was über Nacht gewartet hat
  async scheduled(_ereignis, env, ctx) {
    const opt = { hole: env.HOLE || fetch, absender: env.APP_ORIGIN || 'https://discipals.app' };
    ctx.waitUntil(push.erinnere(env.DB, opt).catch(e => console.error('Erinnerung:', e.message)));
    ctx.waitUntil(push.morgens(env.DB, opt).catch(e => console.error('Morgen:', e.message)));
  },
  async fetch(req, env, ctx) {
    try { return await api(req, env, ctx); }
    catch (e) {
      if (e instanceof Fehler) return fehler(e.status, e.code, e.message);
      console.error(e); return fehler(500, 'internal', 'Da ist etwas schiefgegangen.');
    }
  },
};

