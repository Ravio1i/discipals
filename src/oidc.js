// Anmeldung mit Google und Apple (OpenID Connect, Code-Ablauf). Nichts ist fest auf eine Adresse gelegt:
// die Rückruf-Adresse ist immer <aufgerufene Adresse>/api/auth/<anbieter>/callback, so gehen dev und Produktion.
import { Fehler, zufall } from './kern.js';
import { hash, neueSitzung } from './anmeldung.js';
import { verbinde } from './wege.js';

const te = new TextEncoder(), td = new TextDecoder();
const b64 = p => btoa(String.fromCharCode(...new Uint8Array(p))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

export const ANBIETER = {
  google: {
    auth: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', jwks: 'https://www.googleapis.com/oauth2/v3/certs',
    iss: ['https://accounts.google.com', 'accounts.google.com'], scope: 'openid email profile', form: false,
    // Nur für eigene Adressen steht Google selbst gerade. Eine fremde war einmal bestätigt, kann heute aber jemand anderem gehören
    // (https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
    eigene: c => /@gmail\.com$/i.test(c.email) || !!c.hd,
    da: env => !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), id: env => env.GOOGLE_CLIENT_ID, geheim: async env => env.GOOGLE_CLIENT_SECRET,
  },
  apple: {
    // Apple schickt die Antwort als Formular (POST) von seiner Seite, sonst gibt es weder Name noch Adresse
    auth: 'https://appleid.apple.com/auth/authorize', token: 'https://appleid.apple.com/auth/token', jwks: 'https://appleid.apple.com/auth/keys',
    iss: ['https://appleid.apple.com'], scope: 'name email', form: true,
    // Adressen von Apple selbst, auch die verborgenen (neue seit 2026 unter private.icloud.com)
    eigene: c => /@(icloud\.com|me\.com|mac\.com|private\.icloud\.com|privaterelay\.appleid\.com)$/i.test(c.email),
    da: env => !!(env.APPLE_SERVICES_ID && env.APPLE_TEAM_ID && env.APPLE_KEY_ID && env.APPLE_PRIVATE_KEY), id: env => env.APPLE_SERVICES_ID, geheim: appleGeheimnis,
  },
};
export const verfuegbar = env => Object.fromEntries(Object.entries(ANBIETER).map(([n, a]) => [n, a.da(env)]));

// Apple will statt eines festen Geheimnisses ein kurzlebiges, mit dem privaten Schlüssel (.p8) signiertes Token
async function appleGeheimnis(env, jetzt = Date.now()) {
  const pem = env.APPLE_PRIVATE_KEY.replace(/-----[^-]+-----|\s/g, '');
  const key = await crypto.subtle.importKey('pkcs8', Uint8Array.from(atob(pem), c => c.charCodeAt(0)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const kopf = b64(te.encode(JSON.stringify({ alg: 'ES256', kid: env.APPLE_KEY_ID }))), s = Math.floor(jetzt / 1000);
  const inhalt = b64(te.encode(JSON.stringify({ iss: env.APPLE_TEAM_ID, iat: s, exp: s + 300, aud: 'https://appleid.apple.com', sub: env.APPLE_SERVICES_ID })));
  return `${kopf}.${inhalt}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(`${kopf}.${inhalt}`)))}`;
}

const keksName = '__Host-o';
const keks = (wert, form, sekunden) => `${keksName}=${wert}; Path=/; Secure; HttpOnly; SameSite=${form ? 'None' : 'Lax'}; Max-Age=${sekunden}`;
const liesKeks = req => (req.headers.get('cookie') || '').match(/(?:^|;\s*)__Host-o=([\w-]+)/)?.[1];
const nonce = state => hash('nonce|' + state);
function anbieter(env, name) {
  const a = ANBIETER[name];
  if (!a) throw new Fehler(404, 'not_found', 'Diese Adresse gibt es nicht.');
  if (!a.da(env)) throw new Fehler(503, 'provider_unconfigured', 'Diese Anmeldung ist noch nicht eingerichtet.');
  return a;
}

// Schritt 1: weiter zum Anbieter. Der Zustand liegt als Keks im Browser und kommt im Rückruf zurück.
async function ziel(env, name, url) {
  const a = anbieter(env, name), state = zufall(32);
  const z = new URL(a.auth);
  z.search = new URLSearchParams({ client_id: a.id(env), redirect_uri: `${url.origin}/api/auth/${name}/callback`, response_type: 'code', scope: a.scope, state, nonce: await nonce(state), ...(a.form ? { response_mode: 'form_post' } : {}) });
  return { href: z.href, state, keks: keks(state, a.form, 600) };
}
export async function weiter(env, name, url) {
  const z = await ziel(env, name, url);
  return new Response(null, { status: 302, headers: { location: z.href, 'set-cookie': z.keks, 'cache-control': 'no-store' } });
}
// Dasselbe für jemanden, der schon angemeldet ist und den Anbieter dazunimmt. Zu welchem Konto, steht in der Datenbank:
// Beim Rückruf von Apple schickt der Browser den Keks der Sitzung nicht mit.
export async function weiterVerbinden(env, name, url, userId, jetzt = Date.now()) {
  const z = await ziel(env, name, url);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM login_links WHERE expires_at<?').bind(jetzt),
    env.DB.prepare('INSERT INTO login_links(state, user_id, expires_at) VALUES(?,?,?)').bind(await hash(z.state), userId, jetzt + 6e5),
  ]);
  return z;
}
async function verbindetFuer(db, state, jetzt) {
  const id = await hash(state), z = await db.prepare('SELECT user_id, expires_at FROM login_links WHERE state=?').bind(id).first();
  if (!z) return null;
  const da = (await db.prepare('DELETE FROM login_links WHERE state=?').bind(id).run()).meta.changes === 1;
  if (!da || z.expires_at <= jetzt) throw new Error('verbinden abgelaufen');
  return z.user_id;
}

