import test from 'node:test';
import assert from 'node:assert/strict';
import { neueDb, person } from './d1.mjs';
import { neueGruppe, beitreten, starteChallenge, hakeAb, nimmZurueck, heuteFuer, kalender, zeitraumDer, schlageVor, nimmAn } from '../src/kern.js';

const am = (tag, uhr = '10:00') => Date.parse(`${tag}T${uhr}:00+01:00`);
const code = c => ({ status: c.status, code: c.code });
async function gruppe(jetzt) {
  const db = neueDb();
  await person(db, 'lio', 'Lio'); await person(db, 'mira', 'Mira'); await person(db, 'fremd', 'Fremd');
  const g = await neueGruppe(db, 'lio', { name: '  Die   Jungs ' }, jetzt);
  await beitreten(db, 'mira', { code: g.inviteCode.toUpperCase() }, jetzt);
  return { db, g };
}
const dez = { template: 'liegestuetze', title: 'Liegestütz-Dezember', startDay: '2026-12-01' };

test('eine Gruppe bekommt einen Einladungscode und ihren Gründer als Mitglied', async () => {
  const { db, g } = await gruppe();
  assert.equal(g.name, 'Die Jungs');
  assert.match(g.inviteCode, /^[a-km-np-z2-9]{10}$/);
  const h = await heuteFuer(db, 'mira', am('2026-12-24'));
  assert.deepEqual(h.groups.map(x => x.name), ['Die Jungs']);
});

test('zweimal beitreten macht kein zweites Mitglied, ein falscher Code gilt nicht', async () => {
  const { db, g } = await gruppe();
  await beitreten(db, 'mira', { code: g.inviteCode });
  assert.equal(db.roh.prepare('SELECT COUNT(*) n FROM members').get().n, 2);
  await assert.rejects(beitreten(db, 'fremd', { code: 'gibtsnicht' }), e => e.code === 'invite_not_found');
});

test('Namen werden geprüft', async () => {
  const { db } = await gruppe();
  await assert.rejects(neueGruppe(db, 'lio', { name: '   ' }), e => e.code === 'field_required');
  await assert.rejects(neueGruppe(db, 'lio', { name: 'x'.repeat(41) }), e => e.code === 'field_too_long');
});

test('eine Challenge aus dem Pool übernimmt die Vorgaben, eigene Angaben gehen vor', async () => {
  const { db, g } = await gruppe();
  const c = await starteChallenge(db, 'lio', g.id, { ...dez, needsPhoto: true }, am('2026-12-24'));
  assert.deepEqual([c.unit, c.days, c.startAmount, c.step, c.needsPhoto], ['Liegestütze', 31, 1, 1, true]);
  await assert.rejects(starteChallenge(db, 'lio', g.id, { template: 'unsinn' }), e => e.code === 'template_unknown');
  await assert.rejects(starteChallenge(db, 'lio', g.id, { ...dez, days: 0 }, am('2026-12-24')), e => e.code === 'field_invalid');
  await assert.rejects(starteChallenge(db, 'lio', g.id, { ...dez, startDay: '24.12.2026' }, am('2026-12-24')), e => e.code === 'field_invalid');
});

test('wer nicht in der Gruppe ist, sieht und ändert nichts', async () => {
  const { db, g } = await gruppe();
  const c = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-24'));
  await assert.rejects(starteChallenge(db, 'fremd', g.id, dez, am('2026-12-24')), e => code(e).status === 404 && e.code === 'group_not_found');
  await assert.rejects(hakeAb(db, 'fremd', c.id, {}, am('2026-12-24')), e => e.code === 'challenge_not_found');
  await assert.rejects(nimmZurueck(db, 'fremd', c.id, am('2026-12-24')), e => e.code === 'challenge_not_found');
  assert.deepEqual((await heuteFuer(db, 'fremd', am('2026-12-24'))).challenges, []);
});

test('abhaken zählt für heute, zeigt das Ziel des Tages und wer fehlt', async () => {
  const { db, g } = await gruppe();
  const c = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-24'));
  for (const tag of ['2026-12-21', '2026-12-22', '2026-12-23']) await hakeAb(db, 'lio', c.id, {}, am(tag));
  let h = (await heuteFuer(db, 'lio', am('2026-12-24'))).challenges[0];
  assert.deepEqual([h.day, h.days, h.target, h.done, h.streak], [24, 31, 24, false, 3]);
  const r = await hakeAb(db, 'lio', c.id, { note: ' Vor dem   Kaffee. ' }, am('2026-12-24'));
  assert.deepEqual(r, { day: '2026-12-24', note: 'Vor dem Kaffee.', first: true, replaced: null });
  const alles = await heuteFuer(db, 'lio', am('2026-12-24'));
  h = alles.challenges[0];
  assert.deepEqual([h.done, h.streak, alles.open], [true, 4, 0]);
  assert.deepEqual(h.members.map(p => [p.name, p.me, p.done]), [['Lio', true, true], ['Mira', false, false]]);
  assert.equal((await heuteFuer(db, 'mira', am('2026-12-24'))).open, 1);
});

test('nochmal abhaken ändert nur den Kommentar, zurücknehmen löscht den Tag', async () => {
  const { db, g } = await gruppe();
  const c = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-24'));
  await hakeAb(db, 'lio', c.id, { note: 'eins' }, am('2026-12-24'));
  assert.equal((await hakeAb(db, 'lio', c.id, { note: 'zwei' }, am('2026-12-24', '11:00'))).first, false);
  assert.equal(db.roh.prepare('SELECT note FROM checkins').get().note, 'zwei');
  assert.equal((await nimmZurueck(db, 'lio', c.id, am('2026-12-24'))).removed, true);
  assert.equal((await nimmZurueck(db, 'lio', c.id, am('2026-12-24'))).removed, false);
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-24'))).challenges[0].done, false);
});

test('der Tag wechselt um Mitternacht in der Zeitzone der Gruppe', async () => {
  const { db, g } = await gruppe();
  const c = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-24'));
  // 23:30 UTC am 24. ist in Berlin schon der 25.
  assert.equal((await hakeAb(db, 'lio', c.id, {}, Date.parse('2026-12-24T23:30:00Z'))).day, '2026-12-25');
});

test('vor dem Start und nach dem Ende lässt sich nichts abhaken', async () => {
  const { db, g } = await gruppe();
  const c = await starteChallenge(db, 'lio', g.id, { ...dez, startDay: '2027-01-01' }, am('2026-12-24'));
  await assert.rejects(hakeAb(db, 'lio', c.id, {}, am('2026-12-24')), e => e.status === 409 && e.code === 'challenge_not_running');
  await assert.rejects(hakeAb(db, 'lio', c.id, {}, am('2027-02-01')), e => e.code === 'challenge_not_running');
  assert.deepEqual((await heuteFuer(db, 'lio', am('2026-12-24'))).challenges, []);
});

test('eine Challenge mit Foto-Pflicht lässt sich nur mit Foto abhaken', async () => {
  const { db, g } = await gruppe();
  const c = await starteChallenge(db, 'lio', g.id, { template: 'lesen', startDay: '2026-12-01' }, am('2026-12-24'));
  await assert.rejects(hakeAb(db, 'lio', c.id, { note: 'ohne' }, am('2026-12-24')), e => e.status === 422 && e.code === 'photo_required');
  await hakeAb(db, 'lio', c.id, { photoKey: 'g/abc/1' }, am('2026-12-24'));
  // Der Kommentar lässt sich danach ändern, das Foto bleibt
  await hakeAb(db, 'lio', c.id, { note: 'Kapitel 9' }, am('2026-12-24', '12:00'));
  assert.deepEqual({ ...db.roh.prepare('SELECT note, photo_key FROM checkins').get() }, { note: 'Kapitel 9', photo_key: 'g/abc/1' });
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-24'))).challenges[0].members[0].photo, 'g/abc/1');
});

