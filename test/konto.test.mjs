// Konto löschen (ADR-0015): alles von der Person geht, die Gruppen der anderen bleiben
import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { hash, SITZUNG_TAGE } from '../src/anmeldung.js';
import { FRISCH_MINUTEN } from '../src/wege.js';
import * as k from '../src/kern.js';
import { stupse } from '../src/push.js';
import { plus } from '../src/tage.js';
import { neueDb, person } from './d1.mjs';

const ORT = 'https://dev.discipals.app';
async function aufbau() {
  const db = neueDb(), weg = [], env = { DB: db, FOTOS: { delete: async key => { weg.push(key); } } };
  for (const n of ['lio', 'mira', 'ben']) {
    await person(db, n);
    await db.prepare("INSERT INTO identities VALUES('email',?,?)").bind(n + '@example.com', n).run();
    await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash('s-' + n), n, Date.now() + SITZUNG_TAGE * 864e5).run();
  }
  const ruf = (wer, methode, pfad) => worker.fetch(new Request(ORT + pfad, { method: methode, headers: { origin: ORT, cookie: '__Host-s=s-' + wer } }), env);
  const zahl = (tabelle, wo = '1=1') => db.roh.prepare(`SELECT COUNT(*) AS n FROM ${tabelle} WHERE ${wo}`).get().n;
  return { db, env, ruf, weg, zahl };
}
const heute = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date());

test('Konto löschen nimmt alles von der Person mit, die Gruppe der anderen bleibt', async () => {
  const { db, ruf, weg, zahl } = await aufbau();
  // Lio gründet die Gruppe, Mira und Ben kommen dazu. Lio ist die einzige Admin.
  const g = await k.neueGruppe(db, 'lio', { name: 'Die Jungs' });
  for (const w of ['mira', 'ben']) await k.beitreten(db, w, { code: g.inviteCode });
  const c = await k.starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startAmount: 10, step: 0, startDay: heute(), days: 10 });
  await k.hakeAb(db, 'lio', c.id, { photoKey: `g/${g.id}/f/lio1` });
  await k.hakeAb(db, 'mira', c.id, { photoKey: `g/${g.id}/f/mira1` });
  await db.prepare('INSERT INTO teases VALUES(?,?,?,?)').bind(c.id, 'lio', 'ben', heute()).run();
  await db.prepare('INSERT INTO teases VALUES(?,?,?,?)').bind(c.id, 'mira', 'lio', heute()).run();
  await db.prepare('INSERT INTO teases VALUES(?,?,?,?)').bind(c.id, 'mira', 'ben', heute()).run();
  await db.prepare("INSERT INTO push_subscriptions(endpoint, user_id, created_at) VALUES('https://fcm.googleapis.com/fcm/send/lio','lio',1)").run();
  await db.prepare("INSERT INTO notifications(id, user_id, group_id, title, body, created_at) VALUES('n1','lio',?,'t','b',1)").bind(g.id).run();
  await db.prepare("INSERT INTO login_codes(id, email, code_hash, ip_hash, expires_at, created_at) VALUES('c1','lio@example.com','h','i',9e15,1)").run();
  await db.prepare("INSERT INTO login_sends VALUES('e|lio@example.com',1)").run();
  await db.prepare("INSERT INTO login_sends VALUES('e|mira@example.com',1)").run();

  const r = await ruf('lio', 'DELETE', '/api/me');
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { deleted: true });
  assert.match(r.headers.get('set-cookie'), /__Host-s=;.*Max-Age=0/);
  // Nichts trägt mehr die Person oder ihre Adresse
  for (const t of ['users', 'identities', 'sessions', 'members', 'checkins', 'push_subscriptions', 'notifications']) assert.equal(zahl(t, `${t === 'users' ? 'id' : 'user_id'}='lio'`), 0, t);
  assert.equal(zahl('teases', "from_user='lio' OR to_user='lio'"), 0);
  assert.equal(zahl('login_codes'), 0);
  assert.deepEqual(db.roh.prepare('SELECT what FROM login_sends').all().map(z => z.what), ['e|mira@example.com']);
  // Ihr Foto geht aus dem Speicher, das von Mira bleibt
  assert.deepEqual(weg, [`g/${g.id}/f/lio1`]);
  // Die Gruppe lebt weiter: Mira ist am längsten dabei und rückt als Admin und als Gründerin nach
  assert.equal(zahl('members'), 2); assert.equal(zahl('checkins'), 1); assert.equal(zahl('teases'), 1);
  assert.equal(db.roh.prepare("SELECT role FROM members WHERE user_id='mira'").get().role, 'admin');
  assert.equal(db.roh.prepare('SELECT created_by FROM groups').get().created_by, 'mira');
  // Die Sitzung gilt nicht mehr
  assert.equal((await ruf('lio', 'GET', '/api/me')).status, 401);
  assert.equal((await ruf('mira', 'GET', '/api/today')).status, 200);
});

