import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { hash } from '../src/worker.js';
import { POOL } from '../src/pool.js';
import { neueDb, person } from './d1.mjs';

const URSPRUNG = 'https://discipals.test';
async function app() {
  const db = neueDb();
  await person(db, 'lio', 'Lio');
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('geheim'), 'lio', Date.now() + 6e4).run();
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('alt'), 'lio', Date.now() - 1).run();
  const ruf = (methode, pfad, { body, keks = 'geheim', origin = URSPRUNG, typ = 'application/json', kopf = {}, env = {} } = {}) => worker.fetch(new Request(URSPRUNG + pfad, {
    method: methode, body: body === undefined ? undefined : typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body),
    headers: { ...(keks ? { cookie: `a=1; __Host-s=${keks}` } : {}), ...(origin ? { origin } : {}), ...(body === undefined ? {} : { 'content-type': typ }), ...kopf },
  }), { DB: db, FOTOS: fotos, ...env });
  const lager = new Map(), fotos = {
    async put(k, v) { lager.set(k, v); }, async delete(k) { lager.delete(k); },
    async get(k) { return lager.has(k) ? { body: lager.get(k) } : null; },
  };
  return { db, ruf, lager };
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

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
async function mitFoto() {
  const a = await app();
  await person(a.db, 'mira', 'Mira'); await person(a.db, 'fremd', 'Fremd');
  for (const [k, wer] of [['m', 'mira'], ['f', 'fremd']]) await a.db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash(k), wer, Date.now() + 6e4).run();
  const g = await (await a.ruf('POST', '/api/groups', { body: { name: 'Familie' } })).json();
  await a.ruf('POST', '/api/join', { body: { code: g.inviteCode }, keks: 'm' });
  const c = await (await a.ruf('POST', `/api/groups/${g.id}/challenges`, { body: { template: 'lesen' } })).json();
  return { ...a, g, c, foto: (keks, body = JPEG, typ = 'image/jpeg') => a.ruf('PUT', `/api/challenges/${c.id}/photo`, { body, typ, keks }) };
}

test('ein Foto hakt die Challenge ab und nur die Gruppe sieht es', async () => {
  const { ruf, lager, g, c, foto } = await mitFoto();
  assert.deepEqual(await code(await ruf('PUT', `/api/challenges/${c.id}/checkin`, { body: {} })), [422, 'photo_required']);
  const r = await (await foto('geheim')).json();
  assert.equal(r.first, true);
  assert.ok(r.photo.startsWith(`g/${g.id}/${c.id}/`) && lager.has(r.photo));
  const bild = await ruf('GET', '/api/photos/' + r.photo, { keks: 'm' });
  assert.deepEqual([bild.status, bild.headers.get('content-type'), bild.headers.get('cache-control')], [200, 'image/jpeg', 'private, max-age=86400']);
  assert.deepEqual(new Uint8Array(await bild.arrayBuffer()), JPEG);
  assert.deepEqual(await code(await ruf('GET', '/api/photos/' + r.photo, { keks: 'f' })), [404, 'photo_not_found']);
  assert.deepEqual(await code(await ruf('GET', '/api/photos/' + r.photo, { keks: null })), [401, 'login_required']);
  assert.deepEqual(await code(await ruf('GET', `/api/groups/${g.id}/photos`, { keks: 'f' })), [404, 'group_not_found']);
  const liste = await (await ruf('GET', `/api/groups/${g.id}/photos`, { keks: 'm' })).json();
  assert.deepEqual(liste.photos.map(f => [f.name, f.me, f.photo]), [['Lio', false, r.photo]]);
});