test('mehrere Gruppen: offene Challenges stehen vor erledigten', async () => {
  const { db, g } = await gruppe();
  const a = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-24'));
  const g2 = await neueGruppe(db, 'lio', { name: 'Familie' });
  await starteChallenge(db, 'lio', g2.id, { template: 'kalt-duschen', startDay: '2026-12-01' }, am('2026-12-24'));
  await hakeAb(db, 'lio', a.id, {}, am('2026-12-24'));
  const h = await heuteFuer(db, 'lio', am('2026-12-24'));
  assert.deepEqual(h.challenges.map(c => [c.group.name, c.done, c.target]), [['Familie', false, 0], ['Die Jungs', true, 24]]);
  assert.equal(h.open, 1);
});

test('der Streak-Kalender beginnt an einem Montag und zählt über alle Challenges', async () => {
  const { db, g } = await gruppe();
  const a = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-24'));
  const b = await starteChallenge(db, 'lio', g.id, { template: 'kalt-duschen', startDay: '2026-12-01' }, am('2026-12-24'));
  for (const tag of ['2026-12-10', '2026-12-22', '2026-12-23']) await hakeAb(db, 'lio', a.id, {}, am(tag));
  await hakeAb(db, 'lio', b.id, {}, am('2026-12-23'));
  await hakeAb(db, 'mira', a.id, {}, am('2026-12-24'));
  const k = await kalender(db, 'lio', am('2026-12-24'), 2);
  // Der 24.12.2026 ist ein Donnerstag, zwei Wochen beginnen also am Montag, 14.12.
  assert.deepEqual([k.from, k.today, k.days.length], ['2026-12-14', '2026-12-24', 11]);
  assert.deepEqual(k.days.slice(-3).map(t => t.level), [1, 2, 0]);
  assert.deepEqual([k.streak, k.record, k.total], [2, 2, 4]);
});

// „Heute“ zeigte die längste Serie einer einzelnen Challenge, das Profil die Tage mit mindestens einem Haken: zwei Zahlen für dasselbe Wort.
test('eine Serienzahl: Heute und Profil zählen Tage mit mindestens einem Haken, gleich in welcher Challenge', async () => {
  const { db, g } = await gruppe();
  const a = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-24'));
  const b = await starteChallenge(db, 'lio', g.id, { template: 'kalt-duschen', startDay: '2026-12-01' }, am('2026-12-24'));
  // Abwechselnd: Keine Challenge hat mehr als einen Tag in Folge, zusammen sind es drei
  await hakeAb(db, 'lio', a.id, {}, am('2026-12-21'));
  await hakeAb(db, 'lio', b.id, {}, am('2026-12-22'));
  await hakeAb(db, 'lio', a.id, {}, am('2026-12-23'));
  const h = await heuteFuer(db, 'lio', am('2026-12-23')), k = await kalender(db, 'lio', am('2026-12-23'), 2);
  assert.deepEqual(h.challenges.map(c => c.streak).sort(), [1, 1]);
  assert.equal(h.streak, 3);
  assert.equal(k.streak, h.streak);
  // Am nächsten Morgen ist heute noch offen, die Serie steht weiter. Einen Tag später ist sie gerissen
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-24'))).streak, 3);
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-25'))).streak, 0);
  // Wer nichts abgehakt hat, hat keine Serie, auch wenn andere in der Gruppe eine haben
  assert.equal((await heuteFuer(db, 'mira', am('2026-12-23'))).streak, 0);
});

test('der Gruppenkalender zeigt pro Tag, wie viel ich und wie viel alle geschafft haben', async () => {
  const { gruppenKalender } = await import('../src/kern.js');
  const { db, g } = await gruppe(am('2026-12-01'));
  const a = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-01'));
  const b = await starteChallenge(db, 'lio', g.id, { title: 'Kalt duschen', startDay: '2026-12-10', days: 5 }, am('2026-12-01'));
  await hakeAb(db, 'lio', a.id, { note: 'früh' }, am('2026-12-09'));
  await hakeAb(db, 'lio', a.id, {}, am('2026-12-10'));
  await hakeAb(db, 'mira', a.id, {}, am('2026-12-10'));
  await hakeAb(db, 'mira', b.id, {}, am('2026-12-10'));
  await hakeAb(db, 'lio', b.id, {}, am('2026-12-11'));
  await hakeAb(db, 'lio', a.id, {}, am('2026-12-11'));
  const k = await gruppenKalender(db, 'lio', g.id, '2026-12', am('2026-12-24'));
  assert.deepEqual([k.month, k.days.length, k.offset, k.members], ['2026-12', 31, 1, 2]);
  const tag = n => k.days[n - 1], kurz = t => [t.open, t.mine, t.mineLevel, t.done, t.possible, t.groupLevel];
  assert.deepEqual(kurz(tag(8)), [1, 0, 0, 0, 2, 0]);
  assert.deepEqual(kurz(tag(9)), [1, 1, 3, 1, 2, 2]);
  assert.deepEqual(kurz(tag(10)), [2, 1, 2, 3, 4, 2]);
  assert.deepEqual(kurz(tag(11)), [2, 2, 3, 2, 4, 2]);
  assert.deepEqual(kurz(tag(15)), [1, 0, 0, 0, 2, 0]);
  assert.deepEqual(tag(9).entries.map(e => [e.name, e.me, e.challenge, e.note]), [['Lio', true, 'Liegestütz-Dezember', 'früh']]);
  // Ohne Monat gilt der laufende; ein Monat ohne Challenge ist leer; Fremde sehen nichts
  assert.equal((await gruppenKalender(db, 'mira', g.id, null, am('2026-12-24'))).month, '2026-12');
  const feb = await gruppenKalender(db, 'lio', g.id, '2027-02', am('2026-12-24'));
  assert.deepEqual([feb.days.length, feb.days.every(t => t.open === 0)], [28, true]);
  await assert.rejects(gruppenKalender(db, 'fremd', g.id, '2026-12', am('2026-12-24')), e => e.code === 'group_not_found');
  for (const m of ['2026-13', 'x', '1999-01', '2030-01']) await assert.rejects(gruppenKalender(db, 'lio', g.id, m, am('2026-12-24')), e => e.code === 'field_invalid');
});

