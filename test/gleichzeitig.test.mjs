// Gleichzeitige Aufrufe: Jede Anfrage an Datenbank und Fotospeicher gibt hier die Kontrolle ab, wie beim echten Dienst.
// Die kurze Pause ist länger als alles, was eine Anfrage zwischendurch rechnet: So laufen zwei Anfragen Schritt für Schritt ineinander.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { hash } from '../src/worker.js';
import { neueDb, person } from './d1.mjs';

const URSPRUNG = 'https://discipals.test', JPEG = new Uint8Array([255, 216, 255, 1]);
const dran = () => new Promise(r => setTimeout(r, 3));
function verschraenkt(db) {
  const prepare = sql => {
    const s = db.prepare(sql), w = { bind(...x) { s.bind(...x); return w; }, stapel: () => s.stapel() };
    for (const was of ['first', 'all', 'run']) w[was] = async x => { await dran(); return s[was](x); };
    return w;
  };
  return { prepare, async batch(liste) { await dran(); return db.batch(liste); } };
}
async function app() {
  const db = neueDb(), lager = new Map();
  for (const id of ['lio', 'mika', 'noa']) {
    await person(db, id);
    await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash(id), id, Date.now() + 90 * 864e5).run();
  }
  const env = { DB: verschraenkt(db), HOLE: async () => ({ ok: true, status: 200 }), FOTOS: { async put(k, v) { await dran(); lager.set(k, v); }, async delete(k) { await dran(); lager.delete(k); } } };
  const ruf = async (wer, methode, pfad, body) => {
    const bild = body instanceof Uint8Array;
    const r = await worker.fetch(new Request(URSPRUNG + pfad, { method: methode, headers: { cookie: `__Host-s=${wer}`, origin: URSPRUNG, ...(body ? { 'content-type': bild ? 'image/jpeg' : 'application/json' } : {}) }, body: body ? bild ? body : JSON.stringify(body) : undefined }), env);
    return { status: r.status, ...await r.json() };
  };
  const g = await ruf('lio', 'POST', '/api/groups', { name: 'Test' });
  for (const wer of ['mika', 'noa']) await ruf(wer, 'POST', '/api/join', { code: g.inviteCode });
  const c = await ruf('lio', 'POST', `/api/groups/${g.id}/challenges`, { title: 'Lesen', days: 5 });
  const zeilen = sql => db.roh.prepare(sql).all();
  const verwaist = () => { const da = new Set(zeilen('SELECT photo_key AS k FROM checkins UNION SELECT image_key FROM groups').map(z => z.k)); return [...lager.keys()].filter(k => !da.has(k)); };
  return { ruf, g, c, lager, zeilen, verwaist };
}

test('zwei Fotos gleichzeitig: nur das gültige bleibt im Speicher', async () => {
  const { ruf, g, c, lager, verwaist } = await app();
  await Promise.all([1, 2].map(() => ruf('lio', 'PUT', `/api/challenges/${c.id}/photo`, JPEG)));
  assert.equal(lager.size, 1); assert.deepEqual(verwaist(), []);
  await Promise.all([1, 2].map(() => ruf('lio', 'PUT', `/api/groups/${g.id}/image`, JPEG)));
  assert.equal(lager.size, 2); assert.deepEqual(verwaist(), []);
});

test('ein Foto, das während des Löschens ankommt, bleibt nicht im Speicher', async () => {
  // Die Löschung startet um n Schritte versetzt, damit jede Reihenfolge einmal vorkommt
  for (let n = 0; n < 14; n++) for (const [wer, pfad] of [['lio', c => `/api/challenges/${c.id}?entries=delete`], ['mika', () => '/api/me']]) {
    const { ruf, c, verwaist } = await app();
    const foto = ruf('mika', 'PUT', `/api/challenges/${c.id}/photo`, JPEG);
    for (let i = 0; i < n; i++) await dran();
    const weg = await ruf(wer, 'DELETE', pfad(c)), r = await foto;
    assert.equal(weg.status, 200); assert.ok(r.status < 500, `Schritt ${n}: ${r.status}`);
    assert.deepEqual(verwaist(), [], `Schritt ${n}, ${pfad(c)}`);
  }
});

test('gehen alle gleichzeitig, verschwindet die Gruppe, und das Konto lässt sich danach löschen', async () => {
  const { ruf, g, c, lager, zeilen } = await app();
  await ruf('lio', 'PUT', `/api/challenges/${c.id}/photo`, JPEG);
  await Promise.all(['lio', 'mika', 'noa'].map(wer => ruf(wer, 'DELETE', `/api/groups/${g.id}/membership`)));
  assert.deepEqual([zeilen('SELECT * FROM groups'), zeilen('SELECT * FROM checkins'), lager.size], [[], [], 0]);
  assert.equal((await ruf('lio', 'DELETE', '/api/me')).status, 200);
});

test('gehen beide Admins gleichzeitig oder nehmen sich das Recht, bleibt die Gruppe nicht ohne Admin', async () => {
  for (const tun of [(ruf, g, wer) => ruf(wer, 'DELETE', `/api/groups/${g.id}/membership`), (ruf, g, wer) => ruf(wer, 'PUT', `/api/groups/${g.id}/members/${wer}`, { admin: false })]) {
    const { ruf, g, zeilen } = await app();
    await ruf('lio', 'PUT', `/api/groups/${g.id}/members/mika`, { admin: true });
    await Promise.all(['lio', 'mika'].map(wer => tun(ruf, g, wer)));
    assert.equal(zeilen("SELECT * FROM members WHERE role='admin'").length, 1);
  }
});

test('dieselbe Challenge zweimal gleichzeitig: nur eine entsteht, auch aus einem Vorschlag', async () => {
  const { ruf, g, zeilen } = await app(), sortiert = r => r.map(x => x.status).sort();
  assert.deepEqual(sortiert(await Promise.all([1, 2].map(() => ruf('lio', 'POST', `/api/groups/${g.id}/challenges`, { title: 'Yoga', days: 5 })))), [201, 409]);
  const v = await ruf('lio', 'POST', `/api/groups/${g.id}/suggestions`, { title: 'Malen', days: 5 });
  await Promise.all(['lio', 'mika'].map(wer => ruf(wer, 'POST', `/api/suggestions/${v.id}/start`)));
  assert.deepEqual(zeilen('SELECT title FROM challenges ORDER BY title').map(z => z.title), ['Lesen', 'Malen', 'Yoga']);
});
