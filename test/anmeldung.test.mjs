import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { starte, pruefe, adresse, JE_ADRESSE_STUNDE, JE_IP_STUNDE, VERSUCHE } from '../src/anmeldung.js';
import { neueDb } from './d1.mjs';

const GEHEIM = 'x'.repeat(40);
function umgebung(mehr = {}) {
  const post = [], still = console.log;
  const env = { DB: neueDb(), AUTH_SECRET: GEHEIM, MAIL_MODE: 'log', ...mehr };
  // Der "Versand" im Test: mitschreiben, was ins Protokoll ginge
  const mit = async f => { console.log = z => post.push(String(z).match(/\d{6}$/)?.[0]); try { return await f(); } finally { console.log = still; } };
  return { env, post, mit };
}
const falsch = e => e.status === 401 && e.code === 'code_wrong';

test('Adressen werden klein geschrieben und geprüft', () => {
  assert.equal(adresse('  Luka@Example.COM '), 'luka@example.com');
  for (const a of ['', 'ohne-at', 'a@b', 'a b@c.de', 'a@b.de<script>', 'x'.repeat(250) + '@b.de', null]) assert.throws(() => adresse(a), e => e.code === 'email_invalid', String(a));
});

test('der Code meldet an, legt beim ersten Mal ein Konto an und gilt nur einmal', async () => {
  const { env, post, mit } = umgebung();
  const a = await mit(() => starte(env, { email: 'Mira.Sommer@example.com' }));
  assert.equal(a.devCode, undefined);
  assert.match(post[0], /^\d{6}$/);
  const r = await pruefe(env, { challenge: a.challenge, code: post[0] });
  assert.equal(r.neu, true);
  assert.match(r.keks, /^__Host-s=[\w-]{40,}; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=7776000$/);
  assert.equal(env.DB.roh.prepare('SELECT name FROM users').get().name, 'Mira sommer');
  await assert.rejects(pruefe(env, { challenge: a.challenge, code: post[0] }), falsch);
  // Beim zweiten Mal dasselbe Konto
  const b = await mit(() => starte(env, { email: 'mira.sommer@example.com' }));
  const r2 = await pruefe(env, { challenge: b.challenge, code: post[1] });
  assert.deepEqual([r2.neu, r2.userId], [false, r.userId]);
});

test('in der Datenbank steht weder der Code noch die Sitzung im Klartext', async () => {
  const { env, post, mit } = umgebung();
  const a = await mit(() => starte(env, { email: 'a@example.com' }, { ip: '203.0.113.7' }));
  const zeile = JSON.stringify(env.DB.roh.prepare('SELECT * FROM login_codes').all());
  assert.equal(zeile.includes(post[0]), false);
  assert.equal(zeile.includes('203.0.113.7'), false);
  const r = await pruefe(env, { challenge: a.challenge, code: post[0] });
  assert.equal(JSON.stringify(env.DB.roh.prepare('SELECT * FROM sessions').all()).includes(r.keks.slice(9, 52)), false);
});

test('nach fünf falschen Versuchen ist der Code weg, auch der richtige hilft dann nicht', async () => {
  const { env, post, mit } = umgebung();
  const a = await mit(() => starte(env, { email: 'a@example.com' }));
  const daneben = post[0] === '000000' ? '000001' : '000000';
  for (let i = 0; i < VERSUCHE; i++) await assert.rejects(pruefe(env, { challenge: a.challenge, code: daneben }), falsch);
  await assert.rejects(pruefe(env, { challenge: a.challenge, code: post[0] }), falsch);
});

test('ein Code läuft nach zehn Minuten ab und gilt nur für seinen Vorgang', async () => {
  const { env, post, mit } = umgebung();
  const a = await mit(() => starte(env, { email: 'a@example.com' }, { jetzt: 1e12 }));
  await assert.rejects(pruefe(env, { challenge: a.challenge, code: post[0] }, 1e12 + 10 * 6e4 + 1), falsch);
  const b = await mit(() => starte(env, { email: 'b@example.com' }));
  const c = await mit(() => starte(env, { email: 'c@example.com' }));
  await assert.rejects(pruefe(env, { challenge: b.challenge, code: post[2] }), falsch);
  assert.equal((await pruefe(env, { challenge: c.challenge, code: post[2] })).neu, true);
  for (const e of [{}, { challenge: 'x', code: '123456' }, { challenge: b.challenge, code: '12345' }, { challenge: b.challenge, code: 123456 }]) await assert.rejects(pruefe(env, e), falsch);
});

test('ein neuer Code macht den alten derselben Adresse ungültig', async () => {
  const { env, post, mit } = umgebung();
  const a = await mit(() => starte(env, { email: 'a@example.com' }));
  await mit(() => starte(env, { email: 'a@example.com' }));
  await assert.rejects(pruefe(env, { challenge: a.challenge, code: post[0] }), falsch);
});