test('wer später dazukommt, zählt erst ab dann, und wer geht, bleibt im Kalender stehen', async () => {
  const { gruppenKalender, gruppe: lies, verlasse } = await import('../src/kern.js');
  const db = neueDb();
  await person(db, 'lio', 'Lio'); await person(db, 'mira', 'Mira'); await person(db, 'ben', 'Ben');
  const g = await neueGruppe(db, 'lio', { name: 'Die Jungs' }, am('2026-12-01'));
  await beitreten(db, 'mira', { code: g.inviteCode }, am('2026-12-01'));
  const c = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-01'));
  await hakeAb(db, 'lio', c.id, {}, am('2026-12-05'));
  await hakeAb(db, 'mira', c.id, { note: 'noch da' }, am('2026-12-05'));
  await beitreten(db, 'ben', { code: g.inviteCode }, am('2026-12-12'));
  await hakeAb(db, 'ben', c.id, {}, am('2026-12-12'));
  await verlasse(db, 'mira', g.id, am('2026-12-13'));
  const k = await gruppenKalender(db, 'lio', g.id, '2026-12', am('2026-12-24'));
  const kurz = n => [k.days[n - 1].done, k.days[n - 1].possible];
  assert.deepEqual(kurz(5), [2, 2]);   // Lio und Mira, Ben war noch nicht da
  assert.deepEqual(kurz(6), [0, 1]);   // nur Lio zählt: Ben noch nicht, Mira ohne Eintrag
  assert.deepEqual(kurz(12), [1, 2]);  // ab hier zählt Ben
  assert.deepEqual(k.days[4].entries.map(e => [e.name, e.note]), [['Lio', ''], ['Mira', 'noch da']]);
  const leute = (await lies(db, 'lio', g.id, am('2026-12-24'))).members;
  assert.deepEqual(leute.map(p => [p.name, p.since]), [['Lio', null], ['Ben', { day: 12, title: 'Liegestütz-Dezember' }]]);
});

test('eine Challenge mit Text-Pflicht lässt sich nur mit Text abhaken', async () => {
  const { db, g } = await gruppe(), tag = am('2026-12-24');
  const c = await starteChallenge(db, 'lio', g.id, { title: 'Etwas lernen', startDay: '2026-12-01', needsText: true }, am('2026-12-24'));
  const ohneText = e => e.status === 422 && e.code === 'text_required';
  for (const e of [{}, { note: '' }, { note: '  ' }]) await assert.rejects(hakeAb(db, 'lio', c.id, e, tag), ohneText);
  assert.equal(db.roh.prepare('SELECT COUNT(*) AS n FROM checkins').get().n, 0);
  await hakeAb(db, 'lio', c.id, { note: ' Knoten ' }, tag);
  // Ändern geht, leeren nicht, und ein Foto dazu lässt den Text stehen
  await hakeAb(db, 'lio', c.id, { note: 'Palstek' }, tag);
  await assert.rejects(hakeAb(db, 'lio', c.id, { note: '' }, tag), ohneText);
  await hakeAb(db, 'lio', c.id, { photoKey: 'g/abc/1' }, tag);
  const h = (await heuteFuer(db, 'lio', tag)).challenges[0];
  assert.deepEqual([h.needsText, h.members[0].note, h.members[0].photo], [true, 'Palstek', 'g/abc/1']);
  assert.equal((await zeitraumDer(db, 'lio', g.id, 0, tag)).challenges[0].needsText, true);
});

test('Text-Pflicht: gilt auch aus einem Vorschlag, nicht beim Lassen, und ohne Angabe ist sie aus', async () => {
  const { db, g } = await gruppe(), tag = am('2026-12-24');
  const v = await schlageVor(db, 'mira', g.id, { title: 'Komplimente', period: 0, needsText: true }, tag);
  assert.equal((await nimmAn(db, 'lio', v.id, tag)).needsText, true);
  assert.equal((await starteChallenge(db, 'lio', g.id, { title: 'Kein Fleisch', kind: 'anti', needsText: true }, tag)).needsText, false);
  assert.equal((await starteChallenge(db, 'lio', g.id, { title: 'Plank' }, tag)).needsText, false);
});

test('wird der Eintrag mit Text gleichzeitig zurückgenommen, entsteht keiner ohne Text', async () => {
  const { db, g } = await gruppe(), tag = am('2026-12-24');
  const c = await starteChallenge(db, 'lio', g.id, { title: 'Etwas lernen', needsText: true }, tag);
  await hakeAb(db, 'lio', c.id, { note: 'Knoten' }, tag);
  // Zwischen Prüfen und Schreiben nimmt ein anderer Tab den Eintrag zurück
  const dazwischen = { ...db, batch: async l => { db.roh.exec('DELETE FROM checkins'); return db.batch(l); } };
  await assert.rejects(hakeAb(dazwischen, 'lio', c.id, { photoKey: 'g/abc/1' }, tag), e => e.code === 'text_required');
  assert.equal(db.roh.prepare('SELECT COUNT(*) AS n FROM checkins').get().n, 0);
});

test('ändert sich die Pflicht oder der Eintrag, während das Abhaken läuft, zählt der Stand beim Eintragen', async () => {
  const { db, g } = await gruppe(), tag = am('2026-12-24'), eintrag = () => db.roh.prepare('SELECT note, photo_key FROM checkins').all().map(z => ({ ...z }));
  const c = await starteChallenge(db, 'lio', g.id, { title: 'Lesen' }, tag);
  const mit = sql => ({ ...db, batch: async l => { db.roh.exec(sql); return db.batch(l); } }), an = "UPDATE challenges SET needs_text=1";
  await assert.rejects(hakeAb(mit(an), 'lio', c.id, {}, tag), e => e.code === 'text_required');
  db.roh.exec('UPDATE challenges SET needs_text=0'); await hakeAb(db, 'lio', c.id, { note: 'Kapitel 1' }, tag);
  await assert.rejects(hakeAb(mit(an), 'lio', c.id, { note: '' }, tag), e => e.code === 'text_required');
  assert.deepEqual(eintrag(), [{ note: 'Kapitel 1', photo_key: null }]);
  // Dasselbe beim Foto: Der Eintrag mit Foto verschwindet, übrig bleibt keiner ohne
  db.roh.exec("UPDATE challenges SET needs_photo=1; UPDATE checkins SET photo_key='g/abc/1'");
  await assert.rejects(hakeAb(mit('DELETE FROM checkins'), 'lio', c.id, { note: 'neu' }, tag), e => e.code === 'photo_required');
  assert.deepEqual(eintrag(), []);
  await assert.rejects(hakeAb(mit('DELETE FROM challenges'), 'lio', c.id, { photoKey: 'x', note: 'neu' }, tag), e => e.code === 'challenge_not_found');
});

test('eine eigene Challenge nimmt Titel, Dauer, Zahl, Foto und Necken an und prüft die Angaben', async () => {
  const { db, g } = await gruppe();
  const c = await starteChallenge(db, 'mira', g.id, { title: ' Treppen  steigen ', unit: 'Stockwerke', days: 14, startAmount: 5, step: 2, needsPhoto: true, teasing: false, startDay: '2026-12-25' }, am('2026-12-24'));
  assert.deepEqual([c.title, c.unit, c.days, c.startAmount, c.step, c.needsPhoto, c.teasing, c.startDay], ['Treppen steigen', 'Stockwerke', 14, 5, 2, true, false, '2026-12-25']);
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-24'))).challenges.length, 0);
  const morgen = (await heuteFuer(db, 'lio', am('2026-12-26'))).challenges[0];
  assert.deepEqual([morgen.title, morgen.target, morgen.needsPhoto, morgen.teasing], ['Treppen steigen', 7, true, false]);
  for (const falsch of [{ title: '' }, { title: 'x', days: 0 }, { title: 'x', days: 400 }, { title: 'x', startAmount: -1 }, { title: 'x', startDay: '2028-06-01' }, { title: 'x', startDay: '2026-01-01' }, { title: 'x', startDay: 'morgen' }])
    await assert.rejects(starteChallenge(db, 'mira', g.id, falsch, am('2026-12-24')), e => e.status === 422, JSON.stringify(falsch));
});

