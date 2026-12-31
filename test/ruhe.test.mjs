// Nachtruhe und die drei Schalter im Profil
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { hash } from '../src/anmeldung.js';
import * as k from '../src/kern.js';
import { abholen, nachAbhaken, stupse, erinnere, morgens, abonniere, stelle, schalter, lage, FERTIG, TAGSUEBER } from '../src/push.js';
import { neueDb, person } from './d1.mjs';

const GERAET = n => `https://fcm.googleapis.com/fcm/send/${n}`, am = (tag, uhr) => Date.parse(`${tag}T${uhr}:00+01:00`);
async function aufbau() {
  const db = neueDb(), gesendet = [], opt = { absender: 'https://dev.discipals.app', hole: async adresse => { gesendet.push(adresse); return new Response(null, { status: 201 }); } };
  const start = am('2026-12-01', '09:00');
  for (const [id, name] of [['lio', 'Lio'], ['mira', 'Mira'], ['ben', 'Ben']]) { await person(db, id, name); await abonniere(db, id, { endpoint: GERAET(id) }, start); }
  const g = await k.neueGruppe(db, 'lio', { name: 'Die Jungs' }, start);
  for (const w of ['mira', 'ben']) await k.beitreten(db, w, { code: g.inviteCode }, start);
  const c = await k.starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startAmount: 24, step: 0, startDay: '2026-12-01', days: 10 }, start);
  const hake = async (wer, wann) => { await k.hakeAb(db, wer, c.id, {}, wann); return nachAbhaken(db, wer, c.id, { ...opt, jetzt: wann }); };
  const liegt = () => db.roh.prepare('SELECT user_id, body FROM notifications ORDER BY user_id').all();
  const wartet = () => db.roh.prepare('SELECT user_id FROM held_notifications ORDER BY user_id').all().map(z => z.user_id);
  return { db, opt, g, c, gesendet, hake, liegt, wartet };
}

test('am Tag geht die Meldung sofort raus, um 21:59 noch, um 22:00 nicht mehr', async () => {
  const { hake, gesendet, wartet } = await aufbau();
  assert.equal(await hake('mira', am('2026-12-02', '21:59')), 2);
  assert.equal(gesendet.length, 2);
  assert.equal(await hake('ben', am('2026-12-02', '22:00')), 0);
  assert.equal(gesendet.length, 2);
  assert.deepEqual(wartet(), ['lio', 'mira']);
});

test('was nach Mitternacht anfällt, kommt um 7 Uhr als eine Meldung je Person', async () => {
  const { db, opt, hake, gesendet, liegt, wartet } = await aufbau();
  await hake('mira', am('2026-12-03', '00:30'));
  await hake('ben', am('2026-12-03', '06:10'));
  assert.equal(gesendet.length, 0);
  assert.deepEqual(wartet(), ['ben', 'lio', 'lio', 'mira']);
  assert.deepEqual(await morgens(db, { ...opt, jetzt: am('2026-12-03', '06:59') }), { sent: 0, devices: 0 });
  // Ben hat inzwischen selbst abgehakt: Das „Wo bist du?“ hat sich erledigt. Mira war schon fertig und erfährt von Ben.
  assert.deepEqual(await morgens(db, { ...opt, jetzt: am('2026-12-03', '07:00') }), { sent: 2, devices: 2 });
  assert.deepEqual([...gesendet].sort(), [GERAET('lio'), GERAET('mira')]);
  const z = liegt();
  assert.deepEqual(z.map(x => x.user_id), ['lio', 'mira']);
  assert.match(z[0].body, /Mira.* Und eine weitere Meldung aus der Nacht\.$/);
  assert.deepEqual(wartet(), []);
  // Ein zweiter Lauf schickt nichts doppelt
  assert.deepEqual(await morgens(db, { ...opt, jetzt: am('2026-12-03', '08:00') }), { sent: 0, devices: 0 });
});

