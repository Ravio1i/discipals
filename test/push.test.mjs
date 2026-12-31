import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/worker.js';
import { hash } from '../src/anmeldung.js';
import { SPRUECHE, STUPSER, FERTIG, TAGSUEBER } from '../src/push.js';
import { neueDb, person } from './d1.mjs';

const ORT = 'https://dev.discipals.app', GERAET = n => `https://fcm.googleapis.com/fcm/send/${n}`;
async function aufbau() {
  const db = neueDb(), gesendet = [], antwort = { status: 201 };
  // Mittag am heutigen Berliner Tag: die Nachtruhe (22 bis 7 Uhr) hat eigene Tests in ruhe.test.mjs
  const mittag = () => { const b = t => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t)); let t = Date.now(); while (b(t) !== '12') t += (+b(t) < 12 ? 1 : -1) * 36e5; return t; };
  const env = { DB: db, UHR: mittag, HOLE: async (adresse, opt) => { gesendet.push({ adresse, opt }); return new Response(null, { status: antwort.status }); } };
  for (const [id, name] of [['lio', 'Lio'], ['mira', 'Mira'], ['ben', 'Ben'], ['fremd', 'Fremd']]) {
    await person(db, id, name);
    await db.prepare('INSERT INTO sessions VALUES(?,?,?)').bind(await hash(id), id, Date.now() + 6e4).run();
  }
  const ruf = (wer, methode, pfad, body) => worker.fetch(new Request(ORT + pfad, { method: methode, body: body && JSON.stringify(body), headers: { origin: ORT, cookie: '__Host-s=' + wer, ...(body ? { 'content-type': 'application/json' } : {}) } }), env);
  const g = await (await ruf('lio', 'POST', '/api/groups', { name: 'Die Jungs' })).json();
  for (const w of ['mira', 'ben']) await ruf(w, 'POST', '/api/join', { code: g.inviteCode });
  const c = await (await ruf('lio', 'POST', `/api/groups/${g.id}/challenges`, { template: 'liegestuetze', startAmount: 24, step: 0 })).json();
  for (const w of ['lio', 'mira', 'ben']) await ruf(w, 'POST', '/api/push/subscribe', { endpoint: GERAET(w) });
  return { db, env, ruf, g, c, gesendet, antwort };
}
const code = async r => [r.status, (await r.json()).error?.code];
const texte = async (ruf, wer) => (await (await ruf(wer, 'GET', '/api/push/next')).json()).all.map(m => [m.title, m.body]);
const passt = (liste, text, wer) => liste.some(s => s.replace('{wer}', wer).replace('{was}', '24 Liegestütze') === text);

test('abhaken weckt alle anderen: wer noch fehlt mit einem Spruch, wer schon fertig ist mit einem eigenen Text', async () => {
  const { db, ruf, c, gesendet } = await aufbau();
  await ruf('mira', 'PUT', `/api/challenges/${c.id}/checkin`, {});
  assert.deepEqual(gesendet.map(s => s.adresse).sort(), [GERAET('ben'), GERAET('lio')]);
  assert.deepEqual(await texte(ruf, 'mira'), []);
  const [[titel, text]] = await texte(ruf, 'lio');
  assert.equal(titel, 'Die Jungs');
  assert.ok(passt(SPRUECHE, text, 'Mira'), text);
  // Ben hakt ab: Mira ist schon fertig und erfährt es trotzdem, ohne „Wo bist du?“. Den Kommentar zu ändern weckt niemanden.
  gesendet.length = 0; db.roh.prepare('DELETE FROM notifications').run();
  await ruf('ben', 'PUT', `/api/challenges/${c.id}/checkin`, {});
  await ruf('ben', 'PUT', `/api/challenges/${c.id}/checkin`, { note: 'geschafft' });
  assert.deepEqual(gesendet.map(s => s.adresse).sort(), [GERAET('lio'), GERAET('mira')]);
  const [[, fertig]] = await texte(ruf, 'mira'), [[, fehlt]] = await texte(ruf, 'lio');
  assert.ok(passt(FERTIG, fertig, 'Ben'), fertig);
  assert.ok(passt(SPRUECHE, fehlt, 'Ben'), fehlt);
});

