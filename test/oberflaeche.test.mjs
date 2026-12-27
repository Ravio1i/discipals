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

// Luka fand am Mac den Weg zum Löschen nicht, er lag nur hinter dem Stift der Gruppe. Ein Mülleimer an der Challenge wirkte fehl am Platz.
// Jetzt sitzt ein Stift am Namen der Challenge, er öffnet die Maske zum Bearbeiten, und Löschen steht dort unten.
test('der Stift an der Challenge ist nur mit dem Recht da und führt über Bearbeiten zum Löschen', () => {
  const js = lies('app.js'), css = lies('app.css');
  const stellen = js.split('\n').filter(z => z.includes('cstift(g, c)') && !z.startsWith('function'));
  assert.equal(stellen.length, 2, 'Stift an der laufenden und an der kommenden Challenge');
  for (const z of stellen) assert.match(z, /r\.can\.edit/, 'nur für die, die bearbeiten dürfen');
  const bau = js.slice(js.indexOf('function cstift('), js.indexOf('function frageLoeschen('));
  assert.match(bau, /neueChallenge\(g, null, null, null, c\)/); assert.match(bau, /aria-label/);
  assert.match(js, /bearb \? knopf\('leicht', [^\n]*frageLoeschen\(bearb\)/, 'Löschen steht im Dialog');
  assert.match(js, /ruf\('PUT', `\/api\/challenges\/\$\{bearb\.id\}`/, 'Speichern ändert die Challenge');
  assert.ok(!js.includes("'rund flach tonne'") && !css.includes('.rund.flach.tonne'), 'der Mülleimer an der Bühne ist weg');
  assert.match(css, /\.cname \.cstift\{[^}]*position:absolute/, 'der Stift hängt am Namen');
});