test('Foto und Text zugleich Pflicht: der Text kommt mit dem Foto, ohne ihn bleibt kein Bild im Speicher', async () => {
  const { ruf, db, lager, c } = await mitFoto();
  await ruf('PUT', `/api/challenges/${c.id}`, { body: { needsText: true } });
  const foto = kopf => ruf('PUT', `/api/challenges/${c.id}/photo`, { body: JPEG, typ: 'image/jpeg', kopf });
  assert.deepEqual(await code(await foto()), [422, 'text_required']);
  assert.deepEqual(await code(await foto({ 'x-note': '%' })), [422, 'field_invalid']);
  assert.deepEqual(await code(await ruf('PUT', `/api/challenges/${c.id}/checkin`, { body: { note: 'nur Text' } })), [422, 'photo_required']);
  assert.deepEqual(await code(await foto({ 'x-note': 'Text', 'x-account': 'mira' })), [409, 'account_changed']);
  assert.equal(lager.size, 0);
  assert.equal((await foto({ 'x-account': 'lio', 'x-note': encodeURIComponent('Schöne Bäume 🌳') })).status, 200);
  assert.equal(db.roh.prepare('SELECT note FROM checkins').get().note, 'Schöne Bäume 🌳');
});

test('ein Schlüssel vom Gerät wird nie als Foto angenommen', async () => {
  const { ruf, db, c, foto } = await mitFoto();
  const fremdes = (await (await foto('m')).json()).photo;
  await foto('geheim');
  await ruf('PUT', `/api/challenges/${c.id}/checkin`, { body: { note: 'meins', photoKey: fremdes } });
  const meins = db.roh.prepare("SELECT photo_key, note FROM checkins WHERE user_id='lio'").get();
  assert.notEqual(meins.photo_key, fremdes);
  assert.equal(meins.note, 'meins');
  assert.deepEqual(await code(await ruf('GET', '/api/photos/g/x/y/2026-12-24/z')), [404, 'photo_not_found']);
  assert.deepEqual(await code(await ruf('GET', '/api/photos/..%2Fgeheim')), [404, 'photo_not_found']);
});

test('nur kleine JPEGs werden angenommen', async () => {
  const { lager, foto } = await mitFoto();
  assert.deepEqual(await code(await foto('geheim', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1]))), [422, 'photo_invalid']);
  assert.deepEqual(await code(await foto('geheim', JPEG, 'image/png')), [415, 'jpeg_required']);
  const gross = new Uint8Array(1024 * 1024 + 1); gross.set([0xff, 0xd8, 0xff]);
  assert.deepEqual(await code(await foto('geheim', gross)), [413, 'photo_too_large']);
  assert.equal(lager.size, 0);
});

test('ein neues Foto ersetzt das alte, zurücknehmen löscht es, der Kommentar bleibt beim Ersetzen', async () => {
  const { ruf, db, lager, c, foto } = await mitFoto();
  const eins = (await (await foto('geheim')).json()).photo;
  await ruf('PUT', `/api/challenges/${c.id}/checkin`, { body: { note: 'Kapitel 9' } });
  const zweiAntwort = await (await foto('geheim')).json();
  assert.equal(zweiAntwort.first, false);
  assert.deepEqual([...lager.keys()], [zweiAntwort.photo]);
  assert.notEqual(eins, zweiAntwort.photo);
  assert.equal(db.roh.prepare('SELECT note FROM checkins').get().note, 'Kapitel 9');
  await ruf('DELETE', `/api/challenges/${c.id}/checkin`);
  assert.equal(lager.size, 0);
});

test('ein Fremder kann kein Foto in eine Challenge laden', async () => {
  const { lager, foto } = await mitFoto();
  assert.deepEqual(await code(await foto('f')), [404, 'challenge_not_found']);
  assert.equal(lager.size, 0);
});

test('ohne Fotospeicher antworten die Foto-Adressen mit 503, der Rest läuft', async () => {
  const { ruf, c } = await mitFoto();
  const ohne = { env: { FOTOS: undefined } };
  assert.deepEqual(await code(await ruf('PUT', `/api/challenges/${c.id}/photo`, { body: JPEG, typ: 'image/jpeg', ...ohne })), [503, 'photos_unavailable']);
  assert.deepEqual(await code(await ruf('GET', '/api/photos/g/a/b/2026-12-24/c', ohne)), [503, 'photos_unavailable']);
  assert.equal((await ruf('GET', '/api/today', ohne)).status, 200);
  assert.equal((await ruf('DELETE', `/api/challenges/${c.id}/checkin`, ohne)).status, 200);
});