test('die Gruppe zeigt ihre Leute und Challenges, lässt sich umbenennen und bekommt einen neuen Link', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe();
  const a = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-01'));
  await starteChallenge(db, 'lio', g.id, { title: 'Januar', startDay: '2027-01-01' }, am('2026-12-24'));
  await starteChallenge(db, 'lio', g.id, { title: 'November', startDay: '2026-11-24', days: 7 }, am('2026-12-24'));
  await hakeAb(db, 'mira', a.id, {}, am('2026-12-24'));
  const x = await k.gruppe(db, 'mira', g.id, am('2026-12-24'));
  assert.deepEqual(x.members.map(p => [p.name, p.me, p.checkins]), [['Lio', false, 0], ['Mira', true, 1]]);
  assert.deepEqual(x.challenges.map(c => [c.title, c.state, c.day]), [['Liegestütz-Dezember', 'running', 24], ['Januar', 'upcoming', null], ['November', 'done', null]]);
  assert.equal(x.inviteCode, g.inviteCode);
  assert.equal((await k.benenneUm(db, 'mira', g.id, { name: ' Die  Bande ' })).name, 'Die Bande');
  await assert.rejects(k.benenneUm(db, 'mira', g.id, { name: '' }), e => e.status === 422);
  const neu = await k.neuerLink(db, 'lio', g.id);
  assert.notEqual(neu.inviteCode, g.inviteCode);
  await assert.rejects(beitreten(db, 'fremd', { code: g.inviteCode }), e => e.code === 'invite_not_found');
  for (const f of [k.gruppe, k.benenneUm, k.neuerLink, k.verlasse]) await assert.rejects(f(db, 'fremd', g.id, { name: 'x' }), e => e.code === 'group_not_found');
});

test('wer geht, lässt seine Einträge da; geht die letzte Person, ist die Gruppe weg', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe();
  const a = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-01'));
  await hakeAb(db, 'lio', a.id, {}, am('2026-12-24'));
  await hakeAb(db, 'mira', a.id, { photoKey: `g/${g.id}/${a.id}/2026-12-24/abc` }, am('2026-12-24'));
  assert.deepEqual(await k.verlasse(db, 'mira', g.id), { left: true, deleted: false, photoKeys: [] });
  assert.deepEqual(db.roh.prepare('SELECT user_id FROM checkins ORDER BY user_id').all().map(z => z.user_id), ['lio', 'mira']);
  assert.equal((await heuteFuer(db, 'mira', am('2026-12-24'))).groups.length, 0);
  assert.equal((await k.gruppe(db, 'lio', g.id, am('2026-12-24'))).members.length, 1);
  assert.deepEqual((await k.fotos(db, 'lio', g.id)).photos.map(f => f.name), ['Mira']);
  assert.deepEqual(await k.verlasse(db, 'lio', g.id), { left: true, deleted: true, photoKeys: [`g/${g.id}/${a.id}/2026-12-24/abc`] });
  for (const t of ['groups', 'members', 'challenges', 'checkins']) assert.equal(db.roh.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n, 0, t);
});

test('wer die Gruppe anlegt, ist Admin und stellt ein, wer einladen und bearbeiten darf', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe();
  const nur = e => e.status === 403 && e.code === 'admin_only';
  let x = await k.gruppe(db, 'mira', g.id);
  assert.deepEqual(x.members.map(p => [p.name, p.admin]), [['Lio', true], ['Mira', false]]);
  assert.deepEqual([x.can, x.inviteCode], [{ admin: false, invite: true, edit: true }, g.inviteCode]);
  // Solange alle dürfen, darf Mira starten, umbenennen und einen neuen Link holen, aber nichts einstellen
  await starteChallenge(db, 'mira', g.id, dez, am('2026-12-01'));
  await assert.rejects(k.stelleEin(db, 'mira', g.id, { inviteBy: 'admins' }), nur);
  await assert.rejects(k.stelleEin(db, 'lio', g.id, { inviteBy: 'niemand' }), e => e.status === 422);
  assert.deepEqual(await k.stelleEin(db, 'lio', g.id, { inviteBy: 'admins', editBy: 'admins' }), { id: g.id, inviteBy: 'admins', editBy: 'admins' });
  x = await k.gruppe(db, 'mira', g.id);
  assert.deepEqual([x.can, x.inviteCode], [{ admin: false, invite: false, edit: false }, null]);
  assert.equal((await heuteFuer(db, 'mira', am('2026-12-24'))).groups[0].inviteCode, null);
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-24'))).groups[0].inviteCode, g.inviteCode);
  const c = (await heuteFuer(db, 'mira', am('2026-12-24'))).challenges[0];
  for (const f of [() => starteChallenge(db, 'mira', g.id, { title: 'x' }), () => k.benenneUm(db, 'mira', g.id, { name: 'x' }), () => k.neuerLink(db, 'mira', g.id), () => k.beende(db, 'mira', c.id, am('2026-12-24'))]) await assert.rejects(f(), nur);
  // Abhaken darf sie weiter, und der alte Link lässt weiter Leute rein
  await hakeAb(db, 'mira', c.id, {}, am('2026-12-24'));
  await beitreten(db, 'fremd', { code: g.inviteCode });
});

test('Admins ernennen Admins und nehmen Leute raus; geht der letzte Admin, rückt jemand nach', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe();
  await beitreten(db, 'fremd', { code: g.inviteCode }, Date.now() + 1000);
  const nur = e => e.code === 'admin_only';
  await assert.rejects(k.setzeAdmin(db, 'mira', g.id, 'fremd', { admin: true }), nur);
  await assert.rejects(k.entferne(db, 'mira', g.id, 'fremd'), nur);
  await assert.rejects(k.setzeAdmin(db, 'lio', g.id, 'lio', { admin: false }), e => e.code === 'last_admin');
  await assert.rejects(k.setzeAdmin(db, 'lio', g.id, 'niemand', { admin: true }), e => e.code === 'member_not_found');
  await assert.rejects(k.entferne(db, 'lio', g.id, 'lio'), e => e.code === 'use_leave');
  assert.deepEqual(await k.setzeAdmin(db, 'lio', g.id, 'mira', { admin: true }), { id: 'mira', admin: true });
  assert.deepEqual(await k.setzeAdmin(db, 'mira', g.id, 'lio', { admin: false }), { id: 'lio', admin: false });
  assert.deepEqual(await k.entferne(db, 'mira', g.id, 'lio'), { removed: true });
  assert.equal((await heuteFuer(db, 'lio')).groups.length, 0);
  // Mira ist die einzige Admin und geht: Fremd rückt nach
  await k.verlasse(db, 'mira', g.id);
  assert.deepEqual((await k.gruppe(db, 'fremd', g.id)).members.map(p => [p.name, p.admin]), [['Fremd', true]]);
});

test('bestehende Gruppen bekommen bei der Umstellung einen Admin', async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const { readFileSync, readdirSync } = await import('node:fs');
  const roh = new DatabaseSync(':memory:'), ordner = new URL('../migrations/', import.meta.url), alle = readdirSync(ordner).sort();
  for (const f of alle.filter(f => f < '0006')) roh.exec(readFileSync(new URL(f, ordner), 'utf8'));
  roh.exec(`INSERT INTO users(id, name, created_at) VALUES('a','A',1),('b','B',1),('c','C',1);
    INSERT INTO groups(id, name, invite_code, created_by, created_at) VALUES('g1','Eins','code1','a',1),('g2','Zwei','code2','a',1);
    INSERT INTO members(group_id, user_id, joined_at) VALUES('g1','b',1),('g1','a',2),('g2','c',5),('g2','b',3);`);
  roh.exec(readFileSync(new URL('0006_gruppenrechte.sql', ordner), 'utf8'));
  assert.deepEqual(roh.prepare("SELECT group_id, user_id FROM members WHERE role='admin' ORDER BY group_id").all().map(z => [z.group_id, z.user_id]), [['g1', 'a'], ['g2', 'b']]);
});

