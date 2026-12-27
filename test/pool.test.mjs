import test from 'node:test';
import assert from 'node:assert/strict';
import { POOL, THEMEN } from '../src/pool.js';
import { nenne } from '../src/tage.js';
import { neueDb, person } from './d1.mjs';
import { neueGruppe, starteChallenge } from '../src/kern.js';

test('die Sammlung ist groß, breit gemischt und jede Challenge hat ein Thema und ein Bild', () => {
  assert.ok(POOL.length >= 60, String(POOL.length));
  assert.equal(new Set(POOL.map(p => p.id)).size, POOL.length);
  assert.equal(new Set(POOL.map(p => p.title.toLowerCase())).size, POOL.length);
  const themen = new Set(THEMEN.map(t => t.id));
  for (const t of THEMEN) assert.ok(POOL.filter(p => p.topic === t.id).length >= 5, t.id);
  for (const p of POOL) {
    assert.match(p.id, /^[a-z0-9-]{2,30}$/, p.id);
    assert.ok(themen.has(p.topic), p.id);
    assert.ok(p.icon && p.icon.length <= 12, p.id);
    assert.ok(p.title.length >= 3 && p.title.length <= 40, p.id);
    assert.ok(p.unit.length <= 20, p.id);
  }
});

test('die Vorgaben passen zur Wahl „nur abhaken, feste Zahl, jeden Tag mehr“ und bleiben über einen Monat machbar', () => {
  for (const p of POOL) {
    assert.ok(Number.isInteger(p.startAmount) && p.startAmount >= 0 && Number.isInteger(p.step) && p.step >= 0, p.id);
    // Ohne Zahl gibt es keine Steigerung und keine Einheit, mit Zahl nennt der Text die Challenge
    if (!p.startAmount) assert.deepEqual([p.step, p.unit], [0, ''], p.id);
    else assert.ok(nenne(p, p.startAmount).toLowerCase().includes(p.title.toLowerCase().replace(/^[\d.]+ /, '').split(' ')[0]), p.id);
    // Etwas lassen hat nie eine Zahl oder ein Foto und gehört zum Verzicht
    if (p.kind === 'anti') assert.deepEqual([p.startAmount, p.needsPhoto, p.topic], [0, false, 'verzicht'], p.id);
    else assert.notEqual(p.topic, 'verzicht', p.id);
    // Am letzten Tag höchstens das Vierzigfache des ersten und nie mehr als eine Stunde oder 300 Wiederholungen
    const ende = p.startAmount + 30 * p.step;
    if (p.step) assert.ok(ende <= 40 * p.startAmount && ende <= 300, `${p.id}: ${ende}`);
    if (p.unit === 'Minuten') assert.ok(ende <= 60, p.id);
  }
});

test('jede Challenge der Sammlung lässt sich anlegen', async () => {
  const db = neueDb(), jetzt = Date.parse('2026-12-27T10:00:00+01:00');
  await person(db, 'lio', 'Lio');
  const g = await neueGruppe(db, 'lio', { name: 'Runde' }, jetzt);
  for (const p of POOL) {
    const c = await starteChallenge(db, 'lio', g.id, { template: p.id, period: 1 }, jetzt);
    assert.deepEqual([c.title, c.kind, c.startAmount], [p.title, p.kind || 'streak', p.startAmount], p.id);
  }
});