test('das Gruppenbild setzt, wechselt und entfernt, wer bearbeiten darf, und nur Mitglieder sehen es', async () => {
  const { ruf, lager, g } = await mitFoto(), pfad = `/api/groups/${g.id}/image`, bild = (keks, body = JPEG, typ = 'image/jpeg') => ruf('PUT', pfad, { body, typ, keks });
  assert.equal((await (await ruf('GET', '/api/today')).json()).groups[0].image, null);
  assert.deepEqual(await code(await ruf('GET', pfad)), [404, 'image_not_found']);
  // Falsches kommt nicht in den Speicher
  assert.deepEqual(await code(await bild('geheim', JPEG, 'image/png')), [415, 'jpeg_required']);
  assert.deepEqual(await code(await bild('geheim', new Uint8Array([1, 2, 3, 4]))), [422, 'photo_invalid']);
  assert.deepEqual(await code(await bild('f')), [404, 'group_not_found']);
  assert.equal(lager.size, 0);
  const a = await (await bild('geheim')).json();
  assert.ok(a.image && !a.image.includes('/'));
  assert.equal(lager.size, 1);
  // Die Marke steht bei Heute und in der Gruppe, der Schlüssel nirgends
  assert.equal((await (await ruf('GET', '/api/today')).json()).groups[0].image, a.image);
  assert.equal((await (await ruf('GET', `/api/groups/${g.id}`, { keks: 'm' })).json()).image, a.image);
  const r = await ruf('GET', pfad, { keks: 'm' });
  assert.equal(r.status, 200); assert.equal(r.headers.get('content-type'), 'image/jpeg'); assert.match(r.headers.get('cache-control'), /private/);
  assert.deepEqual(await code(await ruf('GET', pfad, { keks: 'f' })), [404, 'image_not_found']);
  assert.equal((await ruf('GET', pfad, { keks: null })).status, 401);
  // Wechseln räumt das alte Bild weg
  const b = await (await bild('m')).json();
  assert.notEqual(b.image, a.image); assert.equal(lager.size, 1);
  // Dürfen nur Admins bearbeiten, kommt ein Mitglied nicht mehr dran
  await ruf('PUT', `/api/groups/${g.id}`, { body: { editBy: 'admins' } });
  assert.deepEqual(await code(await bild('m')), [403, 'admin_only']);
  assert.deepEqual(await code(await ruf('DELETE', pfad, { keks: 'm' })), [403, 'admin_only']);
  assert.equal(lager.size, 1);
  assert.equal((await (await ruf('DELETE', pfad)).json()).image, null);
  assert.equal(lager.size, 0);
  assert.deepEqual(await code(await ruf('GET', pfad)), [404, 'image_not_found']);
});

test('mit der Gruppe verschwindet auch ihr Bild aus dem Speicher', async () => {
  const { ruf, lager, g } = await mitFoto();
  await ruf('PUT', `/api/groups/${g.id}/image`, { body: JPEG, typ: 'image/jpeg' });
  assert.equal(lager.size, 1);
  await ruf('DELETE', `/api/groups/${g.id}/membership`, { keks: 'm' });
  assert.equal(lager.size, 1);
  assert.deepEqual(await (await ruf('DELETE', `/api/groups/${g.id}/membership`)).json(), { left: true, deleted: true });
  assert.equal(lager.size, 0);
});

test('ohne Fotospeicher antwortet auch das Gruppenbild mit 503', async () => {
  const { ruf, g } = await mitFoto();
  assert.deepEqual(await code(await ruf('PUT', `/api/groups/${g.id}/image`, { body: JPEG, typ: 'image/jpeg', env: { FOTOS: undefined } })), [503, 'photos_unavailable']);
});