test('was am späten Abend anfiel, betrifft um 7 Uhr den Tag davor und fällt weg', async () => {
  const { db, opt, hake, gesendet, wartet } = await aufbau();
  await hake('mira', am('2026-12-02', '23:15'));
  assert.deepEqual(wartet(), ['ben', 'lio']);
  assert.deepEqual(await morgens(db, { ...opt, jetzt: am('2026-12-03', '07:00') }), { sent: 0, devices: 0 });
  assert.equal(gesendet.length, 0);
  assert.deepEqual(wartet(), []);
});

test('auch ein Stups wartet in der Nacht bis 7 Uhr', async () => {
  const { db, opt, c, gesendet, liegt } = await aufbau();
  const r = await stupse(db, 'lio', c.id, { userId: 'mira' }, { ...opt, jetzt: am('2026-12-03', '01:00') });
  assert.equal(r.teased, true); assert.equal(r.devices, 0); assert.equal(gesendet.length, 0);
  await morgens(db, { ...opt, jetzt: am('2026-12-03', '07:05') });
  assert.deepEqual(gesendet, [GERAET('mira')]);
  assert.equal(liegt()[0].body, r.text);
});

test('drei Schalter: jeder stellt nur seine Art von Meldung ab', async () => {
  const { db, opt, c, gesendet, hake } = await aufbau();
  assert.deepEqual(await schalter(db, 'lio'), { checkin: true, tease: true, evening: true, hours: [20] });
  assert.deepEqual(await stelle(db, 'lio', { checkin: false }), { checkin: false, tease: true, evening: true, hours: [20] });
  await hake('mira', am('2026-12-02', '12:00'));
  assert.deepEqual(gesendet, [GERAET('ben')]);
  // Anstupsen ist für Lio noch an, für Ben aus. Wer stupst, merkt keinen Unterschied.
  await stelle(db, 'ben', { tease: false }); gesendet.length = 0;
  assert.equal((await stupse(db, 'mira', c.id, { userId: 'lio' }, { ...opt, jetzt: am('2026-12-02', '12:10') })).devices, 1);
  const still = await stupse(db, 'mira', c.id, { userId: 'ben' }, { ...opt, jetzt: am('2026-12-02', '12:10') });
  assert.equal(still.teased, true); assert.equal(still.devices, 0);
  assert.deepEqual(gesendet, [GERAET('lio')]);
  // Abend: Lio hat ihn noch an, Ben schaltet ihn ab
  await stelle(db, 'ben', { evening: false }); gesendet.length = 0;
  assert.equal((await erinnere(db, { ...opt, jetzt: am('2026-12-02', '20:05') })).reminded, 1);
  assert.deepEqual(gesendet, [GERAET('lio')]);
  await assert.rejects(stelle(db, 'lio', { tease: 'nein' }), { code: 'field_invalid' });
});

test('die Schalter hängen am Konto: lesen und stellen über /api/push/settings', async () => {
  const db = neueDb(), ORT = 'https://dev.discipals.app';
  await person(db, 'lio', 'Lio');
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('lio'), 'lio', Date.now() + 6e4).run();
  const ruf = (methode, body, keks = '__Host-s=lio') => worker.fetch(new Request(ORT + '/api/push/settings', { method: methode, body: body && JSON.stringify(body), headers: { origin: ORT, cookie: keks, ...(body ? { 'content-type': 'application/json' } : {}) } }), { DB: db });
  assert.deepEqual(await (await ruf('GET')).json(), { checkin: true, tease: true, evening: true, hours: [20] });
  assert.deepEqual(await (await ruf('PUT', { evening: false })).json(), { checkin: true, tease: true, evening: false, hours: [20] });
  assert.deepEqual(await (await ruf('GET')).json(), { checkin: true, tease: true, evening: false, hours: [20] });
  assert.equal((await ruf('PUT', { checkin: 1 })).status, 422);
  assert.equal((await ruf('GET', null, '')).status, 401);
});