test('eine Challenge beenden lässt die alten Tage stehen und nimmt sie aus Heute', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe();
  const a = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-01'));
  await hakeAb(db, 'lio', a.id, {}, am('2026-12-23'));
  await hakeAb(db, 'lio', a.id, {}, am('2026-12-24'));
  await assert.rejects(k.beende(db, 'fremd', a.id, am('2026-12-24')), e => e.code === 'challenge_not_found');
  assert.deepEqual(await k.beende(db, 'mira', a.id, am('2026-12-24')), { ended: true, removed: false, photoKeys: [] });
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-24'))).challenges.length, 0);
  assert.deepEqual(db.roh.prepare('SELECT day FROM checkins').all().map(z => z.day), ['2026-12-23']);
  assert.deepEqual((await k.gruppe(db, 'lio', g.id, am('2026-12-24'))).challenges.map(c => [c.state, c.days]), [['done', 23]]);
  await assert.rejects(k.beende(db, 'mira', a.id, am('2026-12-24')), e => e.code === 'challenge_not_running');
  // Am ersten Tag oder davor ist sie ganz weg
  const b = await starteChallenge(db, 'lio', g.id, { title: 'Heute neu' }, am('2026-12-24'));
  assert.equal((await k.beende(db, 'lio', b.id, am('2026-12-24'))).removed, true);
  assert.equal(db.roh.prepare('SELECT COUNT(*) n FROM challenges').get().n, 1);
});

test('der Verlauf zeigt pro Person jeden Tag der Challenge: abgehakt, verpasst oder noch nicht dabei', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  const c = await starteChallenge(db, 'lio', g.id, { ...dez, startDay: '2026-12-20' }, am('2026-12-01'));
  await hakeAb(db, 'lio', c.id, {}, am('2026-12-20'));
  await hakeAb(db, 'lio', c.id, {}, am('2026-12-22'));
  await hakeAb(db, 'mira', c.id, {}, am('2026-12-21'));
  // Wer mitten in der Challenge dazukommt, hat davor keine verpassten Tage
  await person(db, 'spaet', 'Spät');
  await beitreten(db, 'spaet', { code: g.inviteCode }, am('2026-12-22'));
  await hakeAb(db, 'spaet', c.id, {}, am('2026-12-23'));
  const h = (await heuteFuer(db, 'lio', am('2026-12-23'))).challenges[0];
  assert.equal(h.day, 4);
  assert.deepEqual(Object.fromEntries(h.members.map(p => [p.name, p.days])), { Lio: '1010', Mira: '0100', 'Spät': '--01' });
});

test('dieselbe Challenge gibt es in einem Zeitraum nur einmal, eine andere darf dazu', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  await starteChallenge(db, 'lio', g.id, dez, am('2026-12-01'));
  await assert.rejects(starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startDay: '2026-12-20' }, am('2026-12-01')), e => e.status === 409 && e.code === 'challenge_duplicate');
  await assert.rejects(starteChallenge(db, 'lio', g.id, { title: 'liegestütz-dezember', startDay: '2026-12-31', days: 3 }, am('2026-12-01')), e => e.code === 'challenge_duplicate');
  // Nach dem letzten Tag geht dieselbe wieder, und eine andere geht auch mittendrin
  await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startDay: '2027-01-01' }, am('2026-12-01'));
  await starteChallenge(db, 'lio', g.id, { template: 'plank', startDay: '2026-12-10' }, am('2026-12-01'));
});

test('Heute nennt pro Gruppe, was läuft oder geplant ist, aber nichts Vergangenes', async () => {
  const { db, g } = await gruppe(am('2026-11-01'));
  await starteChallenge(db, 'lio', g.id, { title: 'Alt', startDay: '2026-11-01', days: 5 }, am('2026-11-01'));
  await starteChallenge(db, 'lio', g.id, dez, am('2026-12-01'));
  await starteChallenge(db, 'lio', g.id, { template: 'plank', startDay: '2027-01-01', days: 31 }, am('2026-12-01'));
  const h = await heuteFuer(db, 'lio', am('2026-12-26'));
  assert.equal(h.groups[0].today, '2026-12-26');
  assert.equal(h.groups[0].members, 2);
  assert.deepEqual(h.groups[0].plan, [
    { title: 'Liegestütz-Dezember', template: 'liegestuetze', startDay: '2026-12-01', endDay: '2026-12-31' },
    { title: 'Plank', template: 'plank', startDay: '2027-01-01', endDay: '2027-01-31' },
  ]);
});

test('monatliche Gruppe: im laufenden Monat geht eine Challenge von heute bis Monatsende, im nächsten über den ganzen Monat', async () => {
  const { db, g } = await gruppe(am('2026-12-26'));
  const a = await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', period: 0 }, am('2026-12-26'));
  assert.deepEqual([a.startDay, a.days], ['2026-12-26', 6]);
  const b = await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', period: 1 }, am('2026-12-26'));
  assert.deepEqual([b.startDay, b.days], ['2027-01-01', 31]);
  const f = await starteChallenge(db, 'lio', g.id, { template: 'plank', period: 2 }, am('2026-12-26'));
  assert.deepEqual([f.startDay, f.days], ['2027-02-01', 28]);
  await assert.rejects(starteChallenge(db, 'lio', g.id, { template: 'plank', period: -1 }, am('2026-12-26')), e => e.status === 422);
  const h = await heuteFuer(db, 'lio', am('2026-12-26'));
  assert.deepEqual(h.groups[0].period, { kind: 'month', days: 14 });
  assert.deepEqual(h.groups[0].periods.slice(0, 2), [{ start: '2026-12-01', end: '2026-12-31' }, { start: '2027-01-01', end: '2027-01-31' }]);
});

test('geführtes Anlegen: Rhythmus, Einladen und die erste Challenge kommen in einem Schritt', async () => {
  const db = neueDb(); await person(db, 'lio', 'Lio');
  const g = await neueGruppe(db, 'lio', { name: 'Zwei Wochen', period: 'days', periodDays: 14, inviteBy: 'admins', challenge: { template: 'plank' } }, am('2026-12-26'));
  assert.deepEqual([g.period, g.periodDays, g.inviteBy, g.challenge.startDay, g.challenge.days], ['days', 14, 'admins', '2026-12-26', 14]);
  // Der nächste Abschnitt schließt direkt an
  const c = await starteChallenge(db, 'lio', g.id, { template: 'plank', period: 1 }, am('2026-12-30'));
  assert.deepEqual([c.startDay, c.days], ['2027-01-09', 14]);
  // Ohne Angaben: monatlich, alle dürfen einladen, keine Challenge
  const m = await neueGruppe(db, 'lio', { name: 'Normal' }, am('2026-12-26'));
  assert.deepEqual([m.period, m.inviteBy, m.challenge], ['month', 'all', undefined]);
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-26'))).challenges.length, 1);
  // Passt die Challenge nicht, entsteht auch die Gruppe nicht
  await assert.rejects(neueGruppe(db, 'lio', { name: 'Kaputt', challenge: { template: 'unsinn' } }, am('2026-12-26')), e => e.code === 'template_unknown');
  await assert.rejects(neueGruppe(db, 'lio', { name: 'Kaputt', period: 'days', periodDays: 1 }, am('2026-12-26')), e => e.status === 422);
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-26'))).groups.length, 2);
});

