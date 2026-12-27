import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { hash, SITZUNG_TAGE } from '../src/anmeldung.js';
import { neueDb, person } from './d1.mjs';

const ORT = 'https://dev.discipals.app', te = new TextEncoder();
const b64 = p => Buffer.from(p).toString('base64url');
// WebCrypto signiert als r|s, ein echter Passkey liefert DER
function der(roh) {
  const teil = v => { let i = 0; while (i < 31 && v[i] === 0) i++; v = v.slice(i); return v[0] & 0x80 ? [2, v.length + 1, 0, ...v] : [2, v.length, ...v]; };
  const r = teil(roh.slice(0, 32)), s = teil(roh.slice(32));
  return new Uint8Array([0x30, r.length + s.length, ...r, ...s]);
}
async function aufbau() {
  const db = neueDb(), env = { DB: db };
  await person(db, 'lio', 'Lio');
  await db.prepare("INSERT INTO identities VALUES('email','lio@example.com','lio')").run();
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('geheim'), 'lio', Date.now() + SITZUNG_TAGE * 864e5).run();
  const ruf = (methode, pfad, body, { keks = true, ort = ORT } = {}) => worker.fetch(new Request(ort + pfad, {
    method: methode, body: body && JSON.stringify(body), headers: { origin: ort, ...(body ? { 'content-type': 'application/json' } : {}), ...(keks ? { cookie: '__Host-s=geheim' } : {}) } }), env);
  const paar = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const spki = b64(await crypto.subtle.exportKey('spki', paar.publicKey));
  const frage = async () => (await (await ruf('POST', '/api/auth/passkey/challenge', {}, { keks: false })).json()).challenge;
  const client = (type, challenge, origin = ORT) => te.encode(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  // Baut die Antwort eines Geräts auf eine Zufallsfrage
  async function antwort({ challenge, origin = ORT, domain = 'dev.discipals.app', merker = 5, schluessel = paar.privateKey } = {}) {
    const c = client('webauthn.get', challenge ?? await frage(), origin);
    const auth = new Uint8Array([...new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(domain))), merker, 0, 0, 0, 1]);
    const daten = new Uint8Array([...auth, ...new Uint8Array(await crypto.subtle.digest('SHA-256', c))]);
    const sig = der(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, schluessel, daten)));
    return { id: 'geraet1', client: b64(c), auth: b64(auth), sig: b64(sig) };
  }
  const anlegen = async (mehr = {}) => ruf('POST', '/api/passkeys', { id: 'geraet1', client: b64(client('webauthn.create', await frage())), spki, alg: -7, ...mehr });
  return { db, ruf, frage, client, antwort, anlegen, spki, paar };
}
const code = async r => [r.status, (await r.json()).error?.code];

test('Passkey anlegen und damit anmelden', async () => {
  const { ruf, antwort, anlegen } = await aufbau();
  const r = await anlegen();
  assert.deepEqual([r.status, await r.json()], [201, { passkeys: 1 }]);
  const rein = await ruf('POST', '/api/auth/passkey/login', await antwort(), { keks: false });
  assert.deepEqual(await rein.json(), { in: true });
  const keks = rein.headers.get('set-cookie');
  assert.match(keks, /^__Host-s=[\w-]{40,}; Path=\/; Secure; HttpOnly; SameSite=Lax/);
  const ich = await worker.fetch(new Request(ORT + '/api/me', { headers: { cookie: keks.split(';')[0] } }), { DB: (await aufbau()).db });
  assert.equal(ich.status, 401); // andere Datenbank, andere Sitzungen
});

test('anlegen geht nur angemeldet, mit frischer Frage und von der eigenen Adresse', async () => {
  const { ruf, frage, client, anlegen, spki } = await aufbau();
  assert.deepEqual(await code(await ruf('POST', '/api/passkeys', { id: 'x', client: 'x', spki, alg: -7 }, { keks: false })), [401, 'login_required']);
  const einmal = await frage(), koerper = c => ({ id: 'geraet1', client: b64(c), spki, alg: -7 });
  assert.deepEqual(await code(await ruf('POST', '/api/passkeys', koerper(client('webauthn.create', einmal, 'https://boese.test')))), [401, 'passkey_invalid']);
  assert.deepEqual(await code(await ruf('POST', '/api/passkeys', koerper(client('webauthn.get', await frage())))), [401, 'passkey_invalid']);
  assert.deepEqual(await code(await ruf('POST', '/api/passkeys', koerper(client('webauthn.create', 'ausgedacht')))), [401, 'passkey_invalid']);
  assert.deepEqual(await code(await anlegen({ alg: -8 })), [422, 'passkey_unsupported']);
  assert.deepEqual(await code(await anlegen({ spki: 'AAAA' })), [422, 'passkey_unsupported']);
  assert.equal((await anlegen()).status, 201);
  assert.deepEqual(await code(await anlegen()), [409, 'passkey_exists']);
});

test('eine Zufallsfrage gilt genau einmal', async () => {
  const { ruf, frage, antwort, anlegen } = await aufbau();
  await anlegen();
  const f = await frage(), a = await antwort({ challenge: f });
  assert.equal((await ruf('POST', '/api/auth/passkey/login', a, { keks: false })).status, 200);
  assert.deepEqual(await code(await ruf('POST', '/api/auth/passkey/login', a, { keks: false })), [401, 'passkey_invalid']);
});

test('falsche Signatur, Domain, Herkunft oder fehlende Prüfung melden nicht an', async () => {
  const { ruf, antwort, anlegen } = await aufbau();
  await anlegen();
  const fremd = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])).privateKey;
  const faelle = [
    await antwort({ schluessel: fremd }), await antwort({ domain: 'discipals.app' }), await antwort({ origin: 'https://boese.test' }),
    await antwort({ merker: 1 }), await antwort({ challenge: 'ausgedacht' }), { ...await antwort(), id: 'unbekannt' }, { ...await antwort(), sig: 'AAAA' }, {},
  ];
  for (const f of faelle) assert.deepEqual(await code(await ruf('POST', '/api/auth/passkey/login', f, { keks: false })), [401, 'passkey_invalid']);
});

test('ein Passkey von dev gilt nicht auf der anderen Adresse', async () => {
  const { ruf, antwort, anlegen } = await aufbau();
  await anlegen();
  const a = await antwort();
  assert.deepEqual(await code(await ruf('POST', '/api/auth/passkey/login', a, { keks: false, ort: 'https://discipals.app' })), [401, 'passkey_invalid']);
});

test('Passkeys zählen und löschen', async () => {
  const { ruf, antwort, anlegen } = await aufbau();
  await anlegen();
  assert.deepEqual(await (await ruf('GET', '/api/passkeys')).json(), { passkeys: 1 });
  assert.deepEqual(await (await ruf('DELETE', '/api/passkeys')).json(), { passkeys: 0 });
  assert.deepEqual(await code(await ruf('POST', '/api/auth/passkey/login', await antwort(), { keks: false })), [401, 'passkey_invalid']);
});