test('um 7 Uhr zählt der Schalter, wie er dann steht, und nur seine Art fällt weg', async () => {
  const { db, opt, c, gesendet, hake, liegt, wartet } = await aufbau();
  const stups = await stupse(db, 'lio', c.id, { userId: 'mira' }, { ...opt, jetzt: am('2026-12-03', '01:00') });
  await hake('ben', am('2026-12-03', '02:00'));
  assert.deepEqual(wartet(), ['lio', 'mira', 'mira']);
  // Mira schaltet Anstupsen in der Nacht ab: der Stups fällt weg, die Meldung über Ben kommt
  await stelle(db, 'mira', { tease: false });
  assert.deepEqual(await morgens(db, { ...opt, jetzt: am('2026-12-03', '07:00') }), { sent: 2, devices: 2 });
  const mira = liegt().find(z => z.user_id === 'mira');
  assert.notEqual(mira.body, stups.text); assert.match(mira.body, /Ben/); assert.doesNotMatch(mira.body, /aus der Nacht/);
  assert.deepEqual(gesendet.sort(), [GERAET('lio'), GERAET('mira')]);
  assert.deepEqual(wartet(), []);
});

test('wer die Gruppe verlässt oder rausgenommen wird, bekommt um 7 Uhr nichts mehr von ihr', async () => {
  const { db, opt, g, gesendet, hake, liegt, wartet } = await aufbau();
  await hake('mira', am('2026-12-03', '00:30'));
  assert.deepEqual(wartet(), ['ben', 'lio']);
  await k.entferne(db, 'lio', g.id, 'ben');
  assert.deepEqual(wartet(), ['lio']);
  // Auch eine Zeile, die das Aufräumen verpasst hat, geht nicht mehr raus
  db.roh.prepare("INSERT INTO held_notifications(id, user_id, group_id, challenge_id, art, title, body, created_at) SELECT 'rest', 'ben', group_id, challenge_id, art, title, body, created_at FROM held_notifications").run();
  assert.deepEqual(await morgens(db, { ...opt, jetzt: am('2026-12-03', '07:00') }), { sent: 1, devices: 1 });
  assert.deepEqual(gesendet, [GERAET('lio')]);
  assert.deepEqual(liegt().map(z => z.user_id), ['lio']);
  assert.deepEqual(wartet(), []);
  // Verlassen räumt genauso auf
  await hake('lio', am('2026-12-04', '00:30'));
  assert.deepEqual(wartet(), ['mira']);
  await k.verlasse(db, 'mira', g.id);
  assert.deepEqual(wartet(), []);
});

test('scheitert das Ablegen um 7 Uhr, wartet die Meldung weiter und kommt beim nächsten Lauf', async () => {
  const { db, opt, hake, gesendet, liegt, wartet } = await aufbau();
  await hake('mira', am('2026-12-03', '00:30'));
  const stapel = db.batch;
  db.batch = async () => { throw new Error('Datenbank weg'); };
  await assert.rejects(morgens(db, { ...opt, jetzt: am('2026-12-03', '07:00') }), /Datenbank weg/);
  db.batch = stapel;
  assert.deepEqual(wartet(), ['ben', 'lio']); assert.deepEqual(liegt(), []); assert.equal(gesendet.length, 0);
  assert.deepEqual(await morgens(db, { ...opt, jetzt: am('2026-12-03', '08:00') }), { sent: 2, devices: 2 });
  assert.deepEqual(wartet(), []);
});

test('abholen nimmt dieselbe Uhr wie das Ablegen', async () => {
  const { db, hake } = await aufbau(), ORT = 'https://dev.discipals.app';
  await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('lio'), 'lio', Date.now() + 6e4).run();
  await hake('mira', am('2026-12-02', '12:00'));
  const holt = async uhr => (await (await worker.fetch(new Request(ORT + '/api/push/next', { headers: { origin: ORT, cookie: '__Host-s=lio' } }), { DB: db, ...(uhr ? { UHR: () => am('2026-12-02', uhr) } : {}) })).json()).all.length;
  assert.equal(await holt('12:10'), 1);
  assert.equal(await holt('12:31'), 0);
  // Ohne Uhr aus dem Test gilt die echte Zeit: die Meldung von damals ist längst zu alt
  assert.equal(await holt(), 0);
});

