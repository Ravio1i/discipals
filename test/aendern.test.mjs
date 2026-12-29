import test from 'node:test';
import assert from 'node:assert/strict';
import { neueDb, person } from './d1.mjs';
import { neueGruppe, beitreten, starteChallenge, hakeAb, heuteFuer, aendere, stelleEin, zeitraumDer } from '../src/kern.js';

const am = (tag, uhr = '10:00') => Date.parse(`${tag}T${uhr}:00+01:00`);
const code = c => ({ status: c.status, code: c.code });
async function gruppe(jetzt) {
  const db = neueDb();
  await person(db, 'lio', 'Lio'); await person(db, 'mira', 'Mira'); await person(db, 'fremd', 'Fremd');
  const g = await neueGruppe(db, 'lio', { name: 'Runde' }, jetzt);
  await beitreten(db, 'mira', { code: g.inviteCode }, jetzt);
  return { db, g };
}
const heute = am('2026-12-24');

test('eine laufende Challenge lässt sich umbenennen und verändern, erledigte Tage und die Serie bleiben', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  const c = await starteChallenge(db, 'lio', g.id, { title: 'Liegestütze', startDay: '2026-12-01', days: 31, startAmount: 1, step: 1 }, am('2026-12-01'));
  for (const tag of ['2026-12-21', '2026-12-22', '2026-12-23']) await hakeAb(db, 'lio', c.id, {}, am(tag));
  let h = (await heuteFuer(db, 'lio', heute)).challenges[0];
  assert.deepEqual([h.title, h.day, h.target, h.streak], ['Liegestütze', 24, 24, 3]);
  const r = await aendere(db, 'mira', c.id, { title: ' Klimmzüge ', startAmount: 5, step: 0, unit: 'Stück' }, heute);
  assert.deepEqual([r.title, r.startAmount, r.step, r.unit, r.startDay, r.days], ['Klimmzüge', 5, 0, 'Stück', '2026-12-01', 31]);
  h = (await heuteFuer(db, 'lio', heute)).challenges[0];
  // Die Zahl von heute rechnet neu, Tag, Dauer und Serie nicht
  assert.deepEqual([h.title, h.day, h.days, h.target, h.streak, h.done], ['Klimmzüge', 24, 31, 5, 3, false]);
  assert.equal(h.label, 'Klimmzüge · 5 Stück');
  await hakeAb(db, 'lio', c.id, {}, heute);
  assert.equal((await heuteFuer(db, 'lio', heute)).challenges[0].streak, 4);
  // Der Zeitraum der Gruppe liefert, was der Dialog zum Vorbelegen braucht
  const z = (await zeitraumDer(db, 'lio', g.id, 0, heute)).challenges[0];
  assert.deepEqual([z.title, z.startAmount, z.step, z.unit, z.mine.slice(20)], ['Klimmzüge', 5, 0, 'Stück', '1111']);
});

test('nur was angegeben ist, ändert sich; Foto und Necken lassen sich umschalten', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  const c = await starteChallenge(db, 'lio', g.id, { title: 'Lesen', startDay: '2026-12-01', days: 31, startAmount: 15, unit: 'Minuten' }, am('2026-12-01'));
  let r = await aendere(db, 'lio', c.id, { needsPhoto: true, teasing: false }, heute);
  assert.deepEqual([r.title, r.startAmount, r.unit, r.needsPhoto, r.teasing], ['Lesen', 15, 'Minuten', true, false]);
  await assert.rejects(hakeAb(db, 'lio', c.id, {}, heute), e => e.code === 'photo_required');
  r = await aendere(db, 'lio', c.id, { needsPhoto: false }, heute);
  assert.equal(r.teasing, false);
  await hakeAb(db, 'lio', c.id, {}, heute);
});

test('Text-Pflicht mitten in der Challenge: Einträge ohne Text bleiben gültig, neue brauchen einen', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  const c = await starteChallenge(db, 'lio', g.id, { title: 'Lesen', startDay: '2026-12-01', days: 31 }, am('2026-12-01'));
  await hakeAb(db, 'lio', c.id, {}, am('2026-12-23')); await hakeAb(db, 'lio', c.id, {}, heute);
  assert.equal((await aendere(db, 'lio', c.id, { needsText: true }, heute)).needsText, true);
  const h = (await heuteFuer(db, 'lio', heute)).challenges[0];
  assert.deepEqual([h.needsText, h.done, h.streak], [true, true, 2]);
  await hakeAb(db, 'lio', c.id, { photoKey: 'g/x/1' }, heute);
  await assert.rejects(hakeAb(db, 'mira', c.id, {}, heute), e => e.code === 'text_required');
  // Eine Änderung ohne Angabe dazu lässt den Schalter stehen
  assert.equal((await aendere(db, 'lio', c.id, { title: 'Bücher' }, heute)).needsText, true);
  assert.equal((await aendere(db, 'lio', c.id, { needsText: false }, heute)).needsText, false);
  await hakeAb(db, 'mira', c.id, {}, heute);
});

