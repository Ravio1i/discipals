import test from 'node:test';
import assert from 'node:assert/strict';
import { wochentag, plus, abstand, heute, tagNr, ziel, serie, rekord, stufen, nenne } from '../src/tage.js';

const dez = { startDay: '2026-12-01', days: 31, startAmount: 1, step: 1 };

test('Tage zählen über Monats- und Jahresgrenzen', () => {
  assert.equal(plus('2026-12-31', 1), '2027-01-01');
  assert.equal(plus('2028-03-01', -1), '2028-02-29');
  assert.equal(abstand('2026-12-01', '2026-12-24'), 23);
});

test('heute richtet sich nach der Zeitzone der Gruppe', () => {
  const kurzVorMitternachtUtc = new Date('2026-12-24T23:30:00Z');
  assert.equal(heute('Europe/Berlin', kurzVorMitternachtUtc), '2026-12-25');
  assert.equal(heute('UTC', kurzVorMitternachtUtc), '2026-12-24');
});

test('das Ziel steigt jeden Tag um den Schritt', () => {
  assert.equal(ziel(dez, '2026-12-01'), 1);
  assert.equal(ziel(dez, '2026-12-24'), 24);
  assert.equal(ziel({ ...dez, startAmount: 30, step: 5 }, '2026-12-03'), 40);
  assert.equal(ziel({ ...dez, startAmount: 10, step: 0 }, '2026-12-24'), 10);
});

test('Tage außerhalb der Challenge haben kein Ziel', () => {
  assert.equal(tagNr(dez, '2026-11-30'), null);
  assert.equal(tagNr(dez, '2026-12-31'), 31);
  assert.equal(ziel(dez, '2027-01-01'), null);
});

test('die Serie zählt bis gestern weiter, solange heute noch offen ist', () => {
  const tage = ['2026-12-21', '2026-12-22', '2026-12-23'];
  assert.equal(serie(tage, '2026-12-24'), 3);
  assert.equal(serie([...tage, '2026-12-24'], '2026-12-24'), 4);
});

test('ein verpasster Tag beendet die Serie', () => {
  assert.equal(serie(['2026-12-20', '2026-12-21', '2026-12-23'], '2026-12-24'), 1);
  assert.equal(serie(['2026-12-20', '2026-12-21'], '2026-12-24'), 0);
  assert.equal(serie([], '2026-12-24'), 0);
});

test('der Rekord ist die längste Serie, doppelte Tage zählen einmal', () => {
  assert.equal(rekord(['2026-12-01', '2026-12-02', '2026-12-02', '2026-12-03', '2026-12-10', '2026-12-11']), 3);
  assert.equal(rekord([]), 0);
});

test('der Streak-Kalender wird dunkler, je mehr Challenges am Tag abgehakt sind', () => {
  const e = [{ day: '2026-12-22' }, { day: '2026-12-23' }, { day: '2026-12-23' }, ...Array(4).fill({ day: '2026-12-24' })];
  assert.deepEqual(stufen(e, '2026-12-21', '2026-12-24').map(t => t.level), [0, 1, 2, 3]);
  assert.equal(stufen(e, '2026-12-24', '2026-12-24')[0].count, 4);
});

test('der Wochentag zählt ab Montag', () => {
  assert.deepEqual(['2026-12-21', '2026-12-24', '2026-12-27'].map(wochentag), [0, 3, 6]);
});

test('Zeitraum: Kalendermonat oder Abschnitte fester Länge ab dem Anker', async () => {
  const { zeitraum } = await import('../src/tage.js');
  assert.deepEqual(zeitraum({ kind: 'month' }, '2027-02-14'), { start: '2027-02-01', end: '2027-02-28' });
  assert.deepEqual(zeitraum({ kind: 'month' }, '2026-12-26', 1), { start: '2027-01-01', end: '2027-01-31' });
  assert.deepEqual(zeitraum({ kind: 'month' }, '2027-01-31', -1), { start: '2026-12-01', end: '2026-12-31' });
  const r = { kind: 'days', days: 14, anchor: '2026-12-26' };
  assert.deepEqual(zeitraum(r, '2026-12-26'), { start: '2026-12-26', end: '2027-01-08' });
  assert.deepEqual(zeitraum(r, '2027-01-08', 1), { start: '2027-01-09', end: '2027-01-22' });
  assert.deepEqual(zeitraum(r, '2026-12-25'), { start: '2026-12-12', end: '2026-12-25' });
});

test('was heute zu tun ist, nennt immer die Challenge, auch wenn die Einheit nur Minuten oder Sekunden heißt', () => {
  assert.equal(nenne({ title: 'Lesen', unit: 'Minuten' }, 15), 'Lesen · 15 Minuten');
  assert.equal(nenne({ title: 'Plank', unit: 'Sekunden' }, 85), 'Plank · 85 Sekunden');
  assert.equal(nenne({ title: 'Liegestütze', unit: 'Liegestütze' }, 28), '28 Liegestütze');
  assert.equal(nenne({ title: 'Treppen', unit: '' }, 4), '4 Treppen');
  assert.equal(nenne({ title: '10 Seiten lesen', unit: 'Seiten' }, 10), '10 Seiten lesen');
  assert.equal(nenne({ title: '10.000 Schritte', unit: 'Schritte' }, 10000), '10.000 Schritte');
  assert.equal(nenne({ title: 'Kalt duschen', unit: '' }, 0), 'Kalt duschen');
});
