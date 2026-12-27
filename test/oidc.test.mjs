import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { hash } from '../src/anmeldung.js';
import { ANBIETER, leereLager } from '../src/oidc.js';
import { neueDb } from './d1.mjs';

const ORT = 'https://dev.discipals.app', te = new TextEncoder();
const b64 = p => Buffer.from(p).toString('base64url');
const rsa = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const paar = await rsa(), fremd = await rsa();
const jwk = { ...(await crypto.subtle.exportKey('jwk', paar.publicKey)), kid: 'k1' };
const p8 = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const pem = `-----BEGIN PRIVATE KEY-----\n${Buffer.from(await crypto.subtle.exportKey('pkcs8', p8.privateKey)).toString('base64')}\n-----END PRIVATE KEY-----`;
async function token(inhalt, { key = paar.privateKey, kid = 'k1', alg = 'RS256' } = {}) {
  const k = b64(JSON.stringify({ alg, kid })), i = b64(JSON.stringify(inhalt));
  return `${k}.${i}.${b64(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, te.encode(`${k}.${i}`)))}`;
}
const AUD = { google: 'g-client', apple: 'app.discipals.web' }, ISS = { google: 'https://accounts.google.com', apple: 'https://appleid.apple.com' };

// Spielt den Anbieter: merkt sich die Anfrage an die Token-Adresse und antwortet mit dem vorbereiteten ID-Token
function aufbau() {
  leereLager();
  const gesehen = [], zustand = { idToken: null, tokenOk: true };
  const env = { DB: neueDb(), GOOGLE_CLIENT_ID: AUD.google, GOOGLE_CLIENT_SECRET: 'g-geheim', APPLE_SERVICES_ID: AUD.apple, APPLE_TEAM_ID: 'TEAM123456', APPLE_KEY_ID: 'KEY1234567', APPLE_PRIVATE_KEY: pem,
    HOLE: async (adresse, opt) => {
      if (String(adresse).includes('certs') || String(adresse).endsWith('/auth/keys')) return Response.json({ keys: [jwk] });
      gesehen.push({ adresse, body: new URLSearchParams(opt.body) });
      return zustand.tokenOk ? Response.json({ id_token: zustand.idToken }) : new Response('nein', { status: 400 });
    } };
  const start = async (name, ort = ORT) => {
    const r = await worker.fetch(new Request(`${ort}/api/auth/${name}/start`), env), ziel = new URL(r.headers.get('location'));
    return { r, ziel, state: ziel.searchParams.get('state'), nonce: ziel.searchParams.get('nonce'), keks: r.headers.get('set-cookie').split(';')[0] };
  };
  const zurueck = (name, { state, keks, code = 'c0de', user, ort = ORT }) => name === 'apple'
    ? worker.fetch(new Request(`${ort}/api/auth/apple/callback`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://appleid.apple.com', ...(keks ? { cookie: keks } : {}) }, body: new URLSearchParams({ code, state, ...(user ? { user } : {}) }) }), env)
    : worker.fetch(new Request(`${ort}/api/auth/google/callback?code=${code}&state=${state}`, { headers: keks ? { cookie: keks } : {} }), env);
  const inhalt = (name, nonce, mehr = {}) => ({ iss: ISS[name], aud: AUD[name], sub: name + '-sub-1', exp: Math.floor(Date.now() / 1000) + 600, nonce, email: 'lio@example.com', email_verified: true, ...mehr });
  return { env, gesehen, zustand, start, zurueck, inhalt };
}
const sitzung = r => r.headers.getSetCookie().find(k => k.startsWith('__Host-s='));
const wer = (env, r) => env.DB.roh.prepare('SELECT u.id, u.name FROM users u JOIN sessions s ON s.user_id=u.id').all();

test('der Start schickt mit Zustand, Einmal-Zahl und der Rückruf-Adresse des aufgerufenen Hosts zum Anbieter', async () => {
  const { start } = aufbau();
  for (const [ort, name] of [[ORT, 'google'], ['https://discipals.app', 'google'], [ORT, 'apple']]) {
    const { r, ziel, state, nonce, keks } = await start(name, ort);
    assert.equal(r.status, 302);
    assert.equal(ziel.origin, name === 'google' ? 'https://accounts.google.com' : 'https://appleid.apple.com');
    assert.equal(ziel.searchParams.get('redirect_uri'), `${ort}/api/auth/${name}/callback`);
    assert.equal(ziel.searchParams.get('client_id'), AUD[name]);
    assert.equal(ziel.searchParams.get('response_mode'), name === 'apple' ? 'form_post' : null);
    assert.equal(nonce, await hash('nonce|' + state));
    assert.equal(keks, '__Host-o=' + state);
    assert.match(r.headers.get('set-cookie'), name === 'apple' ? /Secure; HttpOnly; SameSite=None; Max-Age=600$/ : /Secure; HttpOnly; SameSite=Lax; Max-Age=600$/);
  }
});

test('Google: der Rückruf meldet an, legt ein Konto an und tauscht den Code mit Geheimnis und derselben Rückruf-Adresse', async () => {
  const { env, gesehen, zustand, start, zurueck, inhalt } = aufbau();
  const s = await start('google');
  zustand.idToken = await token(inhalt('google', s.nonce, { name: 'Lio Test' }));
  const r = await zurueck('google', s);
  assert.deepEqual([r.status, r.headers.get('location')], [302, '/#heute']);
  assert.match(sitzung(r), /^__Host-s=[\w-]{40,}; Path=\/; Secure; HttpOnly; SameSite=Lax/);
  assert.ok(r.headers.getSetCookie().some(k => k.startsWith('__Host-o=;') && k.includes('Max-Age=0')));
  assert.deepEqual(Object.fromEntries(gesehen[0].body), { grant_type: 'authorization_code', code: 'c0de', redirect_uri: `${ORT}/api/auth/google/callback`, client_id: 'g-client', client_secret: 'g-geheim' });
  assert.deepEqual(wer(env).map(u => u.name), ['Lio Test']);
  // Zweite Anmeldung: dasselbe Konto
  const s2 = await start('google');
  zustand.idToken = await token(inhalt('google', s2.nonce));
  await zurueck('google', s2);
  assert.equal(env.DB.roh.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
});

test('Apple: Formular-Rückruf von fremder Seite, Name aus dem Formular, Geheimnis als signiertes Token', async () => {
  const { env, gesehen, zustand, start, zurueck, inhalt } = aufbau();
  const s = await start('apple');
  zustand.idToken = await token(inhalt('apple', s.nonce, { email_verified: 'true' }));
  const r = await zurueck('apple', { ...s, user: JSON.stringify({ name: { firstName: 'Lio', lastName: 'K' } }) });
  assert.equal(r.headers.get('location'), '/#heute');
  assert.deepEqual(wer(env).map(u => u.name), ['Lio K']);
  const [kopf, koerper, sig] = gesehen[0].body.get('client_secret').split('.'), lies = t => JSON.parse(Buffer.from(t, 'base64url'));
  assert.deepEqual(lies(kopf), { alg: 'ES256', kid: 'KEY1234567' });
  const c = lies(koerper);
  assert.deepEqual([c.iss, c.sub, c.aud, c.exp - c.iat], ['TEAM123456', AUD.apple, 'https://appleid.apple.com', 300]);
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, p8.publicKey, Buffer.from(sig, 'base64url'), te.encode(`${kopf}.${koerper}`)), true);
  assert.equal((await worker.fetch(new Request(`${ORT}/api/auth/apple/callback?code=x&state=${s.state}`, { headers: { cookie: s.keks } }), env)).status, 404);
});

test('eine Adresse des Anbieters selbst führt zum selben Konto, eine unbestätigte nicht', async () => {
  const { env, zustand, start, zurueck, inhalt } = aufbau();
  let s = await start('google');
  zustand.idToken = await token(inhalt('google', s.nonce, { hd: 'example.com' }));
  await zurueck('google', s);
  s = await start('apple');
  zustand.idToken = await token(inhalt('apple', s.nonce, { sub: 'apple-fremd' }));
  assert.equal((await zurueck('apple', s)).headers.get('location'), '/?login=confirm#profil');
  assert.equal(env.DB.roh.prepare('SELECT COUNT(*) n FROM identities').get().n, 2);
  // Steht der Anbieter für die Adresse gerade, kommt der Weg zum selben Konto dazu
  s = await start('google');
  zustand.idToken = await token(inhalt('google', s.nonce, { sub: 'google-zwei', hd: 'example.com' }));
  await zurueck('google', s);
  assert.equal(env.DB.roh.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
  assert.deepEqual(env.DB.roh.prepare('SELECT provider FROM identities ORDER BY provider').all().map(z => z.provider), ['email', 'google', 'google']);
  s = await start('google');
  zustand.idToken = await token(inhalt('google', s.nonce, { sub: 'anderer', email_verified: false }));
  await zurueck('google', s);
  assert.equal(env.DB.roh.prepare('SELECT COUNT(*) n FROM users').get().n, 2);
});

test('ein Anbieter steht nur für seine eigenen Adressen gerade', () => {
  const eigene = (name, bereich, mehr) => ANBIETER[name].eigene({ email: '@' + bereich, ...mehr });
  for (const b of ['icloud.com', 'me.com', 'mac.com', 'private.icloud.com', 'privaterelay.appleid.com']) assert.equal(eigene('apple', b), true, b);
  for (const b of ['example.com', 'icloud.com.example', 'xicloud.com']) assert.equal(eigene('apple', b), false, b);
  assert.deepEqual([eigene('google', 'gmail.com'), eigene('google', 'xgmail.com'), eigene('google', 'example.com'), eigene('google', 'example.com', { hd: 'example.com' })], [true, false, false, true]);
});

test('ein falscher Zustand, ein fremdes Token oder ein Nein des Anbieters melden nicht an', async () => {
  const { env, zustand, start, zurueck, inhalt } = aufbau();
  const versuch = async (bau, aendere = x => x) => {
    const s = await start('google');
    zustand.tokenOk = true; zustand.idToken = await bau(s);
    const r = await zurueck('google', aendere(s));
    assert.deepEqual([r.status, r.headers.get('location'), sitzung(r)], [302, '/?login=failed#profil', undefined]);
  };
  const gut = s => token(inhalt('google', s.nonce));
  await versuch(gut, s => ({ ...s, keks: null }));
  await versuch(gut, s => ({ ...s, state: 'anderer' }));
  await versuch(gut, s => ({ ...s, keks: '__Host-o=anderer' }));
  await versuch(s => token(inhalt('google', s.nonce), { key: fremd.privateKey }));
  await versuch(s => token(inhalt('google', s.nonce), { kid: 'unbekannt' }));
  await versuch(s => token(inhalt('google', 'falsche-zahl')));
  await versuch(s => token(inhalt('google', s.nonce, { aud: 'anderer-client' })));
  await versuch(s => token(inhalt('google', s.nonce, { iss: 'https://boese.test' })));
  await versuch(s => token(inhalt('google', s.nonce, { exp: Math.floor(Date.now() / 1000) - 600 })));
  await versuch(async s => (await gut(s)).replace(/^[^.]+/, b64(JSON.stringify({ alg: 'none', kid: 'k1' }))));
  await versuch(async s => { zustand.tokenOk = false; return gut(s); });
  assert.equal(env.DB.roh.prepare('SELECT COUNT(*) n FROM users').get().n, 0);
});

test('ohne Zugangsdaten ist der Anbieter aus und die App erfährt es', async () => {
  const { env } = aufbau();
  const ohne = { DB: env.DB, MAIL_MODE: 'log' };
  assert.equal((await worker.fetch(new Request(ORT + '/api/auth/google/start'), ohne)).status, 503);
  assert.deepEqual(await (await worker.fetch(new Request(ORT + '/api/auth/providers'), ohne)).json(), { email: true, passkey: true, google: false, apple: false });
  assert.deepEqual(await (await worker.fetch(new Request(ORT + '/api/auth/providers'), env)).json(), { email: false, passkey: true, google: true, apple: true });
});