test('der Push hat keinen Inhalt und ist für den Push-Dienst signiert', async () => {
  const { ruf, c, gesendet } = await aufbau();
  await ruf('mira', 'PUT', `/api/challenges/${c.id}/checkin`, { note: 'geheim' });
  const { opt } = gesendet[0], { key } = await (await ruf('lio', 'GET', '/api/push/key')).json();
  assert.equal(opt.body, undefined);
  assert.equal(opt.headers['Content-Length'], '0');
  const [, t, k] = opt.headers.Authorization.match(/^vapid t=([\w.-]+), k=([\w-]+)$/);
  assert.equal(k, key);
  const [kopf, inhalt, sig] = t.split('.'), claims = JSON.parse(Buffer.from(inhalt, 'base64url'));
  assert.deepEqual([claims.aud, claims.sub], ['https://fcm.googleapis.com', ORT]);
  const pub = await crypto.subtle.importKey('raw', Buffer.from(key, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.equal(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, Buffer.from(sig, 'base64url'), new TextEncoder().encode(`${kopf}.${inhalt}`)), true);
  assert.equal(JSON.stringify(gesendet).includes('geheim'), false);
});

test('ohne Necken in der Challenge bleibt es still', async () => {
  const { ruf, g, gesendet } = await aufbau();
  const leise = await (await ruf('lio', 'POST', `/api/groups/${g.id}/challenges`, { template: 'kalt-duschen', teasing: false })).json();
  await ruf('mira', 'PUT', `/api/challenges/${leise.id}/checkin`, {});
  assert.equal(gesendet.length, 0);
  assert.deepEqual(await code(await ruf('mira', 'POST', `/api/challenges/${leise.id}/tease`, { userId: 'ben' })), [409, 'teasing_off']);
});

test('anstupsen geht einmal am Tag und nur bei Leuten der Gruppe, die noch fehlen', async () => {
  const { ruf, c, gesendet } = await aufbau();
  await ruf('mira', 'PUT', `/api/challenges/${c.id}/checkin`, {});
  gesendet.length = 0;
  const r = await (await ruf('mira', 'POST', `/api/challenges/${c.id}/tease`, { userId: 'ben' })).json();
  assert.deepEqual([r.teased, r.devices], [true, 1]);
  assert.ok(passt(STUPSER, r.text, 'Mira'), r.text);
  assert.deepEqual(gesendet.map(s => s.adresse), [GERAET('ben')]);
  assert.equal((await texte(ruf, 'ben'))[0][1], r.text);
  assert.deepEqual(await code(await ruf('mira', 'POST', `/api/challenges/${c.id}/tease`, { userId: 'ben' })), [429, 'already_teased']);
  assert.deepEqual(await code(await ruf('lio', 'POST', `/api/challenges/${c.id}/tease`, { userId: 'mira' })), [409, 'already_done']);
  assert.deepEqual(await code(await ruf('lio', 'POST', `/api/challenges/${c.id}/tease`, { userId: 'lio' })), [404, 'member_not_found']);
  assert.deepEqual(await code(await ruf('lio', 'POST', `/api/challenges/${c.id}/tease`, { userId: 'fremd' })), [404, 'member_not_found']);
  assert.deepEqual(await code(await ruf('fremd', 'POST', `/api/challenges/${c.id}/tease`, { userId: 'ben' })), [404, 'challenge_not_found']);
});

test('ein Gerät, das es nicht mehr gibt, wird vergessen; ein Fehler beim Push stört das Abhaken nicht', async () => {
  const { db, env, ruf, c, antwort } = await aufbau();
  antwort.status = 410;
  assert.equal((await ruf('mira', 'PUT', `/api/challenges/${c.id}/checkin`, {})).status, 200);
  assert.deepEqual(db.roh.prepare('SELECT user_id FROM push_subscriptions').all().map(z => z.user_id), ['mira']);
  env.HOLE = async () => { throw new Error('Netz weg'); };
  await ruf('lio', 'POST', '/api/push/subscribe', { endpoint: GERAET('lio') });
  assert.equal((await ruf('ben', 'PUT', `/api/challenges/${c.id}/checkin`, {})).status, 200);
});

test('nur echte Push-Dienste werden als Ziel angenommen, kündigen entfernt das Gerät', async () => {
  const { db, ruf } = await aufbau();
  for (const endpoint of ['https://boese.test/x', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.boese.test/x', 'kein-link', undefined])
    assert.deepEqual(await code(await ruf('lio', 'POST', '/api/push/subscribe', { endpoint })), [422, 'push_endpoint_invalid']);
  assert.equal((await ruf('lio', 'POST', '/api/push/subscribe', { endpoint: 'https://web.push.apple.com/abc' })).status, 200);
  await ruf('mira', 'DELETE', '/api/push/subscribe', { endpoint: GERAET('lio') });
  assert.equal(db.roh.prepare("SELECT COUNT(*) n FROM push_subscriptions WHERE user_id='lio'").get().n, 2);
  await ruf('lio', 'DELETE', '/api/push/subscribe', { endpoint: GERAET('lio') });
  assert.equal(db.roh.prepare("SELECT COUNT(*) n FROM push_subscriptions WHERE user_id='lio'").get().n, 1);
});

test('kein Spruch enthält einen Gedankenstrich', () => {
  for (const s of [...SPRUECHE, ...STUPSER, ...FERTIG, ...TAGSUEBER]) assert.equal(/[—–]/.test(s), false, s);
});

test('am Abend um acht bekommt jede Person, der noch etwas fehlt, genau eine Erinnerung', async () => {
  const { ABEND } = await import('../src/push.js');
  const { db, env, ruf, g, c, gesendet } = await aufbau();
  await ruf('lio', 'POST', `/api/groups/${g.id}/challenges`, { title: 'Kalt duschen' });
  await ruf('lio', 'POST', `/api/groups/${g.id}/challenges`, { title: 'Leise', teasing: false });
  const leise = db.roh.prepare("SELECT id FROM challenges WHERE title='Kalt duschen'").get().id;
  await ruf('mira', 'PUT', `/api/challenges/${c.id}/checkin`, {});
  await ruf('mira', 'PUT', `/api/challenges/${leise}/checkin`, {});
  await ruf('ben', 'PUT', `/api/challenges/${c.id}/checkin`, {});
  db.roh.prepare('DELETE FROM notifications').run(); gesendet.length = 0;
  const { erinnere } = await import('../src/push.js');
  // Ein Zeitpunkt am heutigen Berliner Tag zur gewünschten Berliner Stunde, egal ob Sommer- oder Winterzeit
  const berlin = t => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).format(new Date(t));
  const tagJetzt = berlin(Date.now()).slice(0, 10);
  const um = stunde => { for (let t = Date.now() - 864e5; ; t += 3e5) if (berlin(t) === `${tagJetzt}, ${String(stunde).padStart(2, '0')}`) return t; };
  const opt = { hole: env.HOLE, absender: ORT };
  assert.equal((await erinnere(db, { ...opt, jetzt: um(19) })).reminded, 0);
  assert.equal((await erinnere(db, { ...opt, jetzt: um(20) })).reminded, 2);
  assert.deepEqual(gesendet.map(s => s.adresse).sort(), [GERAET('ben'), GERAET('lio')]);
  const zeilen = db.roh.prepare('SELECT user_id, title, body FROM notifications ORDER BY user_id').all();
  assert.deepEqual(zeilen.map(z => [z.user_id, z.title]), [['ben', 'Die Jungs'], ['lio', 'Die Jungs']]);
  assert.ok(ABEND.some(s => s.replace('{was}', 'Kalt duschen') === zeilen[0].body), zeilen[0].body);
  assert.ok(ABEND.some(s => s.replace('{was}', '24 Liegestütze und Kalt duschen') === zeilen[1].body), zeilen[1].body);
  assert.equal(zeilen.some(z => z.body.includes('Leise')), false);
  // Ein zweiter Lauf in derselben Stunde erinnert nicht noch einmal
  assert.equal((await erinnere(db, { ...opt, jetzt: um(20) + 6e5 })).reminded, 0);
  for (const s of ABEND) assert.equal(/[—–]/.test(s), false);
  // Der Cron-Einstieg läuft durch, ohne zu werfen
  const warten = [];
  await worker.scheduled({}, env, { waitUntil: p => warten.push(p) });
  await Promise.all(warten);
});

test('Anti-Challenge: die Erinnerung am Abend fragt nach gestern und lässt in Ruhe, wer schon geantwortet hat', async () => {
  const k = await import('../src/kern.js'), { erinnere } = await import('../src/push.js'), { neueDb, person } = await import('./d1.mjs');
  const db = neueDb(), am = (tag, uhr) => Date.parse(`${tag}T${uhr}:00+01:00`);
  await person(db, 'lio', 'Lio'); await person(db, 'mira', 'Mira'); await person(db, 'ben', 'Ben');
  const g = await k.neueGruppe(db, 'lio', { name: 'Die Jungs' }, am('2026-12-01', '09:00'));
  await k.beitreten(db, 'mira', { code: g.inviteCode }, am('2026-12-01', '09:00')); await k.beitreten(db, 'ben', { code: g.inviteCode }, am('2026-12-01', '09:00'));
  const c = await k.starteChallenge(db, 'lio', g.id, { template: 'kein-fleisch', startDay: '2026-12-01', days: 5 }, am('2026-12-01', '09:00'));
  // Am ersten Abend gibt es noch nichts zu bestätigen
  assert.equal((await erinnere(db, { jetzt: am('2026-12-01', '20:10') })).reminded, 0);
  await k.hakeAb(db, 'lio', c.id, {}, am('2026-12-02', '08:00'));
  await k.hakeAb(db, 'mira', c.id, { slip: true, note: 'Grillabend' }, am('2026-12-02', '08:00'));
  assert.equal((await erinnere(db, { jetzt: am('2026-12-02', '20:10') })).reminded, 1);
  const z = db.roh.prepare('SELECT user_id, body FROM notifications').all();
  assert.deepEqual(z.map(x => x.user_id), ['ben']);
  assert.ok(z[0].body.includes('„Kein Fleisch“ für gestern'), z[0].body);
});

test('anstupsen mit eigenem Text: er steht in der Meldung, nie im Push, und nur bei der angestupsten Person', async () => {
  const { db, ruf, c, gesendet } = await aufbau();
  await ruf('mira', 'PUT', `/api/challenges/${c.id}/checkin`, {});
  gesendet.length = 0; db.roh.prepare('DELETE FROM notifications').run();
  const stups = (wer, text) => ruf('mira', 'POST', `/api/challenges/${c.id}/tease`, { userId: wer, text });
  // Zu lang: nichts geht raus, und der eine Stups des Tages ist noch da
  assert.deepEqual(await code(await stups('ben', 'x'.repeat(121))), [422, 'field_too_long']);
  assert.equal(gesendet.length, 0);
  const r = await (await stups('ben', '  Wo bleibst\n du? 💪👀 ')).json();
  assert.equal(r.text, 'Mira: Wo bleibst du? 💪👀 (24 Liegestütze)');
  assert.deepEqual(await texte(ruf, 'ben'), [['Die Jungs', r.text]]);
  assert.deepEqual(await texte(ruf, 'lio'), []);
  assert.equal(gesendet.length, 1); assert.equal(gesendet[0].opt.body, undefined);
  assert.equal(JSON.stringify(gesendet).includes('bleibst'), false);
  assert.deepEqual(await code(await stups('ben', 'Nochmal')), [429, 'already_teased']);
  // Nur Leerzeichen zählt wie leer: Es kommt ein Spruch
  assert.ok(passt(STUPSER, (await (await stups('lio', '   ')).json()).text, 'Mira'));
});

test('wen ich heute angestupst habe, sagt Heute nur mir', async () => {
  const { ruf, c } = await aufbau();
  await ruf('mira', 'PUT', `/api/challenges/${c.id}/checkin`, {});
  await ruf('mira', 'POST', `/api/challenges/${c.id}/tease`, { userId: 'ben' });
  const gestupst = async wer => (await (await ruf(wer, 'GET', '/api/today')).json()).challenges[0].members.filter(p => p.teased).map(p => p.id);
  assert.deepEqual(await gestupst('mira'), ['ben']);
  assert.deepEqual(await gestupst('ben'), []); assert.deepEqual(await gestupst('lio'), []);
});