test('den Rhythmus ändern nur Admins, er gilt ab dem nächsten Zeitraum und lässt laufende Challenges in Ruhe', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe(am('2026-12-01'));
  const alt = await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', period: 0 }, am('2026-12-01'));
  await assert.rejects(k.stelleRhythmus(db, 'mira', g.id, { period: 'days', periodDays: 7 }, am('2026-12-26')), e => e.status === 403);
  assert.deepEqual(await k.stelleRhythmus(db, 'lio', g.id, { period: 'days', periodDays: 7 }, am('2026-12-26')), { id: g.id, period: 'days', periodDays: 7 });
  // Der Dezember läuft zu Ende, danach kommen Wochen ab dem 1. Januar
  const h = await heuteFuer(db, 'lio', am('2026-12-26'));
  assert.deepEqual(h.groups[0].periods.slice(0, 2), [{ start: '2026-12-25', end: '2026-12-31' }, { start: '2027-01-01', end: '2027-01-07' }]);
  assert.equal(h.challenges[0].days, alt.days);
  assert.deepEqual(await k.stelleRhythmus(db, 'lio', g.id, { period: 'month' }, am('2026-12-26')), { id: g.id, period: 'month', periodDays: 7 });
});

test('ein Zeitraum zeigt seine Challenges mit Zustand und meinem Verlauf, auch davor und danach', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe(am('2026-11-10'));
  const nov = await starteChallenge(db, 'lio', g.id, { template: 'plank', period: 0 }, am('2026-11-28'));
  await hakeAb(db, 'lio', nov.id, {}, am('2026-11-29'));
  const dez = await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', period: 0 }, am('2026-12-24'));
  await hakeAb(db, 'lio', dez.id, {}, am('2026-12-24'));
  await starteChallenge(db, 'lio', g.id, { template: 'lesen', period: 1 }, am('2026-12-26'));
  const jetzt = await k.zeitraumDer(db, 'lio', g.id, 0, am('2026-12-26'));
  assert.deepEqual([jetzt.start, jetzt.end, jetzt.state], ['2026-12-01', '2026-12-31', 'running']);
  assert.deepEqual(jetzt.challenges.map(c => [c.title, c.state, c.day, c.days, c.mine]), [['Liegestütze', 'running', 3, 8, '100']]);
  const davor = await k.zeitraumDer(db, 'lio', g.id, -1, am('2026-12-26'));
  assert.deepEqual(davor.challenges.map(c => [c.title, c.state, c.day, c.mine]), [['Plank', 'done', null, '010']]);
  assert.equal(davor.state, 'done');
  const danach = await k.zeitraumDer(db, 'lio', g.id, 1, am('2026-12-26'));
  assert.deepEqual(danach.challenges.map(c => [c.title, c.state, c.startDay, c.endDay, c.mine]), [['10 Seiten lesen', 'upcoming', '2027-01-01', '2027-01-31', '']]);
  assert.deepEqual((await k.zeitraumDer(db, 'lio', g.id, 2, am('2026-12-26'))).challenges, []);
  await assert.rejects(k.zeitraumDer(db, 'fremd', g.id, 0), e => e.status === 404);
  await assert.rejects(k.zeitraumDer(db, 'lio', g.id, 99), e => e.status === 422);
});

test('eine Challenge lässt sich ganz löschen, dann sind auch ihre Einträge und Fotos weg', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe(am('2026-12-01'));
  const a = await starteChallenge(db, 'lio', g.id, dez, am('2026-12-01')), b = await starteChallenge(db, 'lio', g.id, { template: 'plank', startDay: '2026-12-01' }, am('2026-12-01'));
  await hakeAb(db, 'lio', a.id, { photoKey: 'g/x/foto' }, am('2026-12-02')); await hakeAb(db, 'mira', a.id, {}, am('2026-12-02')); await hakeAb(db, 'lio', b.id, {}, am('2026-12-02'));
  await assert.rejects(k.loesche(db, 'fremd', a.id), e => e.status === 404);
  await k.stelleEin(db, 'lio', g.id, { editBy: 'admins' });
  await assert.rejects(k.loesche(db, 'mira', a.id), e => e.status === 403);
  assert.deepEqual(await k.loesche(db, 'lio', a.id), { deleted: true, photoKeys: ['g/x/foto'] });
  const h = await heuteFuer(db, 'lio', am('2026-12-02'));
  assert.deepEqual(h.challenges.map(c => c.title), ['Plank']);
  assert.equal((await kalender(db, 'lio', am('2026-12-02'))).total, 1);
});

test('Anti-Challenge: bestätigt wird nur gestern, eine Ausnahme braucht einen Grund und bricht die Serie', async () => {
  const k = await import('../src/kern.js');
  const { db, g } = await gruppe(am('2026-12-01'));
  const c = await starteChallenge(db, 'lio', g.id, { template: 'kein-fleisch', startDay: '2026-12-01', days: 3, needsPhoto: true, startAmount: 5 }, am('2026-12-01'));
  assert.deepEqual([c.kind, c.needsPhoto, c.startAmount], ['anti', false, 0]);
  // Am ersten Tag gibt es noch nichts zu bestätigen
  let h = await heuteFuer(db, 'lio', am('2026-12-01'));
  assert.deepEqual([h.challenges[0].waiting, h.challenges[0].done, h.open], [true, true, 0]);
  await assert.rejects(hakeAb(db, 'lio', c.id, {}, am('2026-12-01')), e => e.code === 'challenge_not_running');
  // Am zweiten Tag für den ersten
  assert.equal((await hakeAb(db, 'lio', c.id, {}, am('2026-12-02'))).day, '2026-12-01');
  await assert.rejects(hakeAb(db, 'mira', c.id, { slip: true }, am('2026-12-02')), e => e.code === 'field_required');
  await assert.rejects(hakeAb(db, 'mira', c.id, { slip: true, note: ' ' }, am('2026-12-02')), e => e.code === 'field_required');
  assert.deepEqual(await hakeAb(db, 'mira', c.id, { slip: true, note: 'Omas Braten' }, am('2026-12-02')), { day: '2026-12-01', note: 'Omas Braten', slip: true, first: true, replaced: null });
  h = await heuteFuer(db, 'lio', am('2026-12-02'));
  assert.deepEqual([h.challenges[0].reportDay, h.challenges[0].day, h.challenges[0].done, h.challenges[0].streak], ['2026-12-01', 1, true, 1]);
  assert.deepEqual(h.challenges[0].members.map(p => [p.name, p.done, p.slip, p.note, p.days]), [['Lio', true, false, '', '1'], ['Mira', true, true, 'Omas Braten', 'x']]);
  // Die Ausnahme zählt nicht als abgehakt und bricht Miras Serie
  await hakeAb(db, 'mira', c.id, {}, am('2026-12-03'));
  assert.equal((await heuteFuer(db, 'mira', am('2026-12-03'))).challenges[0].streak, 1);
  assert.equal((await kalender(db, 'mira', am('2026-12-03'))).total, 1);
  // Am Tag nach dem Ende wird noch der letzte Tag bestätigt, danach ist Schluss
  h = await heuteFuer(db, 'lio', am('2026-12-04'));
  assert.deepEqual([h.challenges[0].reportDay, h.challenges[0].day, h.open], ['2026-12-03', 3, 1]);
  await hakeAb(db, 'lio', c.id, {}, am('2026-12-04'));
  assert.equal((await heuteFuer(db, 'lio', am('2026-12-05'))).challenges.length, 0);
  // Zurücknehmen gilt auch für gestern, Ausnahmen gibt es nur bei Anti-Challenges
  assert.deepEqual(await nimmZurueck(db, 'lio', c.id, am('2026-12-04')), { day: '2026-12-03', removed: true, photoKey: null });
  const s = await starteChallenge(db, 'lio', g.id, { template: 'plank', startDay: '2026-12-04' }, am('2026-12-04'));
  await assert.rejects(hakeAb(db, 'lio', s.id, { slip: true, note: 'x' }, am('2026-12-04')), e => e.status === 422);
  await assert.rejects(starteChallenge(db, 'lio', g.id, { title: 'Quatsch', kind: 'egal', startDay: '2026-12-04' }, am('2026-12-04')), e => e.status === 422);
});