test('wer schon fertig ist, erfährt nachts Abgehaktes um 7 Uhr', async () => {
  const { db, opt, hake, liegt, wartet } = await aufbau();
  await hake('mira', am('2026-12-03', '00:30'));
  await hake('ben', am('2026-12-03', '00:40'));
  assert.deepEqual(wartet(), ['ben', 'lio', 'lio', 'mira']);
  // Ben war nach Mira dran: „Wo bist du?“ passt nicht mehr. Mira war fertig und erfährt von Ben.
  await morgens(db, { ...opt, jetzt: am('2026-12-03', '07:00') });
  assert.deepEqual(liegt().map(z => z.user_id), ['lio', 'mira']);
  const text = liegt()[1].body;
  assert.ok(FERTIG.some(s => s.replace('{wer}', 'Ben').replace('{was}', '24 Liegestütze') === text), text);
});

test('eigene Uhrzeiten: jede Person wird genau zu ihren Stunden erinnert, solange etwas offen ist', async () => {
  const { db, opt, c, gesendet, liegt } = await aufbau(), um = async (uhr, tag = '2026-12-02') => { gesendet.length = 0; await erinnere(db, { ...opt, jetzt: am(tag, uhr) }); return [...gesendet].sort(); };
  await stelle(db, 'lio', { hours: [20, 8, 13] });
  await stelle(db, 'mira', { hours: [13] });
  assert.deepEqual(await um('08:00'), [GERAET('lio')]);
  assert.ok(TAGSUEBER.some(s => s.replace('{was}', '24 Liegestütze') === liegt()[0].body), 'morgens nicht „Der Tag ist fast rum“');
  assert.deepEqual(await um('08:30'), [], 'ein zweiter Lauf in derselben Stunde erinnert nicht noch einmal');
  assert.deepEqual(await um('09:00'), []);
  assert.deepEqual(await um('13:00'), [GERAET('lio'), GERAET('mira')]);
  await k.hakeAb(db, 'lio', c.id, {}, am('2026-12-02', '14:00'));
  assert.deepEqual(await um('20:00'), [GERAET('ben')], 'Lio ist fertig, Mira will nur mittags, Ben hat nichts geändert');
  assert.deepEqual(await um('08:00', '2026-12-03'), [GERAET('lio')], 'am nächsten Tag wieder');
});

test('eigene Uhrzeiten: ein bis drei verschiedene volle Stunden außerhalb der Nachtruhe, sonst ändert sich nichts', async () => {
  const { db } = await aufbau();
  assert.deepEqual((await stelle(db, 'lio', { hours: [21, 7] })).hours, [7, 21]);
  for (const hours of [[], [6], [22], [8, 8], [7, 8, 9, 10], [8.5], ['8'], '8', null, 8])
    await assert.rejects(stelle(db, 'lio', { evening: false, hours }), { code: 'field_invalid' }, JSON.stringify(hours));
  assert.deepEqual(await schalter(db, 'lio'), { checkin: true, tease: true, evening: true, hours: [7, 21] });
});

test('die Zeit der Gruppe zählt, auch am Tag der Zeitumstellung', async () => {
  const { db, opt } = await aufbau();
  await db.prepare("UPDATE challenges SET start_day='2027-03-20', days=20").run();
  // 28. März 2027: In Berlin springt die Uhr von 2 auf 3 Uhr, 20 Uhr ist danach 18 Uhr UTC
  assert.equal((await erinnere(db, { ...opt, jetzt: Date.parse('2027-03-27T19:00:00Z') })).reminded, 3);
  assert.equal((await erinnere(db, { ...opt, jetzt: Date.parse('2027-03-28T18:00:00Z') })).reminded, 3);
  assert.equal((await erinnere(db, { ...opt, jetzt: Date.parse('2027-03-28T19:00:00Z') })).reminded, 0);
});

