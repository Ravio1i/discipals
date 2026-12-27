import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { hash, starte, SITZUNG_TAGE } from '../src/anmeldung.js';
import { FRISCH_MINUTEN } from '../src/wege.js';
import { leereLager } from '../src/oidc.js';
import { neueDb, person } from './d1.mjs';

const ORT = 'https://dev.discipals.app', te = new TextEncoder(), b64 = p => Buffer.from(p).toString('base64url');
const paar = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', paar.publicKey)), kid: 'k1' };
const p8 = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
// Bei jedem Lauf neu erzeugt, ohne die Kopfzeile einer .p8-Datei: Die Suche nach Geheimnissen hielte sie für einen echten Schlüssel
const pem = Buffer.from(await crypto.subtle.exportKey('pkcs8', p8.privateKey)).toString('base64');

// Zwei Personen: lio hat sich gerade per Mail angemeldet, mira ebenso
async function aufbau() {
  leereLager();
  const db = neueDb(), zustand = {};
  const env = { DB: db, AUTH_SECRET: 'x'.repeat(40), MAIL_MODE: 'log', GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 'gg', APPLE_SERVICES_ID: 'a', APPLE_TEAM_ID: 'T', APPLE_KEY_ID: 'K', APPLE_PRIVATE_KEY: pem,
    HOLE: async adresse => Response.json(/certs|auth\/keys/.test(adresse) ? { keys: [jwk] } : { id_token: zustand.token }) };
  for (const n of ['lio', 'mira']) {
    await person(db, n);
    await db.prepare("INSERT INTO identities VALUES('email',?,?)").bind(n + '@example.com', n).run();
    await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('s-' + n), n, Date.now() + SITZUNG_TAGE * 864e5).run();
  }
  const ruf = (methode, pfad, body, wer = 'lio', origin = ORT) => worker.fetch(new Request(ORT + pfad, { method: methode, body: body && JSON.stringify(body), headers: { origin, ...(body ? { 'content-type': 'application/json' } : {}), ...(wer ? { cookie: '__Host-s=s-' + wer } : {}) } }), env);
  // Verbinden, wie es der Browser macht: Adresse holen, beim Anbieter anmelden, mit dem Zustand zurückkommen
  async function verbinde(name, wer, sub, mehr = {}) {
    const r = await ruf('POST', `/api/auth/${name}/connect`, {}, wer), u = new URL((await r.json()).url), state = u.searchParams.get('state'), keks = mehr.keks ?? r.headers.get('set-cookie').split(';')[0];
    const inhalt = { iss: name === 'google' ? 'https://accounts.google.com' : 'https://appleid.apple.com', aud: name[0], sub, exp: Math.floor(Date.now() / 1000) + 600, nonce: u.searchParams.get('nonce'), email: 'wer@example.com', email_verified: true };
    const t = `${b64(JSON.stringify({ alg: 'RS256', kid: 'k1' }))}.${b64(JSON.stringify(inhalt))}`;
    zustand.token = `${t}.${b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', paar.privateKey, te.encode(t)))}`;
    mehr.vorher?.();
    const zurueck = name === 'apple' ? new Request(`${ORT}/api/auth/apple/callback`, { method: 'POST', headers: { cookie: keks, origin: 'https://appleid.apple.com', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ code: 'c', state }) })
      : new Request(`${ORT}/api/auth/google/callback?code=c&state=${state}`, { headers: { cookie: keks } });
    const antwort = await worker.fetch(zurueck, env);
    return { ort: antwort.headers.get('location'), sitzung: antwort.headers.getSetCookie().some(k => k.startsWith('__Host-s=')) };
  }
  const wege = async (wer = 'lio') => (await (await ruf('GET', '/api/auth/ways', null, wer)).json()).ways.map(w => w.provider);
  const alt = () => db.roh.prepare('UPDATE sessions SET expires_at=expires_at-?').run((FRISCH_MINUTEN + 1) * 6e4);
  return { db, env, ruf, verbinde, wege, alt };
}
const code = async r => [r.status, (await r.json()).error?.code];

test('Google und Apple lassen sich an das angemeldete Konto hängen, die Kennung bleibt auf dem Server', async () => {
  const { db, ruf, verbinde, wege } = await aufbau();
  assert.deepEqual(await verbinde('google', 'lio', 'g-1'), { ort: '/?login=connected#profil', sitzung: false });
  // Apple kommt per Formular von fremder Seite zurück, ohne den Keks der Sitzung
  assert.deepEqual(await verbinde('apple', 'lio', 'a-1'), { ort: '/?login=connected#profil', sitzung: false });
  assert.deepEqual(await wege(), ['apple', 'email', 'google']);
  assert.deepEqual(await (await ruf('GET', '/api/auth/ways')).json(), { ways: [{ provider: 'apple' }, { provider: 'email', email: 'lio@example.com' }, { provider: 'google' }] });
  assert.equal(db.roh.prepare('SELECT COUNT(*) n FROM users').get().n, 2);
  assert.equal(db.roh.prepare('SELECT COUNT(*) n FROM login_links').get().n, 0);
});

