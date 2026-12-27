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

// Luka fand am Mac den Weg zum Löschen nicht, er lag nur hinter dem Stift der Gruppe. Er gehört an die Challenge selbst,
// führt über die Rückfrage (Einträge behalten oder nicht) und ist nur da, wenn man die Gruppe bearbeiten darf.
test('Beenden und Löschen liegt an der gezeigten Challenge, nur mit dem Recht dazu', () => {
  const js = lies('app.js'), css = lies('app.css');
  const zeile = js.split('\n').find(z => z.includes("knopf('rund flach tonne'"));
  assert.ok(zeile, 'Knopf an der Challenge fehlt');
  assert.match(zeile, /if \(r\.can\.edit\)/, 'nur für die, die bearbeiten dürfen');
  assert.match(zeile, /frageLoeschen\(c\)/, 'führt über die Rückfrage');
  assert.match(zeile, /aria-label/, 'braucht einen Namen für Vorleseprogramme');
  assert.match(js, /BILD = \{[^\n]*tonne:/, 'Bild für den Knopf fehlt');
  assert.match(css, /\.rund\.flach\.tonne\{[^}]*position:absolute/, 'sitzt in der Ecke der Bühne');
});