test('eine Challenge lässt sich über die Adresse ändern, ein Fremder kommt nicht dran', async () => {
  const { ruf, c } = await mitFoto();
  const r = await ruf('PUT', `/api/challenges/${c.id}`, { body: { title: 'Vorlesen', startAmount: 20 } });
  assert.equal(r.status, 200);
  assert.deepEqual((({ title, startAmount }) => [title, startAmount])(await r.json()), ['Vorlesen', 20]);
  assert.deepEqual(await code(await ruf('PUT', `/api/challenges/${c.id}`, { body: { title: 'Meins' }, keks: 'f' })), [404, 'challenge_not_found']);
  assert.equal((await ruf('PUT', `/api/challenges/${c.id}`, { body: { title: 'Meins' }, keks: null })).status, 401);
});

test('die Vorschau einer Einladung geht ohne Anmeldung und nennt kein Mitglied', async () => {
  const { db, ruf } = await app();
  await person(db, 'mira', 'Mira Beispiel');
  const g = await (await ruf('POST', '/api/groups', { body: { name: 'Die Jungs' } })).json();
  await db.prepare('INSERT INTO members(group_id, user_id, joined_at) VALUES(?,?,?)').bind(g.id, 'mira', Date.now()).run();
  // Eine feste Uhr für Anlegen, Abhaken und Vorschau: Der Test hängt nicht am Kalender
  const uhr = { UHR: () => Date.parse('2026-12-12T10:00:00+01:00') };
  const schau = (c, mehr = {}) => ruf('POST', '/api/invite', { keks: null, body: { code: c }, env: uhr, ...mehr });
  const leer = await schau(g.inviteCode);
  assert.equal(leer.status, 200);
  assert.equal(leer.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await leer.json(), { name: 'Die Jungs', members: 2, challenge: null });
  const angelegt = await ruf('POST', `/api/groups/${g.id}/challenges`, { body: { template: 'liegestuetze', title: 'Liegestütz-Dezember', startDay: '2026-12-01' }, env: uhr });
  assert.equal(angelegt.status, 201);
  const c = await angelegt.json();
  assert.equal((await ruf('PUT', `/api/challenges/${c.id}/checkin`, { body: { note: 'Geheime Notiz' }, env: uhr })).status, 200);
  const r = await schau(g.inviteCode.toUpperCase());
  const text = await r.text(), v = JSON.parse(text);
  // Nur diese Felder, sonst nichts: keine Mitglieder, Kennungen, Einträge, kein Bild, kein Code für mehr
  assert.deepEqual(Object.keys(v).sort(), ['challenge', 'members', 'name']);
  assert.deepEqual(Object.keys(v.challenge).sort(), ['color', 'day', 'days', 'kind', 'title']);
  assert.deepEqual([v.members, v.challenge.title, v.challenge.day, v.challenge.days], [2, 'Liegestütz-Dezember', 12, c.days]);
  for (const nie of ['Lio', 'Mira', 'lio', 'mira', 'Geheime', g.id, c.id]) assert.ok(!text.includes(nie), nie);
  // Ein falscher oder alter Code verrät nichts
  for (const falsch of ['gibtsnicht', '', 'a b', undefined, 7]) assert.deepEqual(await code(await schau(falsch)), [404, 'invite_not_found']);
  const neu = await (await ruf('POST', `/api/groups/${g.id}/invite`)).json();
  assert.deepEqual(await code(await schau(g.inviteCode)), [404, 'invite_not_found']);
  assert.equal((await schau(neu.inviteCode)).status, 200);
  // Der Code steht nie in der Adresse (dort läse ihn das Protokoll mit), und die Anfrage geht nur aus der App
  assert.notEqual((await ruf('GET', `/api/invite/${neu.inviteCode}`, { keks: null, origin: null })).status, 200);
  assert.deepEqual(await code(await schau(neu.inviteCode, { origin: 'https://boese.test' })), [403, 'origin_forbidden']);
  assert.deepEqual(await code(await schau(neu.inviteCode, { origin: null })), [403, 'origin_forbidden']);
});
