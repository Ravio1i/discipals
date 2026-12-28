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

// Ohne Netz neu geöffnet landeten Angemeldete auf der Besucherseite, ein Tipp zeigte "Failed to fetch" und der vorab
// gezeigte Stand blieb falsch stehen. Nach einem Foto lasen Angemeldete "Fotos gehen erst mit Anmeldung." (#51)
test('ohne Netz bleibt der letzte Stand stehen, nur ein 401 macht zum Gast', () => {
  const js = lies('app.js'), css = lies('app.css');
  const ruf = js.slice(js.indexOf('async function ruf('), js.indexOf('async function lade('));
  assert.match(ruf, /catch \(_\) \{ throw Object\.assign\(new Error\([^\n]*Kein Netz\. Nichts wurde geändert\.[^\n]*netz: true/, 'fetch ohne Netz wird ein deutscher Satz');
  const lade = js.slice(js.indexOf('async function lade('), js.indexOf('const merke'));
  assert.match(lade, /if \(e\.status === 401\) \{[^\n]*echt = false[^\n]*vergiss\(\); return; \}/, 'nur 401 macht zum Gast und löscht die Kopie');
  assert.ok(!/!stand \|\| e\.status === 401/.test(js), 'ein Netzfehler beim Start macht nicht mehr zum Gast');
  assert.match(lade, /localStorage\.setItem\(KOPIE/, 'der letzte Stand wird gemerkt');
  assert.match(lade, /const k = stand \? null : kopie\(\);\n\s*if \(k\) \{[^\n]*echt = true; ohneNetz = k\.um/, 'ohne Netz kommt die Kopie mit ihrer Zeit');
  assert.match(js, /vergiss\(\); stand = null; ich = null;/, 'Abmelden löscht die Kopie');
  assert.match(js, /Kein Netz\. Stand von \$\{wann\(ohneNetz\)\}\./); assert.match(js, /'Nochmal versuchen'/);
  assert.match(js, /addEventListener\('online', \(\) => \{ if \(ohneNetz\) lade\(\)\.then\(zeige\); \}\)/, 'kommt das Netz zurück, lädt die App neu');
  assert.match(css, /\.netz\[hidden\]\{display:none\}/, 'die Zeile ist ohne Ausfall wirklich weg');
});
test('ein Tipp ohne Netz nimmt den vorab gezeigten Stand zurück, die Foto-Meldung sehen nur Gäste', () => {
  const js = lies('app.js');
  const tu = js.slice(js.indexOf('async function tu('), js.indexOf('let frisch'));
  assert.match(tu, /const davor = echt \? structuredClone\(stand\) : null;/);
  assert.match(tu, /catch \(e\) \{ meldung = e\.message; if \(echt\) \{ stand = davor; frisch = null; await lade\(\); \} \}/);
  assert.match(js, /if \(!echt\) meldung = 'Fotos gehen erst mit Anmeldung\.'/);
  assert.match(js, /Kein Netz\. Das Foto wurde nicht gesendet\./);
});