test('die großen Ansichten gehen höchstens zweimal zur Datenbank, egal wie viele Gruppen und Challenges', async () => {
  const { gruppe: lies, zeitraumDer, gruppenKalender } = await import('../src/kern.js');
  const db = neueDb();
  for (const p of ['lio', 'mira', 'ben']) await person(db, p, p);
  const gs = [];
  for (const name of ['Eins', 'Zwei', 'Drei']) {
    const g = await neueGruppe(db, 'lio', { name }, am('2026-12-01')); gs.push(g);
    for (const p of ['mira', 'ben']) await beitreten(db, p, { code: g.inviteCode }, am('2026-12-01'));
    for (const title of ['Laufen', 'Lesen']) {
      const c = await starteChallenge(db, 'lio', g.id, { title, startDay: '2026-12-01', days: 31 }, am('2026-12-01'));
      for (const p of ['lio', 'mira']) await hakeAb(db, p, c.id, {}, am('2026-12-23'));
    }
  }
  // Jeder Gang zur Datenbank zählt einmal, ein Stapel auch
  let gaenge = 0;
  const zaehlend = {
    prepare: sql => { const st = db.prepare(sql), huelle = { st, bind: (...w) => { st.bind(...w); return huelle; }, first: (...a) => { gaenge++; return st.first(...a); }, all: () => { gaenge++; return st.all(); }, run: () => { gaenge++; return st.run(); } }; return huelle; },
    batch: liste => { gaenge++; return db.batch(liste.map(h => h.st)); },
  };
  const miss = async arbeit => { gaenge = 0; const r = await arbeit(); return [gaenge, r]; };
  const jetzt = am('2026-12-24');
  const [n, h] = await miss(() => heuteFuer(zaehlend, 'lio', jetzt));
  assert.equal(n, 1);
  assert.deepEqual([h.groups.length, h.challenges.length, h.open, h.me], [3, 6, 6, { id: 'lio', name: 'lio' }]);
  assert.equal(h.challenges[0].members.find(p => p.me).days.slice(20), '0010');
  assert.equal((await miss(() => lies(zaehlend, 'lio', gs[0].id, jetzt)))[0], 2);
  assert.equal((await miss(() => zeitraumDer(zaehlend, 'lio', gs[0].id, 0, jetzt)))[0], 2);
  assert.equal((await miss(() => gruppenKalender(zaehlend, 'lio', gs[0].id, null, jetzt)))[0], 2);
});

test('jede Challenge bekommt beim Anlegen eine feste Farbe, in der Gruppe möglichst verschieden', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  const jetzt = am('2026-12-10');
  const a = await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startDay: '2026-12-10', days: 10 }, jetzt);
  const b = await starteChallenge(db, 'lio', g.id, { template: 'plank', startDay: '2026-12-10', days: 10 }, jetzt);
  assert.deepEqual([a.color, b.color], [0, 1]);
  // Kommt eine dazu, behalten die anderen ihre Farbe
  const c = await starteChallenge(db, 'lio', g.id, { title: 'Lesen', startDay: '2026-12-10', days: 10 }, jetzt);
  const h = await heuteFuer(db, 'lio', jetzt);
  assert.deepEqual(Object.fromEntries(h.challenges.map(x => [x.id, x.color])), { [a.id]: 0, [b.id]: 1, [c.id]: 2 });
  // Was vorbei ist, gibt seine Farbe wieder frei: Im Januar geht es wieder mit der ersten los
  const j = await starteChallenge(db, 'lio', g.id, { template: 'kniebeugen', startDay: '2027-01-01', days: 10 }, jetzt);
  assert.equal(j.color, 0);
  // In einer zweiten Gruppe derselben Person fängt es nicht wieder bei der ersten Farbe an
  const zweite = await neueGruppe(db, 'lio', { name: 'Familie' }, jetzt);
  const f = await starteChallenge(db, 'lio', zweite.id, { template: 'plank', startDay: '2026-12-10', days: 10 }, jetzt);
  assert.equal(f.color, 3);
  // Ab der siebten im selben Zeitraum wiederholt sich die seltenste Farbe
  for (const t of ['Eins', 'Zwei', 'Drei']) await starteChallenge(db, 'lio', g.id, { title: t, startDay: '2026-12-10', days: 10 }, jetzt);
  const siebte = await starteChallenge(db, 'lio', g.id, { title: 'Sieben', startDay: '2026-12-10', days: 10 }, jetzt);
  assert.equal(siebte.color, 0);
});

test('eine Challenge kann Monate im Voraus starten oder an frei gewählten Tagen über die Monatsgrenze laufen', async () => {
  const { db, g } = await gruppe(am('2026-12-26'));
  const h = await heuteFuer(db, 'lio', am('2026-12-26'));
  assert.equal(h.groups[0].periods.length, 13);
  assert.deepEqual(h.groups[0].periods[12], { start: '2027-12-01', end: '2027-12-31' });
  const m = await starteChallenge(db, 'lio', g.id, { template: 'plank', period: 4 }, am('2026-12-26'));
  assert.deepEqual([m.startDay, m.days], ['2027-04-01', 30]);
  // Zwei Wochen ab dem 25. Januar: steht im Januar und im Februar, davor und danach nicht
  const f = await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startDay: '2027-01-25', days: 14 }, am('2026-12-26'));
  assert.deepEqual([f.startDay, f.days], ['2027-01-25', 14]);
  const k = await import('../src/kern.js');
  const in_ = async n => (await k.zeitraumDer(db, 'lio', g.id, n, am('2026-12-26'))).challenges.map(c => [c.id, c.startDay, c.endDay]);
  assert.deepEqual(await in_(0), []);
  assert.deepEqual(await in_(1), [[f.id, '2027-01-25', '2027-02-07']]);
  assert.deepEqual(await in_(2), [[f.id, '2027-01-25', '2027-02-07']]);
  assert.deepEqual(await in_(3), []);
  const plan = (await heuteFuer(db, 'lio', am('2026-12-26'))).groups[0].plan.map(c => [c.startDay, c.endDay]);
  assert.deepEqual(plan, [['2027-01-25', '2027-02-07'], ['2027-04-01', '2027-04-30']]);
  await assert.rejects(starteChallenge(db, 'lio', g.id, { template: 'kalt', startDay: '2028-02-01', days: 14 }, am('2026-12-26')), e => e.status === 422);
});

test('die Heute-Seite liefert zu jeder Challenge einen Text, der sie beim Namen nennt', async () => {
  const { db, g } = await gruppe(am('2026-12-26'));
  await starteChallenge(db, 'lio', g.id, { title: 'Lesen', unit: 'Minuten', startAmount: 15, period: 0 }, am('2026-12-26'));
  await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', period: 0 }, am('2026-12-26'));
  const h = await heuteFuer(db, 'lio', am('2026-12-27'));
  assert.deepEqual(h.challenges.map(c => c.label).sort(), ['2 Liegestütze', 'Lesen · 15 Minuten']);
});

