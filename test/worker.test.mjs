import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { hash } from '../src/worker.js';
import { POOL } from '../src/pool.js';
import { neueDb, person } from './d1.mjs';

const URSPRUNG = 'https://discipals.test';
async function app() {
  const db = neueDb();
  await person(db, 'luka', 'Luka');
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('geheim'), 'luka', Date.now() + 6e4).run();
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('alt'), 'luka', Date.now() - 1).run();
  const ruf = (methode, pfad, { body, keks = 'geheim', origin = URSPRUNG, typ = 'application/json', env = {} } = {}) => worker.fetch(new Request(URSPRUNG + pfad, {
    method: methode, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    headers: { ...(keks ? { cookie: `a=1; __Host-s=${keks}` } : {}), ...(origin ? { origin } : {}), ...(body === undefined ? {} : { 'content-type': typ }) },
  }), { DB: db, ...env });
  return { db, ruf };
}
const code = async r => [r.status, (await r.json()).error?.code];

test('health meldet, ob die Datenbank antwortet', async () => {
  const { ruf } = await app();
  assert.deepEqual(await (await ruf('GET', '/api/health', { keks: null })).json(), { ok: true, db: true });
  const kaputt = { prepare: () => ({ first: async () => { throw new Error('weg'); } }) };
  assert.deepEqual(await (await worker.fetch(new Request(URSPRUNG + '/api/health'), { DB: kaputt })).json(), { ok: true, db: false });
});

test('der Pool ist offen und kommt mit eindeutigen Kennungen', async () => {
  const { ruf } = await app();
  const r = await ruf('GET', '/api/pool', { keks: null });
  const { pool } = await r.json();
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(new Set(pool.map(p => p.id)).size, POOL.length);
  for (const p of pool) assert.ok(p.title && p.days > 0 && typeof p.needsPhoto === 'boolean', p.id);
});

test('ohne gültige Sitzung gibt es 401, auch mit abgelaufener', async () => {
  const { ruf } = await app();
  assert.deepEqual(await code(await ruf('GET', '/api/today', { keks: null })), [401, 'login_required']);
  assert.deepEqual(await code(await ruf('GET', '/api/today', { keks: 'alt' })), [401, 'login_required']);
  assert.deepEqual(await code(await ruf('GET', '/api/today', { keks: 'falsch' })), [401, 'login_required']);
});

test('die Entwickler-Anmeldung gilt nur auf localhost', async () => {
  const { db } = await app();
  const env = { DB: db, DEV_USER: 'Tessa' };
  assert.equal((await worker.fetch(new Request(URSPRUNG + '/api/me'), env)).status, 401);
  assert.deepEqual(await (await worker.fetch(new Request('http://localhost:8787/api/me'), env)).json(), { id: 'dev-tessa', name: 'Tessa' });
});

test('schreiben geht nur von der eigenen Seite und nur als JSON', async () => {
  const { ruf } = await app();
  assert.deepEqual(await code(await ruf('POST', '/api/groups', { body: { name: 'X' }, origin: 'https://boese.test' })), [403, 'origin_forbidden']);
  assert.deepEqual(await code(await ruf('POST', '/api/groups', { body: { name: 'X' }, origin: null })), [403, 'origin_forbidden']);
  assert.deepEqual(await code(await ruf('POST', '/api/groups', { body: 'name=X', typ: 'application/x-www-form-urlencoded' })), [415, 'json_required']);
  assert.deepEqual(await code(await ruf('POST', '/api/groups', { body: '{kaputt' })), [400, 'json_invalid']);
  assert.deepEqual(await code(await ruf('POST', '/api/groups', { body: '[1]' })), [400, 'json_invalid']);
});

test('der ganze Weg: Gruppe, Challenge, abhaken, Heute, zurücknehmen', async () => {
  const { ruf } = await app();
  let r = await ruf('POST', '/api/groups', { body: { name: 'Die Jungs' } });
  assert.equal(r.status, 201);
  const g = await r.json();
  r = await ruf('POST', `/api/groups/${g.id}/challenges`, { body: { template: 'kalt-duschen' } });
  assert.equal(r.status, 201);
  const c = await r.json();
  assert.equal((await (await ruf('GET', '/api/today')).json()).open, 1);
  assert.equal((await (await ruf('PUT', `/api/challenges/${c.id}/checkin`, { body: { note: 'Brr.' } })).json()).first, true);
  const h = await (await ruf('GET', '/api/today')).json();
  assert.deepEqual([h.open, h.challenges[0].done, h.challenges[0].members[0].note], [0, true, 'Brr.']);
  assert.equal((await (await ruf('DELETE', `/api/challenges/${c.id}/checkin`)).json()).removed, true);
  assert.deepEqual(await code(await ruf('POST', '/api/join', { body: { code: 'gibtsnicht' } })), [404, 'invite_not_found']);
});

test('unbekannte Adressen antworten mit 404 und einem festen Code', async () => {
  const { ruf } = await app();
  assert.deepEqual(await code(await ruf('GET', '/api/gibt-es-nicht')), [404, 'not_found']);
  assert.deepEqual(await code(await ruf('POST', '/api/today', { body: {} })), [404, 'not_found']);
});

test('ein Fehler im Worker wird zu 500 und verrät nichts', async () => {
  const still = console.error; console.error = () => {};
  const r = await worker.fetch({ get url() { throw new Error('geheim'); } }, {});
  console.error = still;
  assert.equal(r.status, 500);
  assert.equal(JSON.stringify(await r.json()).includes('geheim'), false);
});
