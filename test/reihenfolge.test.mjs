import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { neueDb, person } from './d1.mjs';
import { neueGruppe, beitreten, sortiere, heuteFuer, starteChallenge } from '../src/kern.js';
import worker, { hash } from '../src/worker.js';

const JETZT = Date.parse('2026-12-10T10:00:00+01:00');
const namen = async (db, wer) => (await heuteFuer(db, wer, JETZT)).groups.map(g => g.name);
async function drei() {
  const db = neueDb(), g = {};
  await person(db, 'lio', 'Lio'); await person(db, 'mira', 'Mira');
  for (const [i, n] of ['A', 'B', 'C'].entries()) { g[n] = await neueGruppe(db, 'lio', { name: n }, JETZT + i); await beitreten(db, 'mira', { code: g[n].inviteCode }, JETZT + i); }
  return { db, g };
}

test('die eigene Reihenfolge der Gruppen gilt nur für mich, auch für die Challenges auf Heute', async () => {
  const { db, g } = await drei();
  for (const n of ['A', 'C']) await starteChallenge(db, 'lio', g[n].id, { template: 'liegestuetze' }, JETZT);
  assert.deepEqual(await namen(db, 'lio'), ['A', 'B', 'C'], 'ohne Wahl nach Beitritt');
  await sortiere(db, 'lio', { order: [g.C.id, g.A.id, g.B.id] });
  assert.deepEqual(await namen(db, 'lio'), ['C', 'A', 'B']);
  assert.deepEqual((await heuteFuer(db, 'lio', JETZT)).challenges.map(c => c.group.name), ['C', 'A']);
  assert.deepEqual(await namen(db, 'mira'), ['A', 'B', 'C'], 'andere sehen ihre eigene Reihenfolge');
});

test('neue und nicht genannte Gruppen stehen hinten, fremde Kennungen bewirken nichts', async () => {
  const { db, g } = await drei();
  const fremd = await neueGruppe(db, 'mira', { name: 'Fremd' }, JETZT + 9);
  await sortiere(db, 'lio', { order: [g.C.id, g.B.id, g.A.id] });
  await neueGruppe(db, 'lio', { name: 'D' }, JETZT + 10);
  assert.deepEqual(await namen(db, 'lio'), ['C', 'B', 'A', 'D']);
  assert.deepEqual(await sortiere(db, 'lio', { order: [fremd.id, 'gibtsnicht', g.B.id] }), { sorted: true });
  assert.deepEqual(await namen(db, 'lio'), ['B', 'A', 'C', 'D']);
  assert.deepEqual(await namen(db, 'mira'), ['A', 'B', 'C', 'Fremd']);
});

test('die Adresse zum Sortieren braucht Anmeldung und eigene Seite und lehnt Unsinn ab', async () => {
  const { db, g } = await drei(), hier = 'https://discipals.test';
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('geheim'), 'lio', Date.now() + 6e4).run();
  const ruf = async (body, { keks = 'geheim', origin = hier } = {}) => (await worker.fetch(new Request(hier + '/api/me/groups', { method: 'PUT', body: JSON.stringify(body), headers: { origin, 'content-type': 'application/json', ...(keks ? { cookie: `__Host-s=${keks}` } : {}) } }), { DB: db })).status;
  const order = [g.B.id, g.C.id, g.A.id];
  assert.equal(await ruf({ order }, { keks: null }), 401);
  assert.equal(await ruf({ order }, { origin: 'https://boese.test' }), 403);
  for (const falsch of [undefined, 'x', [1], [g.A.id, g.A.id], ['x'.repeat(41)], Array.from({ length: 501 }, (_, i) => 'g' + i)]) assert.equal(await ruf({ order: falsch }), 422);
  assert.deepEqual(await namen(db, 'lio'), ['A', 'B', 'C']);
  assert.equal(await ruf({ order }), 200);
  assert.deepEqual(await namen(db, 'lio'), ['B', 'C', 'A']);
});

test('beim Ziehen tauscht eine Gruppe über der Mitte des Nachbarn den Platz und springt nicht zurück', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const { ordne, tauscht } = new Function(`${app.slice(app.indexOf('const ordne ='), app.indexOf('// Lange halten hebt'))}; return { ordne, tauscht };`)();
  // Eine schmale Gruppe (40) zieht nach rechts an einer breiten (200) vorbei, Abstand 6
  const breit = { links: 46, breite: 200 };
  assert.equal(tauscht(105, 40, null, breit), 0);
  assert.equal(tauscht(107, 40, null, breit), 1);
  assert.equal(tauscht(107, 40, { links: 0, breite: 200 }, null), 0, 'nach dem Tausch bleibt sie rechts');
  assert.equal(tauscht(99, 40, { links: 0, breite: 200 }, null), -1);
  assert.equal(tauscht(0, 40, null, null), 0);
  assert.deepEqual(ordne([{ id: 'a' }, { id: 'neu' }, { id: 'b' }], ['b', 'a']).map(g => g.id), ['b', 'a', 'neu']);
  // Ein Neuzeichnen darf die angehobene Gruppe nicht unter dem Finger wegnehmen
  assert.match(app, /function setze\(\.\.\.teile\) \{\n[^\n]*\n  if \(zieht\) return void \(wartet = true\);/);
});

test('zwei Reihenfolgen kurz nacheinander kommen in dieser Folge an, auch nach einem Fehler', async () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), von = app.indexOf('let sortiert ='), los = [], da = [];
  const speichere = new Function('ruf', `${app.slice(von, app.indexOf('function sortierbar'))}; return speichereFolge;`)((m, p, b) => { da.push(b.order); return new Promise((ja, nein) => los.push({ ja, nein })); });
  const dran = () => new Promise(r => setImmediate(r));
  const eins = speichere(['b', 'a']), zwei = speichere(['a', 'b']);
  await dran(); assert.deepEqual(da, [['b', 'a']], 'die zweite wartet');
  los[0].nein(new Error('Kein Netz.')); await assert.rejects(eins);
  await dran(); assert.deepEqual(da, [['b', 'a'], ['a', 'b']]);
  los[1].ja({}); await zwei;
});