test('wer allein in einer Gruppe ist, nimmt sie mit, samt aller Fotos', async () => {
  const { db, ruf, weg, zahl } = await aufbau();
  const g = await k.neueGruppe(db, 'lio', { name: 'Allein' });
  const c = await k.starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startAmount: 10, step: 0, startDay: heute(), days: 10 });
  await k.hakeAb(db, 'lio', c.id, { photoKey: `g/${g.id}/f/a` });
  assert.equal((await ruf('lio', 'DELETE', '/api/me')).status, 200);
  assert.deepEqual(weg, [`g/${g.id}/f/a`]);
  for (const t of ['users WHERE id=\'lio\'', 'groups', 'challenges', 'checkins', 'members']) assert.equal(db.roh.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, 0, t);
  assert.equal(zahl('users'), 2);
});

test('Einträge aus einer Gruppe, die man schon verlassen hat, gehen mit dem Konto', async () => {
  const { db, ruf, weg, zahl } = await aufbau();
  const g = await k.neueGruppe(db, 'lio', { name: 'Die Jungs' });
  await k.beitreten(db, 'mira', { code: g.inviteCode });
  const c = await k.starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startAmount: 10, step: 0, startDay: heute(), days: 10 });
  await k.hakeAb(db, 'lio', c.id, { photoKey: `g/${g.id}/f/alt` });
  await k.verlasse(db, 'lio', g.id);
  assert.equal(zahl('checkins', "user_id='lio'"), 1, 'beim Verlassen bleiben die Einträge stehen');
  assert.equal((await ruf('lio', 'DELETE', '/api/me')).status, 200);
  assert.equal(zahl('checkins'), 0);
  assert.deepEqual(weg, [`g/${g.id}/f/alt`]);
  assert.equal(db.roh.prepare('SELECT created_by FROM groups').get().created_by, 'mira');
});

test('Konto löschen geht nur kurz nach einer Anmeldung und nie ohne', async () => {
  const { db, ruf, zahl } = await aufbau();
  await db.prepare('UPDATE sessions SET expires_at=? WHERE user_id=?').bind(Date.now() + SITZUNG_TAGE * 864e5 - (FRISCH_MINUTEN + 1) * 6e4, 'lio').run();
  const r = await ruf('lio', 'DELETE', '/api/me');
  assert.equal(r.status, 403); assert.equal((await r.json()).error.code, 'login_stale');
  assert.equal(zahl('users'), 3);
  assert.equal((await ruf('niemand', 'DELETE', '/api/me')).status, 401);
});

test('Konto löschen trifft nur das Konto, das die App gezeigt hat', async () => {
  const { db, zahl } = await aufbau();
  const loesche = id => worker.fetch(new Request('https://discipals.app/api/me', { method: 'DELETE', headers: { origin: 'https://discipals.app', cookie: '__Host-s=s-lio', 'content-type': 'application/json' }, body: JSON.stringify({ id }) }), { DB: db });
  // In einem anderen Tab hat sich inzwischen lio angemeldet, der Dialog stammt noch von mira
  const r = await loesche('mira');
  assert.equal(r.status, 409); assert.equal((await r.json()).error.code, 'account_changed');
  assert.equal(zahl('users'), 3);
  assert.equal((await loesche('lio')).status, 200);
  assert.equal(zahl('users'), 2);
});

test('ein selbst geschriebener Stups geht mit dem Konto, auch wenn er noch bei jemand anderem liegt', async () => {
  const { db, ruf } = await aufbau();
  const g = await k.neueGruppe(db, 'lio', { name: 'Die Jungs' });
  for (const w of ['mira', 'ben']) await k.beitreten(db, w, { code: g.inviteCode });
  const c = await k.starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startAmount: 10, step: 0, startDay: plus(heute(), -1), days: 10 });
  const am = stunde => Date.parse(`${heute()}T${stunde}:00:00Z`), opt = { hole: async () => new Response(null, { status: 201 }), absender: ORT };
  // Einer liegt schon bereit (mittags), einer wartet wegen der Nachtruhe
  await stupse(db, 'lio', c.id, { userId: 'ben', text: 'Von Lio' }, { ...opt, jetzt: am('12') });
  await stupse(db, 'mira', c.id, { userId: 'ben', text: 'Von Mira' }, { ...opt, jetzt: am('12') });
  await stupse(db, 'lio', c.id, { userId: 'mira', text: 'Nachts von Lio' }, { ...opt, jetzt: am('02') });
  const alle = () => ['notifications', 'held_notifications'].flatMap(t => db.roh.prepare(`SELECT body FROM ${t}`).all().map(z => z.body.match(/: (.*) \(/)[1])).sort();
  assert.deepEqual(alle(), ['Nachts von Lio', 'Von Lio', 'Von Mira']);
  assert.equal((await ruf('lio', 'DELETE', '/api/me')).status, 200);
  assert.deepEqual(alle(), ['Von Mira']);
});
