import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MAX_STUPS } from '../src/push.js';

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
test('Admin machen fragt nach, beide Aktionen sind 44 px hoch mit 24 px Abstand', () => {
  const js = lies('app.js'), css = lies('app.css');
  assert.match(js, /reihe\.append\(sicher\(p\.admin \? 'Admin entziehen' : 'Zum Admin machen', p\.admin \? `\$\{p\.name\} die Admin-Rechte nehmen\?` : `\$\{p\.name\} wirklich zum Admin machen\?`/);
  assert.ok(!/knopf\('link', p\.admin \? 'Admin entziehen'/.test(js), 'kein Wechsel der Rechte mit einem Tipp');
  assert.match(css, /\.rechte\{[^}]*gap:4px 24px/); assert.match(css, /\.rechte \.link\{height:44px/);
});
test('vor der ersten Gruppe steht der eigene Name zum Ändern da, beim Beitreten und beim Anlegen', () => {
  const js = lies('app.js');
  assert.match(js, /const NAME_FRAGE = 'So sehen dich die anderen';/);
  assert.match(js, /const nameFeld = form => feld\(form, NAME_FRAGE, 'text', ich\?\.name \|\| ''/, 'vorbelegt mit dem Namen des Kontos');
  assert.match(js, /if \(echt && name && name !== ich\?\.name\) ich = await ruf\('PUT', '\/api\/me', \{ name \}\);/, 'gespeichert wird nur ein geänderter Name');
  assert.match(js, /const eigen = stand\.groups\.length \? null : nameFeld\(kasten\);/, 'beim ersten Beitreten');
  assert.match(js, /if \(eigen\) await merkeName\(eigen\.value\); await ruf\('POST', '\/api\/join'/, 'erst der Name, dann der Beitritt');
  assert.match(js, /const eigen = echt && !stand\.groups\.length \? nameFeld\(form\) : null;/, 'beim Anlegen der ersten Gruppe');
  assert.match(js, /if \(!stand\.groups\.length\) await merkeName\(e\.ich\);\n\s*const g = await ruf\('POST', '\/api\/groups'/);
});
test('das erste Foto je Gruppe sagt vorher, wer es sieht', () => {
  const js = lies('app.js');
  const auf = js.slice(js.indexOf('function fotoAuf('), js.indexOf('function fotoKnopf('));
  assert.match(auf, /if \(!echt \|\| !id \|\| fotoGesagt\(\)\.includes\(id\)\) return wahl\.click\(\);/, 'danach und für Gäste ohne Frage');
  assert.match(auf, /Alle in \$\{c\.group\.name\} sehen das Foto\. Mit „Rückgängig“ nimmst du es wieder weg\./);
  assert.match(auf, /localStorage\.setItem\(FOTO_GESAGT[^\n]*d\.close\(\); wahl\.click\(\);/, 'gemerkt je Gruppe, dann geht die Kamera auf');
  assert.ok(!/=> wahl\.click\(\)\);/.test(js.replace(auf, '')) && !/wahl \? wahl\.click\(\)/.test(js), 'kein Weg zur Kamera an der Frage vorbei');
});

test('Mitteilungen: drei Schalter im Profil, ein Hinweis auf Heute, ein Tipp führt zu Heute', () => {
  const js = lies('app.js'), sw = lies('sw.js');
  // Drei Arten, je ein Schalter, gespeichert am Konto
  assert.match(js, /const PUSH_ARTEN = \[\['checkin', [^\]]+\], \['tease', [^\]]+\], \['evening', [^\]]+\]\];/);
  assert.match(js, /ruf\('PUT', '\/api\/push\/settings', \{ \[art\]: ja \}\)/);
  const frage = js.slice(js.indexOf('function pushFrage('), js.indexOf('// Auf den Startbildschirm'));
  // Solange die Anfrage läuft, ist das Abhaken nur vorab zu sehen: hakt zählt sie, danach kommt das Angebot für den Startbildschirm
  const hake = js.slice(js.indexOf('let hakt = 0;'), js.indexOf('// Verkleinert das Bild'));
  assert.match(hake, /if \(echt\) hakt\+\+;\n  await tu\(\(\) => ruf\('PUT', [^\n]+\.finally\(\(\) => \{ hakt--; \}\)/);
  // Die drei Schalter gehören zum Konto: Sie hängen nicht daran, ob dieses Gerät Mitteilungen kann oder an hat
  const profil = js.slice(js.indexOf('async function erinnerungen()'), js.indexOf('// Solange bei dieser Person'));
  assert.match(profil, /const wahl = await ruf\('GET', '\/api\/push\/settings'\)/);
  assert.doesNotMatch(profil, /if \(!kannPush\(\)\) return/);
  assert.match(profil, /'Auf diesem Gerät'/); assert.match(profil, /'Auf allen Geräten'/);
  assert.match(frage, /'Einschalten'/); assert.match(frage, /'Später'/);
  // Die Frage des Systems löst allein pushAn aus, und das nur im Knopf
  assert.equal(frage.match(/pushAn\(\)/g).length, 1);
  assert.doesNotMatch(frage.slice(0, frage.indexOf("knopf('link', 'Einschalten'")), /requestPermission|pushAn\(/);
  assert.equal(js.match(/\.\.\.pushFrage\(cs\)/g).length, 2, 'über dem großen Ring und unter dem Tagesring');
  // Tipp auf die Mitteilung: offenes Fenster springt zu Heute, sonst geht eines dort auf
  assert.match(sw, /openWindow\('\/#heute'\)/);
  assert.match(js, /e\.data\?\.geh !== 'heute'\) return; e\.ports\[0\]\?\.postMessage\('da'\)/);
});

// Wer keine Erinnerungen an hat, soll es immer wieder hören
test('ohne Erinnerungen kommt der Hinweis auf Heute jeden Tag wieder, bis eine ankommt', () => {
  const js = lies('app.js'), fehlt = new Function(js.slice(js.indexOf('function erinnerungFehlt('), js.indexOf('const PUSH_TEXT')) + 'return erinnerungFehlt;')();
  const nie = { devices: 0, evening: true }, an = { devices: 1, evening: true };
  assert.equal(fehlt(nie, true, 'default', false), 'aus');
  assert.equal(fehlt(nie, true, 'granted', false), 'aus', 'erlaubt, aber abgeschaltet');
  assert.equal(fehlt(nie, true, 'denied', false), 'gesperrt');
  assert.equal(fehlt(nie, false, '', true), 'iphone', 'im Safari-Tab erst auf den Home-Bildschirm');
  assert.equal(fehlt(nie, false, '', false), null, 'dieser Browser kann es nicht, da hilft kein Hinweis');
  assert.equal(fehlt(an, true, 'default', false), null, 'ein anderes Gerät meldet schon');
  assert.equal(fehlt({ devices: 1, evening: false }, true, 'granted', false), 'schalter');
  assert.equal(fehlt(undefined, true, 'default', false), null, 'alte Kopie ohne Netz');
  // Weggetippt ist er nur für den Tag
  const tage = {}, bau = (heute, wer = 'a') => {
    const knoepfe = {}, k = () => ({ append() {}, setAttribute() {}, remove() {}, querySelectorAll: () => [] });
    const z = new Function('localStorage', 'ich', 'stand', 'kannPush', 'Notification', 'installWeg', 'navigator', 'el', 'knopf', 'Date', 'PUSH_TEXT', js.slice(js.indexOf("const PUSH_SPAETER"), js.indexOf('const PUSH_TEXT')) + js.slice(js.indexOf('const tagHier ='), js.indexOf('// Auf den Startbildschirm')) + 'return pushFrage;')(
      { getItem: x => tage[x] ?? null, setItem: (x, w) => { tage[x] = w; } }, { id: wer }, { reminders: nie }, () => true, { permission: 'default' }, () => 'sonst', {}, k, (_, t, __, tun) => { knoepfe[t] = tun; }, class { toLocaleDateString() { return heute; } }, {})([{}]);
    return { da: z.length, knoepfe };
  };
  const heute = bau('2026-12-31'); assert.equal(heute.da, 1);
  assert.equal(bau('2026-12-31').da, 1, 'ohne Antwort bleibt er');
  heute.knoepfe['Später'](); assert.equal(bau('2026-12-31').da, 0); assert.equal(bau('2026-12-31', 'b').da, 1, 'eine andere Person am selben Gerät sieht ihn'); assert.equal(bau('2027-01-01').da, 1);
});

test('eigene Erinnerung im Profil: ein bis drei Uhrzeiten, der Wechsel der Anzahl behält, was schon gewählt ist', () => {
  const js = lies('app.js'), { zeitenAuf, zeitenText, ZEITEN } = new Function(js.slice(js.indexOf('const ZEITEN ='), js.indexOf('function zeitenWahl(')) + 'return { zeitenAuf, zeitenText, ZEITEN };')();
  assert.deepEqual([ZEITEN[0], ZEITEN.at(-1)], [7, 21], 'nie in der Nachtruhe');
  assert.deepEqual(zeitenAuf([20], 2), [12, 20]); assert.deepEqual(zeitenAuf([20], 3), [8, 12, 20]);
  assert.deepEqual(zeitenAuf([8, 12], 3), [8, 12, 20]); assert.deepEqual(zeitenAuf([8, 12, 20], 1), [20]);
  assert.equal(zeitenText([20]), 'um 20 Uhr'); assert.equal(zeitenText([8, 12, 20]), 'um 8, 12 und 20 Uhr');
});

test('eigene Erinnerung im Profil: eine Uhrzeit ändern speichert sie, ohne Netz springt sie zurück, der Fokus bleibt da', async () => {
  const js = lies('app.js'), rufe = [], gesagt = [];
  let netz = true, fokus = null;
  const el = tag => {
    const e = { tag, dataset: {}, kinder: [], an: {}, setAttribute() {}, append(...k) { e.kinder.push(...k); }, replaceChildren(...k) { e.kinder = k; }, addEventListener(n, f) { e.an[n] = f; }, focus() { fokus = e; } };
    if (tag === 'select') Object.defineProperty(e, 'value', { get: () => e.neu ?? String(e.kinder.find(o => o.selected).value), set: w => { e.neu = w; } });
    const alle = () => e.kinder.flatMap(k => [k, ...k.alle()]);
    e.alle = alle; e.querySelectorAll = () => alle().filter(k => k.tag === 'select' || k.tag === 'button');
    e.querySelector = s => { const [, n, w] = s.match(/^\[data-(\w)="(\d+)"\]$/); return alle().find(k => String(k.dataset[n]) === w); };
    return e;
  };
  const knopf = (_, text, __, tun) => { const b = el('button'); b.tun = tun; return b; };
  const ruf = async (m, pfad, body) => { rufe.push([m, pfad, body]); if (!netz) throw new Error('Kein Netz.'); return { hours: body.hours }; };
  const z = new Function('el', 'knopf', 'ruf', 'merkeLage', js.slice(js.indexOf('const ZEITEN ='), js.indexOf('async function erinnerungen()')) + 'return zeitenWahl;')(el, knopf, ruf, () => {})([8, 12, 20], x => gesagt.push(x.message));
  const wahl = () => z.querySelectorAll().filter(k => k.tag === 'select'), stunden = () => wahl().map(s => +s.value);
  const stell = async (i, h) => { const s = wahl()[i]; s.value = String(h); await s.an.change(); };
  // 8 wird 15 und rutscht damit hinter die 12
  await stell(0, 15);
  assert.deepEqual(rufe, [['PUT', '/api/push/settings', { hours: [12, 15, 20] }]]);
  assert.deepEqual(stunden(), [12, 15, 20]); assert.equal(fokus, wahl()[1]);
  netz = false; await stell(1, 9);
  assert.deepEqual(stunden(), [12, 15, 20]); assert.equal(fokus, wahl()[1]); assert.equal(gesagt.at(-1), 'Kein Netz.');
  netz = true; await z.querySelector('[data-n="1"]').tun();
  assert.deepEqual(stunden(), [20]); assert.equal(fokus, z.querySelector('[data-n="1"]'));
});

test('Tipp auf die Mitteilung: ein Fenster, das nicht antwortet, wird zu Heute geschickt', async () => {
  const hoerer = {}, self = { addEventListener: (n, f) => { hoerer[n] = f; } };
  const lauf = async (fenster, antwortet) => {
    const log = [], f = fenster && {
      postMessage: (m, [port]) => { log.push(['sag', m.geh]); if (antwortet) port.postMessage('da'); },
      focus: async () => { log.push(['vor']); return f; }, navigate: async u => { log.push(['geh', u]); },
    };
    const clients = { matchAll: async () => f ? [f] : [], openWindow: async u => { log.push(['auf', u]); } };
    new Function('self', 'clients', 'caches', 'registration', 'location', 'skipWaiting', lies('sw.js'))(self, clients, {}, {}, {}, () => {});
    let fertig; hoerer.notificationclick({ notification: { close() {} }, waitUntil: p => { fertig = p; } });
    await fertig; return log;
  };
  assert.deepEqual(await lauf(false), [['auf', '/#heute']]);
  assert.deepEqual(await lauf(true, true), [['sag', 'heute'], ['vor']]);
  assert.deepEqual(await lauf(true, false), [['sag', 'heute'], ['vor'], ['geh', '/#heute']]);
});

test('ein Wort je Sache: Serie statt Streak, Anstupsen statt Necken', () => {
  const push = readFileSync(new URL('../src/push.js', import.meta.url), 'utf8');
  // Kommentare dürfen erklären, in den Texten der App steht nur das eine Wort
  for (const [name, text] of [['app.js', lies('app.js')], ['push.js', push]]) {
    const ohne = text.split('\n').map(z => z.replace(/\/\/ .*$/, '')).join('\n');
    assert.doesNotMatch(ohne, /Streak|Necken|geneckt|neckt\b/, name);
  }
  assert.match(lies('app.js'), /'Anstupsen erlaubt'/);
});

test('Konto löschen steht im Profil, braucht zwei Tipps und räumt danach das Gerät auf', () => {
  const js = lies('app.js'), teil = js.slice(js.indexOf('function frageKontoWeg('), js.indexOf('// Der Ring im Profil'));
  assert.match(js, /knopf\('link', 'Konto löschen', null, frageKontoWeg\)/, 'erster Tipp: öffnet nur den Dialog');
  assert.match(teil, /Das lässt sich nicht zurückholen\./);
  assert.match(teil, /knopf\('haken gefahr', 'Endgültig löschen'/, 'zweiter Tipp: löscht');
  assert.match(teil, /ja\.disabled = true; setTimeout\(\(\) => \{ ja\.disabled = false; \}, 700\);/, 'ein doppelter Tipp löscht nicht');
  assert.match(teil, /d\.querySelector\('\.tun'\)\.prepend\(ja\)/, 'der Knopf hängt im Dialog');
  // Sagt der Server nein (zum Beispiel: erst frisch anmelden), bleibt alles stehen und der Satz steht im Dialog
  assert.match(teil, /try \{ await ruf\('DELETE', '\/api\/me', \{ id: wer \}\); \} catch \(x\) \{ fehler\.textContent = x\.netz \? '[^']+' : x\.message; fehler\.hidden = false; ja\.disabled = false; return; \}\n\s+vergiss\(\); stand = null; ich = null;/);
});

// Das Raster im Profil bestand bei neuen Leuten fast nur aus grauen Punkten, als hätten sie Wochen verpasst
test('der Ring im Profil zeigt Neuen ihren Anfang und allen anderen die letzten 30 Tage', () => {
  const js = lies('app.js'), ringTage = new Function(js.slice(js.indexOf('const RING_TAGE'), js.indexOf('function profilRing(')) + 'return ringTage;')();
  const k = (da, mehr = 0, n = 100) => ({ days: Array.from({ length: n }, (_, i) => ({ count: da.includes(n - 1 - i) ? 1 : 0 })), total: da.length + mehr });
  const zahl = (r, art) => r.filter(x => x === art).length;
  assert.deepEqual(ringTage(k([0, 1, 2])).slice(0, 4), ['an', 'an', 'heute an', 'vor'], 'dritter Tag: drei am Anfang, der Rest kommt noch');
  assert.deepEqual(ringTage(k([1, 3])).slice(0, 5), ['an', 'aus', 'an', 'heute', 'vor'], 'ein Loch und heute noch offen');
  assert.deepEqual(ringTage(k([])).slice(0, 2), ['heute', 'vor'], 'noch nie abgehakt: heute steht am Anfang');
  // Genau 30 Tage füllen den Ring, danach wandert er mit
  assert.equal(ringTage(k([29]))[0], 'an'); assert.equal(ringTage(k([29]))[29], 'heute');
  const lang = ringTage(k([0, 30]));
  assert.equal(lang[29], 'heute an'); assert.equal(zahl(lang, 'aus'), 29); assert.equal(zahl(lang, 'vor'), 0);
  // Wer nach langer Pause zurückkommt, ist nicht neu, auch wenn die alten Einträge vor dem Kalender liegen
  assert.equal(zahl(ringTage(k([0], 5)), 'vor'), 0); assert.equal(zahl(ringTage(k([], 5)), 'vor'), 0);
  for (const r of [k([]), k([0]), k([0, 50])]) assert.equal(ringTage(r).length, 30);
});

test('Dialoge im Profil: späte Antworten öffnen nichts mehr und überschreiben nichts Neueres', () => {
  const js = lies('app.js'), nochHier = (l, wer) => new Function('location', 'stelle', js.slice(js.indexOf('const nochHier'), js.indexOf('// Erinnerungen: oben dieses')).replaceAll('ich?.id', 'stelle.id') + 'return nochHier();')(l, wer);
  const ort = { hash: '#profil' }, wer = { id: 'a' }, hier = nochHier(ort, wer);
  assert.equal(hier(), true);
  ort.hash = '#heute'; assert.equal(hier(), false, 'Seite gewechselt');
  ort.hash = '#profil'; wer.id = 'b'; assert.equal(hier(), false, 'andere Person');
  assert.match(js, /if \(hier\(\)\) blatt\('Erinnerungen'/); assert.match(js, /if \(hier\(\)\) blatt\('Anmeldung'/);
  assert.match(js, /if \(meiner !== lauf\) return;/);
  // Kam die Anmeldung beim Server nicht an, bleibt auch im Browser kein Abo, das wie „An“ aussieht
  assert.match(js, /catch \(x\) \{ if \(!schon\) await abo\.unsubscribe\(\)\.catch\(\(\) => \{\}\); throw x; \}/);
});

// Luka am iPhone: „Die Kreise sind alle zu groß.“ Am Handy sind sie kleiner, der Haken bleibt aber groß genug für den Daumen
test('am Handy sind alle Ringe kleiner, der Haken bleibt gut zu treffen', () => {
  const css = lies('app.css'), handy = css.slice(css.indexOf('@media (max-width:859px){'), css.indexOf('/* Bewegung nur, wenn sie erwünscht ist.'));
  const breite = regel => parseInt(handy.split(regel + '{width:')[1], 10);
  for (const ring of ['.ring:not(.mini):not(.schau)', '.ring.pring:not(.mini):not(.schau)']) assert.ok(breite(ring) <= 220, ring);
  assert.ok(breite('.abhak') >= 48, 'Haken');
  assert.match(css, /\n\.tagesring\{width:64px/, 'der Tagesring steht klein neben der Überschrift');
});

test('die Einladung zeigt Gruppe, Leute, Challenge und die Regel, ein alter Link sagt es', () => {
  const js = lies('app.js');
  const bild = js.slice(js.indexOf('function einladungBild('), js.indexOf('// Wer über einen Einladungslink kommt'));
  assert.match(js, /ruf\('POST', '\/api\/invite', \{ code \}\)/, 'die Vorschau kommt ohne Anmeldung, der Code steht nicht in der Adresse');
  assert.doesNotMatch(js, /\/api\/invite\/'/);
  assert.match(js, /e\.code === 'invite_not_found' \? \{ weg: true \} : null/, 'nur diese Antwort heißt abgelaufen');
  assert.match(js, /Date\.now\(\) - da\.um > SCHAU_MS/, 'beim nächsten Öffnen wird neu gefragt');
  assert.match(bild, /el\('div', 'name', v\.name\)/);
  assert.match(bild, /v\.members === 1 \? '1 Person' : `\$\{v\.members\} Leute`/);
  assert.match(bild, /`„\$\{c\.title\}“, Tag \$\{c\.day\} von \$\{c\.days\}`/);
  assert.match(bild, /'Jeden Tag ein Punkt, wer fehlt, hat eine Lücke\.'/);
  assert.match(bild, /r\.classList\.add\('mini'/, 'der Ring ist klein');
  assert.match(js, /v\?\.weg \? 'Dieser Einladungslink gilt nicht mehr\. Lass dir einen neuen schicken\.'/);
  assert.match(js, /if \(v\?\.weg\) \{ teile\.push\(kasten\); return void setze\(\.\.\.teile\); \}/, 'ohne Knopf zum Anmelden oder Beitreten');
  assert.match(lies('datenschutz/index.html'), /sieht schon vor der Anmeldung den Namen der Gruppe, die Zahl der Mitglieder und den Titel der laufenden Challenge, so wie die Gruppe beides geschrieben hat, aber nie, wer Mitglied ist/);
  // Die Vorschau läuft mit falschem Netz: Ein ersetzter Code gilt beim nächsten Öffnen sofort nicht mehr, auch im Zeitfenster
  const stueck = js.slice(js.indexOf('const schau = new Map()'), js.indexOf('function einladungBild('));
  const netz = { gilt: true, rufe: 0 }, wartet = [];
  const ruf = () => { netz.rufe++; const p = netz.gilt ? Promise.resolve({ name: 'Testgruppe', members: 2, challenge: null }) : Promise.reject(Object.assign(new Error('weg'), { code: 'invite_not_found' })); wartet.push(p.catch(() => {})); return p; };
  const { vorschau, schau } = new Function('ruf', 'location', 'zeige', stueck + '; return { vorschau, schau };')(ruf, { hash: '#join=abcd1234' }, () => {});
  const fertig = async () => { await Promise.all(wartet); await new Promise(r => setTimeout(r)); };
  return (async () => {
    assert.equal(vorschau('abcd1234'), null); await fertig();
    assert.equal(vorschau('abcd1234').name, 'Testgruppe');
    assert.equal(netz.rufe, 1, 'im Zeitfenster fragt ein neues Zeichnen nicht noch einmal');
    netz.gilt = false;
    assert.match(js, /addEventListener\('hashchange', \(\) => \{ zurueckText = ''; for \(const e of schau\.values\(\)\) e\.um = 0;/);
    for (const e of schau.values()) e.um = 0;
    assert.equal(vorschau('abcd1234').name, 'Testgruppe', 'bis die Antwort da ist, bleibt der alte Stand');
    await fertig();
    assert.deepEqual(vorschau('abcd1234'), { weg: true });
    assert.equal(netz.rufe, 2);
  })();
});

// Issue 56: Entwurf der neuen Challenge, Namen der Dialoge, Fenstertitel und Fokus
test('Der Entwurf einer neuen Challenge übersteht das Schließen, bis er angelegt oder verworfen ist', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  // Schließen merkt den Stand je Gruppe, gelesen aus den Feldern, aber nur für die leere „Neue Challenge“
  assert.match(app, /const merk = !bearb && !vorab, alt = merk \? entwuerfe\.get\(g\.id\) : null;/);
  assert.match(app, /d\.addEventListener\('close', \(\) => \{\n    if \(merk && !e\.fertig\) \{ if \(e\.schritt === 'eigen'\) e\.lies\?\.\(\); e\.lies = null; entwurfVoll\(e\) \? entwuerfe\.set\(g\.id, e\) : entwuerfe\.delete\(g\.id\); \}/);
  // Anlegen und Vorschlagen räumen ihn weg, bevor der Dialog schließt
  assert.equal(app.match(/\{ \.\.\.wasGenau\(\), \.\.\.wannGenau\(\) \}\); fertig\(\); merke\.clear\(\); d\.close\(\);/g).length, 2);
  // Verwerfen ist ein eigener Knopf am wiedergefundenen Entwurf
  assert.match(app, /'Dein Entwurf von vorhin\. '\); z\.append\(knopf\('link', 'Verwerfen', null, \(\) => \{ entwuerfe\.delete\(g\.id\)/);
  const voll = new Function('e', 'return ' + app.match(/const entwurfVoll = e => (.*);/)[1]);
  const leer = { schritt: 'eigen', eigen: { title: ' ', kind: 'streak', startAmount: '', unit: '', needsPhoto: false } };
  assert.equal(voll(leer), false);
  assert.equal(voll({ ...leer, eigen: { ...leer.eigen, title: 'Treppen' } }), true);
  assert.equal(voll({ ...leer, eigen: { ...leer.eigen, kind: 'anti' } }), true);
  assert.equal(voll({ ...leer, schritt: 'wann' }), true);
});

test('Jeder Dialog hat einen Namen, der Fenstertitel nennt die Seite, der Fokus geht nach dem Wechsel auf die Seite', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const auf = app.match(/.*d\.showModal\(\);/g);
  assert.equal(auf.length, 8);
  for (const z of auf) assert.ok(/benenne\(d\); d\.showModal\(\)/.test(z) || /document\.body\.append\(d\); d\.showModal\(\);/.test(z) && app.includes("h.id = 'blatt-titel'; d.setAttribute('aria-labelledby', h.id);"), z);
  assert.match(app, /d\.replaceChildren\(\.\.\.teile\);\n    benenne\(d\);/);
  const titel = new Function('name', 'return ' + app.match(/const seitenTitel = name => (.*);/)[1]);
  assert.equal(titel('Gruppen'), 'Gruppen · Discipals');
  assert.equal(titel(''), 'Discipals');
  assert.match(app, /TITEL = \{ heute: 'Heute', gruppen: 'Gruppen', inspiration: 'Inspiration', profil: 'Profil' \}/);
  assert.match(app, /bewege\(\); zeige\(\); if \(!document\.querySelector\('dialog\[open\]'\)\) seite\.focus\(\{ preventScroll: true \}\); \}\);/);
});

test('Die erste Challenge einer neuen Gruppe zeigt höchstens acht Ideen, der Knopf bleibt unten stehen', () => {
  const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), css = readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
  const sicht = new Function('IDEEN_ZUERST', 'return ' + app.match(/const ideenSicht = (.*);/)[1])(+app.match(/const IDEEN_ZUERST = (\d+);/)[1]);
  const pool = Array.from({ length: 30 }, (_, i) => ({ id: 'p' + i }));
  assert.equal(sicht(pool, null, false).length, 8);
  assert.deepEqual(sicht(pool, 'p20', false).map(p => p.id).slice(-2), ['p7', 'p20']);
  assert.equal(sicht(pool, null, true).length, 30);
  assert.match(app, /e\.mehrIdeen \? 'Weniger Ideen' : 'Mehr Ideen'/);
  assert.match(app, /male\(\); reihe\.classList\.add\('klebt'\);/);
  assert.match(css, /\.tun\.klebt\{position:sticky;bottom:calc\(76px \+ env\(safe-area-inset-bottom\)\)/);
});

// Die gewählte Gruppe stand nur im Speicher der Seite: Neuladen sprang zur ersten Gruppe, und die Einstellungen
// lagen am Handy hinter einem Tipp auf die schon gewählte Gruppe.
test('die gewählte Gruppe und ihre Einstellungen stehen in der Adresse', () => {
  const app = lies('app.js');
  const { gruppenOrt, gruppenHash } = new Function(`${app.slice(app.indexOf('const gruppenOrt'), app.indexOf('const aufGruppen'))}; return { gruppenOrt, gruppenHash };`)();
  assert.deepEqual(gruppenOrt('#gruppen'), { id: null, einst: false });
  assert.deepEqual(gruppenOrt('#gruppen/g_1-Ab'), { id: 'g_1-Ab', einst: false });
  assert.deepEqual(gruppenOrt('#gruppen/g1/einstellungen'), { id: 'g1', einst: true });
  for (const h of ['', '#heute', '#gruppen/', '#gruppen/einstellungen/x/y', '#gruppen/a b', '#gruppen/g1/anderes', '#gruppenx', '#gruppen/<img>']) assert.equal(gruppenOrt(h), null, h);
  assert.equal(gruppenHash('g1', false), '#gruppen/g1');
  assert.equal(gruppenHash('g1', true), '#gruppen/g1/einstellungen');
  assert.equal(gruppenHash(null, true), '#gruppen');
  for (const id of ['g1', 'a-b_C9']) for (const einst of [false, true]) assert.deepEqual(gruppenOrt(gruppenHash(id, einst)), { id, einst });
  // Nur eine Gruppe, in der man ist, wird gewählt, und nur nach einem Wechsel der Adresse
  assert.match(app, /if \(!liesOrt\) return; liesOrt = false;\n  const o = gruppenOrt\(location\.hash\), g = o\?\.id && stand\.groups\.find\(x => x\.id === o\.id\);/);
  // Unbekannte Gruppe in der Adresse: die erste zeigen, nicht die zuletzt gewählte
  assert.match(app, /if \(!g\) \{ if \(o\?\.id\) \{ gewaehlt = null; neuAuf = false; \} return; \}/);
  // Stift und Zurück lesen die neue Adresse auch dann, wenn die Seite vor dem hashchange neu zeichnet
  assert.match(app, /liesOrt = true; location\.hash = gruppenHash\(g\.id, true\)/);
  assert.match(app, /liesOrt = true; location\.hash = gruppenHash\(g\.id, false\)/);
  // Nur eigene Seitennamen, nie geerbte wie "constructor"
  assert.match(app, /Object\.keys\(SEITEN\)\.find\(k => '#' \+ k === location\.hash\) \|\| 'heute'/);
  assert.doesNotMatch(app, /SEITEN\[location\.hash/);
  assert.match(app, /addEventListener\('hashchange', \(\) => \{[^\n]*liesOrt = true; bewege\(\); zeige\(\);/);
  assert.match(app, /const name = aufGruppen\(\) \? 'gruppen' :/);
  // Die Adresse folgt der Seite ohne Schritt im Verlauf, in die Einstellungen führt ein echter Schritt
  assert.match(app, /history\.replaceState\(null, '', gruppenHash\(g\.id, z\.tab === 'leute'\)\)/);
  assert.match(app, /location\.hash = gruppenHash\(g\.id, true\)/);
  assert.match(app, /'‹ Zurück zur Gruppe', null, \(\) => \{ liesOrt = true; location\.hash = gruppenHash\(g\.id, false\); \}/);
});

test('der Stift zu den Einstellungen sitzt immer an der gewählten Gruppe', () => {
  const app = lies('app.js'), bau = app.slice(app.indexOf('for (const x of stand.groups) {'), app.indexOf("const plus = knopf('klein rand mitbild', 'Neue Gruppe'"));
  assert.doesNotMatch(app, /z\.stift/);
  assert.doesNotMatch(bau, /matchMedia/);
  assert.match(bau, /if \(hier\) \{[\s\S]*knopf\('rund flach stift', '', 'stift', optionen\)[\s\S]*bearbeiten: Leute und Einstellungen/);
});

test('Heute zeigt die Serienzahl des Servers und rechnet keine eigene', () => {
  const app = lies('app.js'), kern = readFileSync(new URL('../src/kern.js', import.meta.url), 'utf8');
  assert.match(app, /const streak = stand\.streak \|\| 0;/);
  assert.doesNotMatch(app, /Math\.max\(0, \.\.\.cs\.map\(c => c\.streak\)\)/);
  assert.equal(kern.split('gesamtSerie(').length - 1, 2, 'Heute und Kalender rufen dieselbe Rechnung');
});

test('Hell und Dunkel: ohne eigene Wahl gilt das Gerät, eine Wahl bleibt; das Manifest kennt Kurzwege', () => {
  const js = lies('app.js'), themaStart = new Function(js.slice(js.indexOf('const themaStart'), js.indexOf('{\n  let gemerkt = null;')) + 'return themaStart;')();
  assert.equal(themaStart(null, true), 'dunkel');
  assert.equal(themaStart(null, false), 'hell');
  assert.equal(themaStart('quatsch', true), 'dunkel');
  for (const g of [true, false]) { assert.equal(themaStart('hell', g), 'hell'); assert.equal(themaStart('dunkel', g), 'dunkel'); }
  // Schaltet das Gerät später um, folgt die App nur, solange niemand gewählt hat
  assert.match(js, /geraet\?\.addEventListener\?\.\('change', e => \{ if \(gemerkt !== 'dunkel' && gemerkt !== 'hell'\) thema\(themaStart\(null, e\.matches\)\); \}\);/);
  assert.match(js, /thema\(wahl\); gemerkt = wahl;/);
  const m = JSON.parse(lies('manifest.webmanifest'));
  assert.deepEqual(m.shortcuts.map(s => s.url), ['/#heute', '/#gruppen']);
  for (const s of m.shortcuts) assert.ok(s.name);
});

test('App-Icon: PNG in 180, 192 und 512, eines maskierbar, und jede genannte Datei liegt da (Issue 57)', () => {
  const m = JSON.parse(lies('manifest.webmanifest')), png = name => readFileSync(new URL(`../public/${name}`, import.meta.url));
  // Breite und Höhe stehen im Kopf jeder PNG-Datei
  const mass = name => { const b = png(name); assert.equal(b.subarray(1, 4).toString(), 'PNG', name); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
  for (const i of m.icons.filter(i => i.type === 'image/png')) assert.deepEqual(mass(i.src.slice(1)), i.sizes.split('x').map(Number), i.src);
  assert.deepEqual(m.icons.filter(i => i.purpose === 'maskable').map(i => i.sizes), ['512x512']);
  assert.ok(m.icons.some(i => i.sizes === '192x192') && m.icons.some(i => i.sizes === '512x512' && i.purpose === 'any'));
  // iOS nimmt für den Startbildschirm kein SVG
  assert.match(lies('index.html'), /<link rel="apple-touch-icon" href="\/icon-180\.png">/);
  assert.deepEqual(mass('icon-180.png'), [180, 180]);
  // Das Zeichen: neun Punkte, einer davon ein gestricheltes Loch
  const svg = lies('icon.svg');
  assert.equal(svg.split('<circle').length - 1, 9);
  assert.equal(svg.split('stroke-dasharray').length - 1, 1);
});

// Zugesagt in der Prüfung von #78: ausOrt läuft hier wirklich, mit einer gestellten Adresse und zwei Gruppen
test('die Adresse wählt die Gruppe: bekannte bleibt, unbekannte führt zur ersten, ohne Wechsel der Adresse führt die Seite', () => {
  const app = lies('app.js'), stueck = app.slice(app.indexOf('const gruppenOrt'), app.indexOf('// Gruppen: oben wechseln'));
  const lauf = new Function('location', 'stand', 'zustand', `let gewaehlt = 'alt', neuAuf = true; ${stueck}
    return { geh: hash => { location.hash = hash; liesOrt = true; ausOrt(); return { gewaehlt, neuAuf }; }, nochmal: () => { ausOrt(); return gewaehlt; }, setz: id => { gewaehlt = id; } };`);
  const ort = { hash: '' }, zustand = {}, { geh, nochmal, setz } = lauf(ort, { groups: [{ id: 'g1' }, { id: 'g2' }] }, zustand);
  assert.deepEqual(geh('#gruppen/g2'), { gewaehlt: 'g2', neuAuf: false });
  assert.equal(zustand.g2.tab, 'runde');
  assert.equal(geh('#gruppen/g2/einstellungen').gewaehlt, 'g2'); assert.equal(zustand.g2.tab, 'leute');
  assert.equal(geh('#gruppen/g2').gewaehlt, 'g2'); assert.equal(zustand.g2.tab, 'runde', 'Zurück verlässt die Einstellungen');
  // Unbekannte Gruppe: nichts gewählt, die Seite zeigt dann die erste
  assert.deepEqual(geh('#gruppen/fremd'), { gewaehlt: null, neuAuf: false });
  assert.ok(!('fremd' in zustand));
  // Ohne Gruppe in der Adresse bleibt die Wahl der Seite stehen
  setz('g1'); assert.equal(geh('#gruppen').gewaehlt, 'g1'); assert.equal(geh('#heute').gewaehlt, 'g1');
  // Nur ein Wechsel der Adresse liest sie: Danach führt die Seite
  geh('#gruppen/g2'); setz('g1'); assert.equal(nochmal(), 'g1');
});

// Kein Hinweis und keine Zeile führten auf den Startbildschirm, obwohl Erinnerungen am iPhone erst von dort gehen (#57, #67)
test('Startbildschirm: Karte erst nach dem ersten Abhaken, einmal, nie installiert, und eine Zeile im Profil', () => {
  const js = lies('app.js'), css = lies('app.css');
  const { installZeigen, installWeg, INSTALL_TEXT } = new Function(js.slice(js.indexOf('const installZeigen'), js.indexOf('let installFrage')) + 'return { installZeigen, installWeg, INSTALL_TEXT };')();
  assert.equal(installZeigen(false, false, true), true);
  assert.equal(installZeigen(false, false, false), false, 'nicht vor dem ersten Erfolg');
  assert.equal(installZeigen(false, true, true), false, 'geschlossen bleibt geschlossen');
  assert.equal(installZeigen(true, false, true), false, 'nicht in der installierten App');
  const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', android = 'Mozilla/5.0 (Linux; Android 15)';
  assert.equal(installWeg(true, android, 5), 'frage');
  assert.equal(installWeg(false, iphone, 5), 'iphone');
  assert.equal(installWeg(false, mac, 5), 'iphone', 'das iPad gibt sich als Mac aus');
  assert.equal(installWeg(false, mac, 0), 'sonst');
  assert.equal(installWeg(false, android, 5), 'sonst');
  for (const t of Object.values(INSTALL_TEXT)) { assert.equal(t.length, 3); for (const s of t) assert.doesNotMatch(s, /[–—]/); }
  assert.match(INSTALL_TEXT.iphone.join(' '), /Teilen.*Home-Bildschirm/);
  const karte = js.slice(js.indexOf('function installKarte('), js.indexOf('// Anmeldewege im Profil'));
  // Nur angemeldet, nur bestätigt abgehakt, und nie neben der Frage nach den Mitteilungen
  assert.match(karte, /if \(!ich \|\| hakt \|\| !installZeigen\(installiert\(\), zu, cs\.some\(c => c\.done && !c\.waiting\)\) \|\| pushFrage\(cs\)\.length\) return \[\];/);
  assert.match(karte, /let zu = true;\n  try \{ zu = !!localStorage\.getItem\(INSTALL_ZU\); \} catch/, 'ohne Speicher keine Karte');
  assert.match(karte, /'So geht es', null, \(\) => \{ schliess\(\); installieren\(\); \}\), knopf\('link', 'Nicht jetzt', null, schliess\)/, 'beide Knöpfe schließen für immer');
  assert.match(karte, /const schliess = \(\) => \{ try \{ localStorage\.setItem\(INSTALL_ZU, '1'\); \} catch \(_\) \{\} z\.remove\(\); \};/);
  assert.match(karte, /'Leg es auf den Startbildschirm\./);
  assert.equal(js.match(/\.\.\.installKarte\(cs\)/g).length, 2, 'unter dem großen Ring und unter dem Tagesring');
  assert.match(js, /if \(!hakt && !meldung && !document\.querySelector\('\.pushfrage'\) && installKarte\(stand\.challenges\)\.length\) zeige\(\);/);
  // An der Tür und auf der Besucherseite steht nichts davon
  for (const [von, bis] of [['function willkommen()', '// Impressum und Datenschutz sind'], ['async function anmelden()', '// Rechts oben: angemeldet']]) assert.doesNotMatch(js.slice(js.indexOf(von), js.indexOf(bis)), /install/i);
  // Die Frage des Browsers kommt nur nach einem Tipp
  assert.match(js, /addEventListener\('beforeinstallprompt', e => \{ e\.preventDefault\(\); installFrage = e; \}\);/);
  assert.equal(js.match(/\.prompt\(\)/g).length, 1);
  assert.match(js, /if \(!installiert\(\)\) liste\.append\(pzeile\('Als App installieren', installieren\)\);/);
  assert.match(js, /const installiert = \(\) => matchMedia\('\(display-mode: standalone\)'\)\.matches \|\| navigator\.standalone === true;/);
  // Das Zeichen im Kopf hat wie das Icon ein Loch
  assert.match(css, /\.vier i:last-child\{background:none;border:1\.5px dashed var\(--s3\)\}/);
});

test('Text-Pflicht: Schalter neben dem fürs Foto, und jeder Weg zum Abhaken fragt vorher nach dem Text', () => {
  const js = lies('app.js');
  assert.match(js, /schalter\('Braucht ein Foto', x\.needsPhoto\), \[tl, braucht\] = schalter\('Braucht einen Text', x\.needsText\)/);
  assert.equal(js.match(/needsText: x\.needsText/g).length, 2, 'Anlegen, Vorschlagen und Bearbeiten senden den Schalter');
  // Direkt abhaken nur das Lassen und der Kommentar danach, sonst immer über abhaken()
  const direkt = js.split('\n').filter(z => /\bhakeAb\(/.test(z));
  assert.equal(direkt.length, 3, direkt.join('\n'));
  assert.equal(js.match(/=> fotoAuf\(/g), null);
});

test('Ziel einer Challenge: „10.000“ heißt zehntausend und nicht zehn', () => {
  const js = lies('app.js'), ganzeZahl = new Function(`${js.match(/^const ganzeZahl = .*$/m)[0]} return ganzeZahl;`)();
  for (const t of ['10000', '10.000', '10,000', '10 000', ' 10.000 ', 10000]) assert.equal(ganzeZahl(t), 10000, String(t));
  assert.equal(ganzeZahl('1.000.000'), 1000000);
  for (const t of ['', null, '1.5', '10.00', '1.0000', '-5', '1e4', 'viele']) assert.ok(Number.isNaN(ganzeZahl(t)), String(t));
  // Ein Zahlenfeld des Browsers liest „10.000“ als 10
  assert.doesNotMatch(js, /type: 'number'/);
  assert.match(js, /startAmount: x\.ziel === 'ohne' \? '' : ganzeZahl\(menge\.value\)/);
  assert.match(js, /step: x\.ziel === 'mehr' \? ganzeZahl\(schritt\.value\)/);
});

test('Antwortet nicht unser Server, steht die Nummer des Fehlers dabei', async () => {
  const js = lies('app.js'), ruf = antwort => new Function('fetch', `${js.slice(js.indexOf('async function ruf('), js.indexOf('// Der letzte Stand bleibt als Kopie'))} return ruf;`)(async () => antwort);
  await assert.rejects(ruf(new Response('<html>', { status: 502 }))('POST', '/x', {}), e => e.message === 'Das hat nicht geklappt (Fehler 502).' && e.status === 502);
  await assert.rejects(ruf(Response.json({ error: { code: 'c', message: 'Unser Satz.' } }, { status: 409 }))('POST', '/x', {}), e => e.message === 'Unser Satz.' && e.code === 'c');
});

test('Anstupsen: Bausteine und Smileys landen sauber im Text und passen immer hinein', () => {
  const js = lies('app.js'), teil = js.slice(js.indexOf('const BAUSTEINE ='), js.indexOf('// Anstupsen: Wer selbst'));
  const { setzeEin, nimmRaus, BAUSTEINE, BAUSTEINE_ANTI, SMILEYS, STUPS_MAX } = new Function(teil + 'return { setzeEin, nimmRaus, BAUSTEINE, BAUSTEINE_ANTI, SMILEYS, STUPS_MAX };')();
  assert.equal(STUPS_MAX, MAX_STUPS, 'App und Server haben dieselbe Grenze');
  assert.deepEqual(setzeEin('', 0, 0, '💪'), { text: '💪', stelle: 2 });
  assert.equal(setzeEin('Wo bleibst du?', 14, 14, '👀').text, 'Wo bleibst du? 👀');
  assert.equal(setzeEin('Hallo 👀', 8, 8, '💪').text, 'Hallo 👀💪');
  assert.equal(setzeEin('Hallo du', 5, 5, '💪').text, 'Hallo 💪 du');
  assert.equal(setzeEin('Hallo du', 6, 8, 'Test').text, 'Hallo Test');
  assert.deepEqual(setzeEin('x'.repeat(119), 119, 119, '💪'), { text: 'x'.repeat(119), stelle: 119 }, 'was nicht passt, wird nicht halb eingefügt');
  assert.equal(nimmRaus('Na? Wo bleibst du? 💪', 'Wo bleibst du?'), 'Na? 💪');
  for (const t of [...BAUSTEINE, ...BAUSTEINE_ANTI]) { assert.ok(t.length <= STUPS_MAX); assert.doesNotMatch(t, /[—–]/); }
  assert.equal(new Set(SMILEYS).size, 14);
  // Ein abgelehnter Stups gilt nicht als angekommen, sonst glaubt man, der Text sei da
  assert.doesNotMatch(js, /x\.status !== 429/);
});

test('Gruppe: Alle Challenges eines Zeitraums stehen untereinander, ohne Umschalten', () => {
  const app = lies('app.js'), stueck = app.slice(app.indexOf('const FOLGE = ['), app.indexOf('// Die Runde der Gruppe: ein Zeitraum'));
  // Gerade so viel Seite, wie die Funktion braucht
  const el = (tag, klasse = '', text = '') => ({ tag, klasse, textContent: text, dataset: {}, kinder: [], attr: {}, append(...k) { this.kinder.push(...k); }, setAttribute(n, w) { this.attr[n] = w; }, querySelector: () => null, classList: { add() {} } });
  const alle = new Function('stand', 'el', 'farbe', 'gross', 'ring', 'kurz', 'spanne', 'mz', 'cstift', 'knopf', 'mitName', 'frageLoeschen', `${stueck} return alleChallenges;`)(
    { challenges: [{ id: 'l1' }, { id: 'l2' }] }, el, () => 'f1', c => [el('div', 'gross ' + c.id)], () => el('div'), t => t, (a, b) => `${a} bis ${b}`, (n, e, v) => `${n} ${n === 1 ? e : v}`, () => el('button', 'stift'), (k, t) => el('button', k, t), b => b, () => {});
  const c = (id, state) => ({ id, state, title: id, days: 31, startDay: 'a', endDay: 'b', mine: '' }), r = (...challenges) => ({ start: 'a', end: 'b', can: { edit: true }, challenges });
  const kommend = alle({}, r(c('k1', 'upcoming'), c('k2', 'upcoming')));
  assert.deepEqual(kommend.map(x => x.attr['aria-label']), ['k1', 'k2'], 'beide zugleich');
  assert.ok(kommend.every(x => x.klasse.startsWith('rkarte') && x.kinder.some(k => k.klasse === 'stift')));
  // Was läuft, steht vorn und behält seine Reihenfolge
  const gemischt = alle({}, r(c('v', 'done'), c('l1', 'running'), c('k', 'upcoming'), c('l2', 'running')));
  assert.deepEqual(gemischt.map(x => x.dataset.challenge), ['l1', 'l2', 'k', 'v']);
  assert.ok(gemischt.slice(0, 2).every(x => /\bdicht\b/.test(x.klasse) && x.kinder[0].klasse.startsWith('gross')), 'jede laufende mit Ring');
  assert.doesNotMatch(alle({}, r(c('l1', 'running')))[0].klasse, /dicht/, 'eine allein bekommt die große Bühne');
  assert.doesNotMatch(app, /role', 'tab/);
});

test('Kommentar: Das Feld jeder Challenge ist unverwechselbar, Getipptes wandert nicht in eine andere', () => {
  const app = lies('app.js'), el = tag => ({ tagName: tag.toUpperCase(), attr: {}, setAttribute(n, w) { this.attr[n] = w; }, getAttribute(n) { return this.attr[n] ?? null; }, kinder: [], append(...k) { this.kinder.push(...k); }, addEventListener(_, f) { this.senden = f; }, reportValidity: () => true });
  const gesendet = [], { kommentar, merkmal } = new Function('el', 'hakeAb', `let schreibt; ${app.slice(app.indexOf('function kommentar(c)'), app.indexOf('// Jede Challenge hat ihre Farbe (Klassen'))} ${app.match(/^const merkmal = .*$/m)[0]} return { kommentar, merkmal };`)(el, (c, text) => gesendet.push([c.id, text]));
  const c = (id, note) => ({ id, members: [{ me: true, note }] }), a = kommentar(c('a', 'von A')), b = kommentar(c('b', 'von B'));
  // setze() findet Felder über merkmal() wieder: gleich für dieselbe Challenge, verschieden für jede andere
  assert.notEqual(merkmal(a.kinder[0]), merkmal(b.kinder[0]));
  assert.equal(merkmal(a.kinder[0]), merkmal(kommentar(c('a', 'neu')).kinder[0]));
  b.senden({ preventDefault() {} });
  assert.deepEqual(gesendet, [['b', 'von B']]);
});

// Issue 58: Heute zeigt pro Challenge ein Brett mit den letzten sieben Tagen aller Leute
const brettTeile = () => {
  const app = lies('app.js'), el = (tag, klasse = '', text = '') => ({ tag, klasse, textContent: text, kinder: [], attr: {}, style: { setProperty() {} }, append(...k) { this.kinder.push(...k); }, setAttribute(n, w) { this.attr[n] = w; } });
  const code = app.slice(app.indexOf('function tagesstand('), app.indexOf('// Von Heute in die Gruppe')) + app.match(/^const tagArt = .*$/m)[0] + '\n' + app.match(/^const tagPlus = .*$/m)[0] + '\n' + app.slice(app.indexOf('const WOCHENTAG = '), app.indexOf('// Eine Challenge als Karte')) + app.match(/^const rang = .*$/m)[0];
  return new Function('el', `${code}; return { tagesstand, brettTage, brettLeute, brett, rang };`)(el);
};
const leute = (...l) => l.map(([name, days, done, slip]) => ({ name, days, done: !!done, slip: !!slip, me: name === 'Test' }));
test('Brett: sieben Tage bis zum gemeldeten Tag, erst ich, dann wer fehlt, mit den richtigen Wochentagen', () => {
  const { brett, brettTage, brettLeute } = brettTeile();
  // 1. November 2026 ist ein Sonntag, die Challenge begann am 20. Oktober: über Monatsende und Zeitumstellung (25. Oktober)
  const c = { day: 13, days: 31, reportDay: '2026-11-01', members: leute(['Alma', '1111111111111', 1], ['Bo', '1111111101110', 0], ['Test', '----111111x10', 0]) };
  assert.deepEqual(brettTage(c), [6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(brettLeute(c).map(p => p.name), ['Test', 'Bo', 'Alma']);
  const [kopf, ich, bo, alma] = brett(c).kinder;
  assert.deepEqual(kopf.kinder.slice(1).map(k => k.textContent), ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
  assert.deepEqual(ich.kinder.slice(1).map(k => k.klasse), ['p an', 'p an', 'p an', 'p an', 'p riss', 'p an', 'p heute']);
  assert.equal(bo.kinder[3].klasse, 'p aus', 'verpasst ist hohl'); assert.equal(alma.kinder[7].klasse, 'p heute an');
  assert.equal(ich.attr['aria-label'], 'Du: Mo geschafft, Di geschafft, Mi geschafft, Do geschafft, Fr Ausnahme, Sa geschafft, So noch offen');
  // Am dritten Tag gibt es davor nichts zu zeigen
  assert.deepEqual(brettTage({ day: 3 }), [null, null, null, null, 0, 1, 2]);
  // Etwas nachgetragen oder später dazugekommen
  assert.equal(brett({ day: 2, reportDay: '2026-11-02', members: leute(['Test', '-0', 0]) }).kinder[1].kinder[6].klasse, 'p vor');
});
test('Brett: große Gruppen zeigen sechs Leute und sagen, wie viele fehlen', () => {
  const { brett } = brettTeile(), viele = leute(...Array.from({ length: 9 }, (_, i) => [i === 8 ? 'Test' : 'P' + i, '1', 1]));
  const b = brett({ day: 1, reportDay: '2026-11-01', members: viele });
  assert.equal(b.kinder.length, 8); assert.equal(b.kinder[1].kinder[0].textContent, 'Du'); assert.equal(b.kinder.at(-1).textContent, 'und 3 weitere');
});
test('Heute sagt in einer Zeile, was offen ist, und stellt Offenes nach vorn', () => {
  const { tagesstand, rang } = brettTeile(), c = (done, ...m) => ({ done, members: leute(...m) });
  const offen = c(false, ['Test', '0', 0], ['Bo', '0', 0]), fertig = c(true, ['Test', '1', 1], ['Bo', '0', 0]), alle = c(true, ['Test', '1', 1], ['Bo', '1', 1]), wartet = { ...c(true, ['Test', '', 0]), waiting: true };
  assert.equal(tagesstand([offen, offen, alle]), 'Noch 2 offen');
  assert.equal(tagesstand([fertig, alle, wartet]), 'Du bist fertig');
  assert.equal(tagesstand([alle, wartet]), 'Alle sind fertig');
  assert.equal(tagesstand([c(true, ['Test', '1', 1])]), 'Du bist fertig', 'allein gibt es kein alle');
  assert.equal(tagesstand([wartet]), 'Heute ist nichts offen');
  const anti = { ...offen, kind: 'anti' };
  assert.deepEqual([wartet, fertig, offen, anti].sort((a, b) => rang(a) - rang(b)), [anti, offen, fertig, wartet]);
});
test('Bretter lassen sich einklappen: gemerkt je Challenge, auch ohne Speicher, und der Stand bleibt sichtbar', () => {
  const app = lies('app.js'), code = app.slice(app.indexOf("const BRETT_ZU = "), app.indexOf('// Eine Challenge als Karte'));
  const lauf = localStorage => new Function('localStorage', 'knopf', 'zeige', 'brett', `${code}; return brettTeil;`)(localStorage,
    (klasse, text, bild, tun) => ({ textContent: text, tun, attr: {}, setAttribute(n, w) { this.attr[n] = w; } }), () => {}, () => 'BRETT');
  const c = id => ({ id, title: 'Lesen', members: leute(['Test', '1', 1], ['Bo', '0', 0]) }), wert = {}, speicher = { getItem: k => wert[k] ?? null, setItem: (k, w) => { wert[k] = w; } };
  const teil = lauf(speicher), [b, brett] = teil(c('a'));
  assert.equal(brett, 'BRETT', 'von Anfang an offen'); assert.equal(b.textContent, '1 von 2 fertig'); assert.equal(b.attr['aria-expanded'], 'true');
  b.tun();
  assert.equal(teil(c('a')).length, 1); assert.equal(teil(c('a'))[0].textContent, '1 von 2 fertig'); assert.equal(teil(c('a'))[0].attr['aria-expanded'], 'false');
  assert.equal(teil(c('b')).length, 2, 'die anderen bleiben offen');
  assert.equal(lauf(speicher)(c('a')).length, 1, 'gilt auch nach dem Neuladen');
  teil(c('a'))[0].tun(); assert.equal(teil(c('a')).length, 2); assert.equal(lauf(speicher)(c('a')).length, 2);
  assert.equal(lauf({ getItem: () => '{kaputt' })(c('a')).length, 2);
  const gesperrt = lauf({ getItem() { throw new Error(); }, setItem() { throw new Error(); } }); gesperrt(c('a'))[0].tun(); assert.equal(gesperrt(c('a')).length, 1);
});
test('Karte auf Heute: haben alle gemeldet, bekommt sie ihre Farbe, auch mit eigener Ausnahme', () => {
  const app = lies('app.js'), ausdruck = app.match(/li = el\('li', (`czeile .*)\);$/m)[1], alleFertig = app.match(/^const alleFertig = .*$/m)[0];
  const klasse = c => new Function('c', 'ich', 'farbe', `${alleFertig}; return ${ausdruck};`)(c, c.members.find(p => p.me), () => 'f0');
  const c = (...m) => ({ done: true, members: leute(...m) });
  assert.equal(klasse(c(['Test', 'x', 1, 1], ['Bo', '1', 1])), 'czeile f0 riss alle');
  assert.equal(klasse(c(['Test', 'x', 1, 1], ['Bo', '0', 0])), 'czeile f0 riss');
  assert.equal(klasse(c(['Test', '1', 1], ['Bo', '1', 1])), 'czeile f0 alle');
  assert.equal(klasse({ ...c(['Test', '1', 1], ['Bo', '1', 1]), waiting: true }), 'czeile f0 wartet');
});
test('kein Text der App spricht mehr von Löchern', () => {
  const texte = lies('app.js').split('\n').map(z => z.replace(/^\s*\/\/.*$/, '')).join('\n');
  assert.doesNotMatch(texte, /\bL(?:och|öcher)\b/);
});
