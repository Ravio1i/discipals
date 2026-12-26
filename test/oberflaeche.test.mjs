import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lies = name => readFileSync(new URL(`../public/${name}`, import.meta.url), 'utf8');

// Die Abschnitte der Startseite hießen einmal wie Bausteine der App ("kreis"). Eine neue Regel für den Baustein hat dann
// die Startseite zerlegt. Deshalb tragen die Abschnitte eigene Namen, und kein Baustein darf so heißen.
test('Abschnitte der Startseite teilen ihre Klassen nicht mit Bausteinen der App', () => {
  const js = lies('app.js'), css = lies('app.css');
  const abschnitte = [...js.matchAll(/teil\('([^']+)'/g)].map(m => m[1]);
  assert.ok(abschnitte.length >= 4, 'Abschnitte der Startseite nicht gefunden');
  for (const name of abschnitte) {
    assert.match(name, /^lp-[a-z]+$/, `Abschnitt "${name}" braucht einen Namen mit lp- davor`);
    const sonst = [...js.matchAll(/(?:el|knopf)\('[a-z]+', '([^']*)'/g), ...js.matchAll(/knopf\('([^']*)'/g)].flatMap(m => m[1].split(/\s+/));
    assert.ok(!sonst.includes(name), `"${name}" wird auch als Baustein benutzt`);
  }
  // Und umgekehrt: Was in app.css mit lp- beginnt, gehört einem Abschnitt
  for (const m of css.matchAll(/\.(lp-[a-z]+)/g)) assert.ok(abschnitte.includes(m[1]), `Regel für unbekannten Abschnitt ${m[1]}`);
});
