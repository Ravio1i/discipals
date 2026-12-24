import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { api } from '../src/worker.js';
import { POOL } from '../src/pool.js';

const db = ok => ({ prepare: () => ({ first: async () => { if (!ok) throw new Error('keine Datenbank'); return 1; } }) });
const get = (pfad, env = { DB: db(true) }) => api(new Request('https://discipals.test' + pfad), env);

test('health meldet, ob die Datenbank antwortet', async () => {
  assert.deepEqual(await (await get('/api/health')).json(), { ok: true, db: true });
  assert.deepEqual(await (await get('/api/health', { DB: db(false) })).json(), { ok: true, db: false });
});

test('der Pool kommt mit eindeutigen Kennungen und klaren Vorgaben', async () => {
  const { pool } = await (await get('/api/pool')).json();
  assert.equal(pool.length, POOL.length);
  assert.equal(new Set(pool.map(p => p.id)).size, pool.length);
  for (const p of pool) {
    assert.ok(p.title && p.days > 0 && p.startAmount >= 0 && p.step >= 0, p.id);
    assert.equal(typeof p.needsPhoto, 'boolean', p.id);
  }
});

test('unbekannte Adressen antworten mit 404 und einem festen Code', async () => {
  const r = await get('/api/gibt-es-nicht');
  assert.equal(r.status, 404);
  assert.equal((await r.json()).error.code, 'not_found');
});

test('ein Fehler im Worker wird zu 500 und verrät nichts', async () => {
  const still = console.error; console.error = () => {};
  const r = await worker.fetch({ get url() { throw new Error('geheim'); } }, {});
  console.error = still;
  assert.equal(r.status, 500);
  assert.equal(JSON.stringify(await r.json()).includes('geheim'), false);
});

test('Antworten der API werden nie zwischengespeichert', async () => {
  assert.equal((await get('/api/pool')).headers.get('cache-control'), 'no-store');
});