test('die App erfährt, ob überhaupt eine Erinnerung ankommt', async () => {
  const { db } = await aufbau();
  assert.deepEqual(await lage(db, 'lio'), { devices: 1, evening: true, hours: [20] });
  await db.prepare("DELETE FROM push_subscriptions WHERE user_id='lio'").run();
  await stelle(db, 'lio', { evening: false });
  assert.deepEqual(await lage(db, 'lio'), { devices: 0, evening: false, hours: [20] });
});

test('eigene Texte aus der Nacht kommen um 7 Uhr einzeln an, der Rest bleibt eine Meldung', async () => {
  const { db, opt, c, hake, gesendet, liegt } = await aufbau();
  const nachts = am('2026-12-03', '01:00');
  await hake('ben', nachts);
  await stupse(db, 'ben', c.id, { userId: 'mira', text: 'Wo bleibst du? 👀' }, { ...opt, jetzt: nachts });
  await stupse(db, 'lio', c.id, { userId: 'mira', text: 'Du schaffst das! 💪' }, { ...opt, jetzt: nachts });
  await morgens(db, { ...opt, jetzt: am('2026-12-03', '07:00') });
  const mira = liegt().filter(z => z.user_id === 'mira').map(z => z.body);
  assert.equal(mira.length, 3, mira.join('\n'));
  assert.ok(mira.some(t => t.includes('Wo bleibst du? 👀'))); assert.ok(mira.some(t => t.includes('Du schaffst das! 💪')));
  assert.equal(mira.some(t => /aus der Nacht/.test(t)), false);
  // Geweckt wird das Gerät trotzdem nur einmal
  assert.equal(gesendet.filter(a => a === GERAET('mira')).length, 1);
});

test('wer nachts etwas schreibt und dann aus der Gruppe genommen wird, dessen Text geht nicht mehr raus', async () => {
  const { db, opt, g, c, wartet } = await aufbau();
  await stupse(db, 'ben', c.id, { userId: 'mira', text: 'Wo bleibst du?' }, { ...opt, jetzt: am('2026-12-03', '01:00') });
  assert.deepEqual(wartet(), ['mira']);
  await k.entferne(db, 'lio', g.id, 'ben');
  assert.deepEqual(wartet(), []);
});

test('selbst geschriebene Texte: keiner fehlt beim Abholen, keiner bleibt liegen', async () => {
  const { db, opt, c, liegt, wartet } = await aufbau(), mittag = am('2026-12-02', '12:00');
  // Sechs Texte und sechs Meldungen der App in einer halben Stunde: alle Texte kommen, von der App höchstens fünf
  for (let i = 0; i < 6; i++) for (const autor of ['ben', null]) await db.prepare('INSERT INTO notifications(id, user_id, group_id, title, body, created_at, author) VALUES(?,?,?,?,?,?,?)').bind(`${autor}${i}`, 'mira', 'g', 't', autor ? 'Text' : 'App', mittag + i, autor).run();
  const { all } = await abholen(db, 'mira', mittag + 6e4);
  assert.deepEqual([all.filter(m => m.body === 'Text').length, all.filter(m => m.body === 'App').length], [6, 5]);
  // Der stündliche Lauf räumt auch ohne neue Meldung auf
  await morgens(db, { ...opt, jetzt: am('2026-12-03', '13:00') });
  assert.deepEqual(liegt(), []);
  // Verschwindet das Konto, während der Stups noch unterwegs ist, wird der Text weder abgelegt noch aufgehoben
  for (const uhrzeit of ['12:00', '01:00']) {
    const stapel = db.batch;
    db.batch = async l => { db.batch = stapel; db.roh.prepare("DELETE FROM users WHERE id='ben'").run(); return stapel(l); };
    await stupse(db, 'ben', c.id, { userId: 'mira', text: 'Noch schnell' }, { ...opt, jetzt: am('2026-12-04', uhrzeit) });
    assert.deepEqual([liegt(), wartet()], [[], []]);
    db.roh.prepare("INSERT INTO users(id, name, created_at) VALUES('ben','Ben',1)").run();
    db.roh.prepare("INSERT INTO members(group_id, user_id, joined_at) SELECT id, 'ben', 1 FROM groups").run();
    db.roh.prepare('DELETE FROM teases').run();
  }
});