test('Vorschläge: jedes Mitglied schlägt vor, alle stimmen, nur wer starten darf, macht die Challenge daraus', async () => {
  const k = await import('../src/kern.js'), jetzt = am('2026-12-27');
  const { db, g } = await gruppe(jetzt);
  await k.stelleEin(db, 'lio', g.id, { editBy: 'admins' });
  // Mira darf keine Challenge starten, aber vorschlagen. Ihre eigene Stimme zählt gleich mit.
  await assert.rejects(starteChallenge(db, 'mira', g.id, { title: 'Komplimente', period: 2 }, jetzt), e => e.status === 403);
  const v = await k.schlageVor(db, 'mira', g.id, { title: 'Komplimente', period: 2 }, jetzt);
  assert.deepEqual([v.startDay, v.endDay], ['2027-02-01', '2027-02-28']);
  await assert.rejects(k.schlageVor(db, 'lio', g.id, { title: 'komplimente', period: 2 }, jetzt), e => e.code === 'suggestion_duplicate');
  await assert.rejects(k.schlageVor(db, 'fremd', g.id, { title: 'Anderes', period: 2 }, jetzt), e => e.status === 404);
  const feb = async wer => (await k.zeitraumDer(db, wer, g.id, 2, jetzt)).suggestions;
  assert.deepEqual((await feb('mira')).map(s => [s.title, s.by, s.votes, s.voted, s.own, s.can]), [['Komplimente', 'Mira', ['Mira'], true, true, { start: false, drop: true }]]);
  assert.deepEqual((await k.zeitraumDer(db, 'lio', g.id, 1, jetzt)).suggestions, []);
  // Stimmen: doppelt zählt einmal, zurücknehmen geht, Fremde kommen nicht dran
  await k.stimme(db, 'lio', v.id, true, jetzt); await k.stimme(db, 'lio', v.id, true, jetzt);
  assert.deepEqual((await feb('lio'))[0].votes, ['Mira', 'Lio']);
  await k.stimme(db, 'mira', v.id, false);
  assert.deepEqual((await feb('lio')).map(s => [s.votes, s.voted, s.own, s.can]), [[['Lio'], true, false, { start: true, drop: true }]]);
  await assert.rejects(k.stimme(db, 'fremd', v.id, true), e => e.status === 404);
  // Stimmen allein starten nichts, Mira darf auch den eigenen Vorschlag nicht live setzen
  assert.deepEqual((await k.zeitraumDer(db, 'lio', g.id, 2, jetzt)).challenges, []);
  await assert.rejects(k.nimmAn(db, 'mira', v.id, jetzt), e => e.status === 403);
  const c = await k.nimmAn(db, 'lio', v.id, jetzt);
  assert.deepEqual([c.title, c.startDay, c.days], ['Komplimente', '2027-02-01', 28]);
  const danach = await k.zeitraumDer(db, 'mira', g.id, 2, jetzt);
  assert.deepEqual([danach.challenges.map(x => x.title), danach.suggestions], [['Komplimente'], []]);
  await assert.rejects(k.nimmAn(db, 'lio', v.id, jetzt), e => e.status === 404);
});

test('Vorschläge: zurückziehen, verspätet starten und abgelaufene verschwinden', async () => {
  const k = await import('../src/kern.js'), jetzt = am('2026-12-27');
  const { db, g } = await gruppe(jetzt);
  await k.stelleEin(db, 'lio', g.id, { editBy: 'admins' });
  await assert.rejects(k.schlageVor(db, 'mira', g.id, { template: 'plank', startDay: '2026-12-20', days: 5 }, jetzt), e => e.status === 422);
  const a = await k.schlageVor(db, 'mira', g.id, { template: 'plank', period: 1 }, jetzt);
  const b = await k.schlageVor(db, 'lio', g.id, { template: 'kalt-duschen', period: 1 }, jetzt);
  // Zurückziehen: den eigenen ja, den fremden nur mit dem Recht zu starten
  await assert.rejects(k.verwirf(db, 'mira', b.id), e => e.status === 403);
  await k.verwirf(db, 'lio', b.id);
  assert.deepEqual((await k.zeitraumDer(db, 'mira', g.id, 1, jetzt)).suggestions.map(s => s.title), ['Plank']);
  // Mitten im Januar angenommen: von dem Tag bis zum vorgeschlagenen Ende
  const c = await k.nimmAn(db, 'lio', a.id, am('2027-01-10'));
  assert.deepEqual([c.startDay, c.days], ['2027-01-10', 22]);
  // Ist die Zeit vorbei, steht der Vorschlag nirgends mehr und lässt sich nicht mehr starten
  const d = await k.schlageVor(db, 'mira', g.id, { title: 'Dehnen', startDay: '2027-01-12', days: 3 }, am('2027-01-10'));
  assert.equal((await k.zeitraumDer(db, 'mira', g.id, 0, am('2027-01-14'))).suggestions.length, 1);
  assert.deepEqual((await k.zeitraumDer(db, 'mira', g.id, 0, am('2027-01-15'))).suggestions, []);
  await assert.rejects(k.nimmAn(db, 'lio', d.id, am('2027-01-15')), e => e.code === 'suggestion_over');
  // Wer die Gruppe verlässt, zählt nicht mehr mit. Mit der Gruppe gehen auch die Vorschläge.
  const e = await k.schlageVor(db, 'mira', g.id, { title: 'Dehnen', period: 1 }, am('2027-01-15'));
  await k.verlasse(db, 'mira', g.id);
  assert.deepEqual((await k.zeitraumDer(db, 'lio', g.id, 1, am('2027-01-15'))).suggestions.map(s => [s.id, s.votes]), [[e.id, []]]);
  await k.verlasse(db, 'lio', g.id);
  assert.equal(db.roh.prepare('SELECT COUNT(*) AS n FROM suggestions').get().n + db.roh.prepare('SELECT COUNT(*) AS n FROM suggestion_votes').get().n, 0);
});

test('eine Challenge aus der Liste lässt sich beim Anlegen und beim Vorschlagen in Zahl und Steigerung anpassen', async () => {
  const k = await import('../src/kern.js'), jetzt = am('2026-12-27');
  const { db, g } = await gruppe(jetzt);
  const c = await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', startAmount: 10, step: 2, period: 1 }, jetzt);
  assert.deepEqual([c.title, c.unit, c.startAmount, c.step], ['Liegestütze', 'Liegestütze', 10, 2]);
  // Ohne Angaben gelten die Vorgaben der Liste
  const d = await starteChallenge(db, 'lio', g.id, { template: 'liegestuetze', period: 2 }, jetzt);
  assert.deepEqual([d.startAmount, d.step], [1, 1]);
  // Der Vorschlag behält die geänderten Zahlen bis zum Start
  const v = await k.schlageVor(db, 'mira', g.id, { template: 'plank', startAmount: 60, step: 0, period: 3 }, jetzt);
  const e = await k.nimmAn(db, 'lio', v.id, jetzt);
  assert.deepEqual([e.title, e.unit, e.startAmount, e.step], ['Plank', 'Sekunden', 60, 0]);
  await assert.rejects(starteChallenge(db, 'lio', g.id, { template: 'kniebeugen', startAmount: -3, period: 1 }, jetzt), e => e.status === 422);
});