test('falsche Angaben, ein vergebener Name und fehlendes Recht werden abgelehnt', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  const c = await starteChallenge(db, 'lio', g.id, { title: 'Lesen', startDay: '2026-12-01', days: 31 }, am('2026-12-01'));
  await starteChallenge(db, 'lio', g.id, { title: 'Plank', startDay: '2026-12-10', days: 10 }, am('2026-12-01'));
  const geht = e => aendere(db, 'lio', c.id, e, heute).then(() => null, code);
  assert.deepEqual(await geht({ title: '  ' }), { status: 422, code: 'field_required' });
  assert.deepEqual(await geht({ title: 'x'.repeat(61) }), { status: 422, code: 'field_too_long' });
  assert.deepEqual(await geht({ startAmount: -1 }), { status: 422, code: 'field_invalid' });
  assert.deepEqual(await geht({ step: 1.5 }), { status: 422, code: 'field_invalid' });
  assert.deepEqual(await geht({ kind: 'sonst' }), { status: 422, code: 'field_invalid' });
  assert.deepEqual(await geht({ title: 'plank' }), { status: 409, code: 'challenge_duplicate' });
  assert.equal(await geht({ title: 'LESEN' }), null);
  assert.deepEqual(await aendere(db, 'fremd', c.id, { title: 'Meins' }, heute).then(() => null, code), { status: 404, code: 'challenge_not_found' });
  await stelleEin(db, 'lio', g.id, { editBy: 'admins' });
  assert.deepEqual(await aendere(db, 'mira', c.id, { title: 'Meins' }, heute).then(() => null, code), { status: 403, code: 'admin_only' });
  assert.equal((await heuteFuer(db, 'lio', heute)).challenges.find(x => x.id === c.id).title, 'LESEN');
});

test('die Art lässt sich nur ändern, solange die Challenge nicht begonnen hat; eine beendete gar nicht mehr', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  const laeuft = await starteChallenge(db, 'lio', g.id, { title: 'Lesen', startDay: '2026-12-01', days: 31, startAmount: 15, unit: 'Minuten' }, am('2026-12-01'));
  assert.deepEqual(await aendere(db, 'lio', laeuft.id, { kind: 'anti' }, heute).then(() => null, code), { status: 409, code: 'kind_fixed' });
  const kommt = await starteChallenge(db, 'lio', g.id, { title: 'Kein Zucker', startDay: '2027-01-01', days: 31, startAmount: 3, unit: 'Stück', needsPhoto: true }, heute);
  const r = await aendere(db, 'lio', kommt.id, { kind: 'anti' }, heute);
  // Etwas lassen hat keine Zahl und kein Foto
  assert.deepEqual([r.kind, r.startAmount, r.step, r.unit, r.needsPhoto], ['anti', 0, 0, '', false]);
  const vorbei = await starteChallenge(db, 'lio', g.id, { title: 'Plank', startDay: '2026-12-01', days: 10 }, am('2026-12-01'));
  assert.deepEqual(await aendere(db, 'lio', vorbei.id, { title: 'Brett' }, heute).then(() => null, code), { status: 409, code: 'challenge_not_running' });
});

test('mit neuem Namen ist es nicht mehr die Challenge aus dem Pool', async () => {
  const { db, g } = await gruppe(am('2026-12-01'));
  const c = await starteChallenge(db, 'lio', g.id, { template: 'plank', startDay: '2026-12-01', days: 31 }, am('2026-12-01'));
  await aendere(db, 'lio', c.id, { teasing: false }, heute);
  assert.equal(await db.prepare('SELECT template FROM challenges WHERE id=?').bind(c.id).first('template'), 'plank');
  await aendere(db, 'lio', c.id, { title: 'Brett' }, heute);
  assert.equal(await db.prepare('SELECT template FROM challenges WHERE id=?').bind(c.id).first('template'), null);
  // Plank aus dem Pool geht in derselben Zeit wieder
  await starteChallenge(db, 'lio', g.id, { template: 'plank', startDay: '2026-12-24', days: 8 }, heute);
});