let schluesselLager = {};
async function schluessel(a, kid, hole, jetzt) {
  let l = schluesselLager[a.jwks];
  if (!l || l.bis < jetzt || !l.keys.some(k => k.kid === kid)) {
    const r = await hole(a.jwks);
    if (!r.ok) throw new Error('jwks');
    l = schluesselLager[a.jwks] = { bis: jetzt + 36e5, keys: (await r.json()).keys || [] };
  }
  return l.keys.find(k => k.kid === kid && k.kty === 'RSA');
}
export const leereLager = () => { schluesselLager = {}; };

// Prüft das ID-Token: Signatur (RS256), Aussteller, Empfänger, Ablauf und die Einmal-Zahl
export async function pruefeToken(a, token, { clientId, erwartet, hole, jetzt }) {
  const t = String(token).split('.');
  if (t.length !== 3) throw new Error('form');
  const kopf = JSON.parse(td.decode(unb64(t[0]))), c = JSON.parse(td.decode(unb64(t[1])));
  if (kopf.alg !== 'RS256') throw new Error('alg');
  const jwk = await schluessel(a, kopf.kid, hole, jetzt);
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64(t[2]), te.encode(`${t[0]}.${t[1]}`))) throw new Error('signatur');
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!a.iss.includes(c.iss) || aud.length !== 1 || aud[0] !== clientId || !(c.exp * 1000 > jetzt - 6e4) || c.nonce !== erwartet || typeof c.sub !== 'string' || !c.sub) throw new Error('inhalt');
  return c;
}

// Schritt 2: der Rückruf. Tauscht den Code gegen das ID-Token, prüft es und meldet an.
export async function rueckruf(env, name, req, url, { hole = fetch, jetzt = Date.now() } = {}) {
  const a = anbieter(env, name), kopf = new Headers({ 'cache-control': 'no-store' });
  kopf.append('set-cookie', keks('', a.form, 0));
  const zurueck = (ok, grund = 'failed') => { kopf.set('location', ok ? '/#heute' : `/?login=${grund}#profil`); return new Response(null, { status: 302, headers: kopf }); };
  try {
    const p = a.form ? new URLSearchParams(await req.text()) : url.searchParams, state = liesKeks(req);
    if (!state || p.get('state') !== state || !p.get('code')) return zurueck(false);
    const r = await hole(a.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code: p.get('code'), redirect_uri: `${url.origin}/api/auth/${name}/callback`, client_id: a.id(env), client_secret: await a.geheim(env, jetzt) }) });
    if (!r.ok) return zurueck(false);
    const c = await pruefeToken(a, (await r.json()).id_token, { clientId: a.id(env), erwartet: await nonce(state), hole, jetzt });
    const angemeldet = await verbindetFuer(env.DB, state, jetzt);
    if (angemeldet) {
      try { await verbinde(env.DB, angemeldet, name, c.sub); } catch (e) { if (e instanceof Fehler) return zurueck(false, e.code === 'way_taken' ? 'taken' : 'exists'); throw e; }
      return zurueck(false, 'connected');
    }
    // Apple nennt den Namen nur beim allerersten Mal, als JSON im Formular
    let anzeige = typeof c.name === 'string' ? c.name : c.given_name;
    if (!anzeige && a.form && p.get('user')) { try { const u = JSON.parse(p.get('user')); anzeige = [u.name?.firstName, u.name?.lastName].filter(Boolean).join(' '); } catch (_) {} }
    const email = (c.email_verified === true || c.email_verified === 'true') && typeof c.email === 'string' ? c.email.trim().toLowerCase() : null;
    const userId = await konto(env.DB, name, c.sub, email, !!email && a.eigene(c), anzeige, jetzt);
    if (!userId) return zurueck(false, 'confirm');
    kopf.append('set-cookie', (await neueSitzung(env.DB, userId, jetzt)).keks);
    return zurueck(true);
  } catch (e) {
    if (e instanceof Fehler) throw e;
    console.error('Anmeldung über', name, 'gescheitert:', e.message);
    return zurueck(false);
  }
}

// Findet das Konto zum Anbieter. Sonst hängt es sich an ein Konto mit derselben Adresse, aber nur, wenn der Anbieter für sie
// geradesteht (eigene). Sonst kommt null zurück: Die Person meldet sich erst mit dem Code aus der Mail an und verbindet dann.
// Gibt es zur Adresse noch kein Konto, entsteht ein neues.
async function konto(db, name, sub, email, eigene, anzeige, jetzt) {
  let userId = await db.prepare('SELECT user_id FROM identities WHERE provider=? AND subject=?').bind(name, sub).first('user_id');
  if (userId) return userId;
  if (email) userId = await db.prepare("SELECT user_id FROM identities WHERE provider='email' AND subject=?").bind(email).first('user_id');
  if (userId && !eigene) return null;
  const neu = !userId, saetze = [];
  if (neu) {
    userId = zufall();
    const n = (typeof anzeige === 'string' && anzeige.trim().replace(/\s+/g, ' ').slice(0, 40)) || (email ? email.split('@')[0].slice(0, 40) : 'Neu');
    saetze.push(db.prepare('INSERT INTO users(id, name, created_at) VALUES(?,?,?)').bind(userId, n, jetzt));
    if (eigene) saetze.push(db.prepare("INSERT OR IGNORE INTO identities(provider, subject, user_id) VALUES('email',?,?)").bind(email, userId));
  }
  saetze.push(db.prepare('INSERT INTO identities(provider, subject, user_id) VALUES(?,?,?)').bind(name, sub, userId));
  await db.batch(saetze);
  return userId;
}