test('ein Weg gehört zu genau einem Konto und wandert nicht', async () => {
  const { verbinde, wege } = await aufbau();
  await verbinde('google', 'mira', 'g-1');
  assert.equal((await verbinde('google', 'lio', 'g-1')).ort, '/?login=taken#profil');
  assert.deepEqual([await wege('lio'), await wege('mira')], [['email'], ['email', 'google']]);
  // Ein zweites Google-Konto ersetzt das erste nicht still
  assert.equal((await verbinde('google', 'mira', 'g-2')).ort, '/?login=exists#profil');
});

test('ohne den Zustands-Keks oder nach zehn Minuten wird nichts verbunden und niemand angemeldet', async () => {
  const { db, verbinde, wege } = await aufbau();
  assert.deepEqual(await verbinde('google', 'lio', 'g-1', { keks: '__Host-o=anderer' }), { ort: '/?login=failed#profil', sitzung: false });
  assert.deepEqual(await verbinde('google', 'lio', 'g-1', { vorher: () => db.roh.exec('UPDATE login_links SET expires_at=1') }), { ort: '/?login=failed#profil', sitzung: false });
  assert.deepEqual(await wege(), ['email']);
  assert.equal(db.roh.prepare('SELECT COUNT(*) n FROM users').get().n, 2);
});

test('verbinden und trennen gehen nur angemeldet, von der eigenen Seite und kurz nach der Anmeldung', async () => {
  const { ruf, alt } = await aufbau();
  const alle = [['POST', '/api/auth/google/connect', {}], ['POST', '/api/auth/email/connect', {}], ['DELETE', '/api/auth/ways/email'], ['POST', '/api/passkeys', {}], ['DELETE', '/api/passkeys']];
  for (const [m, p, b] of alle) {
    assert.deepEqual(await code(await ruf(m, p, b, null)), [401, 'login_required'], p);
    assert.deepEqual(await code(await ruf(m, p, b, 'lio', 'https://boese.test')), [403, 'origin_forbidden'], p);
  }
  alt();
  for (const [m, p, b] of alle) assert.deepEqual(await code(await ruf(m, p, b)), [403, 'login_stale'], p);
  assert.equal((await ruf('GET', '/api/auth/ways')).status, 200);
});

test('der letzte Weg bleibt, auch wenn es einen Passkey gibt', async () => {
  const { db, ruf, verbinde, wege } = await aufbau();
  await db.prepare("INSERT INTO passkeys VALUES('p','lio','x',-7,1)").run();
  assert.deepEqual(await code(await ruf('DELETE', '/api/auth/ways/email')), [409, 'way_last']);
  await verbinde('google', 'lio', 'g-1');
  assert.deepEqual(await (await ruf('DELETE', '/api/auth/ways/email')).json(), { ways: [{ provider: 'google' }] });
  assert.deepEqual([await wege('lio'), await wege('mira')], [['google'], ['email']]);
  db.roh.exec("DELETE FROM identities WHERE user_id='lio'");
  assert.deepEqual(await code(await ruf('DELETE', '/api/passkeys')), [409, 'way_last']);
});

test('eine E-Mail-Adresse wird erst mit dem Code verbunden, eine fremde nicht', async () => {
  const { db, env, ruf, verbinde } = await aufbau(), still = console.log;
  await verbinde('google', 'lio', 'g-1'); await ruf('DELETE', '/api/auth/ways/email');
  const mail = async email => { let c; console.log = z => { c = String(z).match(/\d{6}$/)?.[0]; }; try { return { challenge: (await starte(env, { email })).challenge, code: c }; } finally { console.log = still; } };
  assert.deepEqual(await code(await ruf('POST', '/api/auth/email/connect', { ...await mail('mira@example.com') })), [409, 'way_taken']);
  const neu = await mail('neu@example.com');
  assert.deepEqual(await code(await ruf('POST', '/api/auth/email/connect', { ...neu, code: neu.code === '000000' ? '000001' : '000000' })), [401, 'code_wrong']);
  assert.deepEqual(await (await ruf('POST', '/api/auth/email/connect', neu)).json(), { ways: [{ provider: 'email', email: 'neu@example.com' }, { provider: 'google' }] });
  assert.equal(db.roh.prepare('SELECT COUNT(*) n FROM users').get().n, 2);
});

test('die App erfährt vom Mail-Code auch mit echtem Versand', async () => {
  const lies = async env => (await (await worker.fetch(new Request(ORT + '/api/auth/providers'), env)).json()).email;
  assert.equal(await lies({ SCW_SECRET_KEY: 's', SCW_PROJECT_ID: 'p', MAIL_FROM: 'login@example.com' }), true);
  assert.equal(await lies({}), false);
});