test('Grenzen je Adresse und je IP, nach einer Stunde geht es wieder', async () => {
  const { env, mit } = umgebung();
  const zu = e => e.status === 429 && e.code === 'login_rate_limited';
  for (let i = 0; i < JE_ADRESSE_STUNDE; i++) await mit(() => starte(env, { email: 'a@example.com' }, { ip: 'ip' + i, jetzt: 1e12 }));
  await assert.rejects(starte(env, { email: 'a@example.com' }, { ip: 'neu', jetzt: 1e12 }), zu);
  await mit(() => starte(env, { email: 'a@example.com' }, { ip: 'neu', jetzt: 1e12 + 36e5 + 1 }));
  const zwei = umgebung();
  for (let i = 0; i < JE_IP_STUNDE; i++) await zwei.mit(() => starte(zwei.env, { email: `p${i}@example.com` }, { ip: '203.0.113.7', jetzt: 1e12 }));
  await assert.rejects(starte(zwei.env, { email: 'noch@example.com' }, { ip: '203.0.113.7', jetzt: 1e12 }), zu);
});

test('ohne Geheimnis oder ohne Mailversand gibt es keine Codes', async () => {
  await assert.rejects(starte(umgebung({ AUTH_SECRET: 'kurz' }).env, { email: 'a@example.com' }), e => e.status === 503 && e.code === 'auth_unconfigured');
  const { env } = umgebung({ MAIL_MODE: '' });
  await assert.rejects(starte(env, { email: 'a@example.com' }), e => e.status === 503 && e.code === 'mail_unconfigured');
  assert.equal(env.DB.roh.prepare('SELECT COUNT(*) n FROM login_codes').get().n, 0);
});

test('über die API: anmelden, Namen ändern, abmelden', async () => {
  const { env, mit } = umgebung();
  const ruf = (methode, pfad, body, keks, host = 'https://discipals.app') => worker.fetch(new Request(host + pfad, {
    method: methode, body: body && JSON.stringify(body), headers: { origin: host, ...(body ? { 'content-type': 'application/json' } : {}), ...(keks ? { cookie: keks } : {}) } }), env);
  const a = await (await mit(() => ruf('POST', '/api/auth/email/start', { email: 'luka@example.com' }))).json();
  assert.deepEqual(Object.keys(a).sort(), ['challenge', 'minutes']);
  // Nur auf localhost kommt der Code zum Ausprobieren mit zurück
  const lokal = await (await mit(() => ruf('POST', '/api/auth/email/start', { email: 'luka@example.com' }, null, 'http://localhost:8787'))).json();
  const r = await ruf('POST', '/api/auth/email/verify', { challenge: lokal.challenge, code: lokal.devCode });
  assert.deepEqual(await r.json(), { in: true, new: true });
  const keks = r.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await ruf('GET', '/api/me', null, keks)).json()).name, 'Luka');
  assert.equal((await (await ruf('PUT', '/api/me', { name: ' Luka  K. ' }, keks)).json()).name, 'Luka K.');
  assert.equal((await ruf('PUT', '/api/me', { name: '' }, keks)).status, 422);
  const raus = await ruf('POST', '/api/auth/logout', {}, keks);
  assert.match(raus.headers.get('set-cookie'), /Max-Age=0/);
  assert.equal((await ruf('GET', '/api/me', null, keks)).status, 401);
  assert.equal((await ruf('POST', '/api/auth/email/verify', { challenge: 'x'.repeat(20), code: '123456' })).status, 401);
});

test('der Code geht über Scaleway raus, ohne dass Adresse oder Code im Protokoll landen', async () => {
  const rufe = [], protokoll = [], alt = console.error;
  const { env } = umgebung({ MAIL_MODE: '', SCW_SECRET_KEY: 'schluessel', SCW_PROJECT_ID: 'projekt', MAIL_FROM: 'login@discipals.app', HOLE: async (adresse, opt) => { rufe.push({ adresse, opt }); return new Response('{}', { status: rufe.length === 1 ? 200 : 403 }); } });
  const r = await starte(env, { email: 'a@example.com' }, { lokal: true });
  assert.equal(r.devCode, undefined);
  const { adresse, opt } = rufe[0], mail = JSON.parse(opt.body);
  assert.equal(adresse, 'https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails');
  assert.equal(opt.headers['X-Auth-Token'], 'schluessel');
  assert.deepEqual([mail.from.email, mail.to, mail.project_id], ['login@discipals.app', [{ email: 'a@example.com' }], 'projekt']);
  const code = mail.text.match(/\b\d{6}\b/)[0];
  assert.ok(mail.subject.startsWith(code));
  assert.equal(/[—–]/.test(mail.text + mail.subject), false);
  // Lehnt Scaleway ab, gibt es keinen gültigen Code und nur den Status im Protokoll
  console.error = (...a) => protokoll.push(a.join(' '));
  try { await assert.rejects(starte(env, { email: 'b@example.com' }), e => e.status === 503 && e.code === 'mail_failed'); }
  finally { console.error = alt; }
  assert.deepEqual(protokoll, ['Mailversand: 403']);
  assert.equal(await env.DB.prepare("SELECT COUNT(*) AS n FROM login_codes WHERE email='b@example.com'").first('n'), 0);
});
