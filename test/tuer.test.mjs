// Die Tür: Wege für neue Leute zuerst, ein Wort für den Passkey, der Code geht von selbst ab
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const stueck = (von, bis) => app.slice(app.indexOf(von), app.indexOf(bis));
const { tuerWege, ziffern } = new Function(`${stueck('const ziffern =', 'async function passkeyAnmelden')}; return { tuerWege, ziffern };`)();
const tuer = stueck('function anmeldung() {', '// Erinnerungen: Web Push.');

test('Reihenfolge: Apple, Google, E-Mail, der Passkey klein darunter', () => {
  assert.deepEqual(tuerWege({ google: true, apple: true }, true, false), { gross: ['apple', 'google', 'email'], klein: ['passkey'] });
  assert.deepEqual(tuerWege({ google: true }, false, false), { gross: ['google', 'email'], klein: [] });
  assert.deepEqual(tuerWege(null, true, false), { gross: ['email'], klein: ['passkey'] });
});

test('Kennt das Gerät einen Passkey, steht er groß vorn und nicht doppelt da', () => {
  assert.deepEqual(tuerWege({ apple: true }, true, true), { gross: ['passkey', 'apple', 'email'], klein: [] });
  assert.deepEqual(tuerWege({ apple: true }, false, true), { gross: ['apple', 'email'], klein: [] }, 'ohne Passkeys im Browser nie');
});

test('Vom Code zählen nur sechs Ziffern', () => {
  assert.equal(ziffern('123 456'), '123456'); assert.equal(ziffern('12-34-56 '), '123456'); assert.equal(ziffern('12345'), '12345'); assert.equal(ziffern('1234567'), '123456');
});

test('Das Gerät merkt sich den Passkey nach Anmelden und Einrichten und vergisst ihn beim Löschen', () => {
  assert.match(stueck('async function passkeyAnmelden', 'async function passkeyAnlegen'), /passkey\/login'[^\n]*\n\s*merkePasskey\(true\)/);
  assert.match(stueck('async function passkeyAnlegen', 'let mailAuf'), /'\/api\/passkeys'[^\n]*\n\s*merkePasskey\(true\)/);
  assert.match(app, /ruf\('DELETE', '\/api\/passkeys'\); merkePasskey\(false\)/);
  assert.match(app, /vergiss\(\); stand = null; ich = null; merkePasskey\(false\)/, 'Konto gelöscht');
});

test('Die Tür: erst Knöpfe, dann das Feld mit Fokus, der Code geht mit der sechsten Ziffer ab', () => {
  assert.match(tuer, /if \(!vorgang && !mailAuf && !nurMail\) \{[\s\S]*?return form;\n  \}/, 'erster Schritt ohne Feld');
  assert.match(tuer, /feld\.autocomplete = 'one-time-code'/); assert.match(tuer, /feld\.inputMode = 'numeric'/);
  assert.match(tuer, /feld\.autocomplete = 'email'; feld\.autocapitalize = 'none'; feld\.spellcheck = false; feld\.enterKeyHint = 'send'/);
  assert.match(tuer, /if \(vorgang \|\| mailAuf\) setTimeout\(\(\) => \{ if \(feld\.isConnected\) feld\.focus\(\); \}, 0\)/);
  assert.match(tuer, /if \(vorgang\) feld\.addEventListener\('input', \(\) => \{ if \(ziffern\(feld\.value\)\.length === 6\) ab\(\); \}\)/);
  assert.match(tuer, /if \(laeuft\) return; laeuft = true/, 'nie zweimal zugleich');
  assert.match(tuer, /gesendet = ziffern\(feld\.value\); await ruf\('POST', '\/api\/auth\/email\/verify', \{ challenge: vorgang\.challenge, code: gesendet \}\)/);
  assert.match(tuer, /if \(neu\.length === 6 && neu !== gesendet\) ab\(\);/, 'ein verbesserter Code geht einmal nach, derselbe falsche nie');
  assert.match(tuer, /if \(x\.name !== 'NotAllowedError'\) sag\(x\.message\)/, 'Abbruch ohne Meldung');
});

test('Apple, Google und E-Mail tragen ihr Zeichen, für Vorlesehilfen unsichtbar', () => {
  const zeichen = new Function(`${stueck('const ZEICHEN =', 'let mailAuf')}; return ZEICHEN;`)();
  assert.deepEqual(Object.keys(zeichen), ['apple', 'google', 'email']);
  for (const svg of Object.values(zeichen)) assert.match(svg, /^<svg [^>]*aria-hidden="true">.*<\/svg>$/);
  for (const farbe of ['#EA4335', '#4285F4', '#FBBC05', '#34A853']) assert.ok(zeichen.google.includes(farbe), farbe);
  assert.match(tuer, /k\.innerHTML = ZEICHEN\[name\]; k\.append\(/);
});

test('Ohne Apple und Google steht das Feld gleich da, ein bekannter Passkey groß darüber', () => {
  assert.match(tuer, /nurMail = !gross\.some\(n => n === 'apple' \|\| n === 'google'\)/);
  assert.match(tuer, /if \(nurMail && !vorgang && gross\.includes\('passkey'\)\) form\.append\(knopf\('haken breit weg1', 'Mit Passkey anmelden'/);
});

test('Ein eingefügter Code mit Strichen passt ins Feld, und unterwegs führt kein Link aus dem Schritt', () => {
  assert.match(tuer, /feld\.maxLength = 12/);
  assert.match(tuer, /'Andere Adresse', null, \(\) => \{ if \(laeuft\) return;/);
  assert.match(tuer, /'Zurück', null, \(\) => \{ if \(laeuft\) return;/);
  // Auch über „Zurück zur Startseite“ darf eine späte Antwort keinen neueren Vorgang ersetzen
  assert.match(tuer, /antwort = await ruf\('POST', '\/api\/auth\/email\/start'[^\n]*\n[^\n]*\n\s*if \(!form\.isConnected\) return;\n\s*mailAdresse = adresse; vorgang = \{ email: adresse, \.\.\.antwort \};/);
});

test('Ein Wort: Passkey, an der Tür und im Profil', () => {
  assert.ok(!/Mit Fingerabdruck|'Fingerabdruck oder Gesicht/.test(app));
  assert.match(app, /'Mit Passkey anmelden'/); assert.match(app, /reihe\('Passkey', pk\.passkeys/);
});

test('Die Datenschutzerklärung nennt, was sich das Gerät zum Passkey merkt', () => {
  assert.match(readFileSync(new URL('../public/datenschutz/index.html', import.meta.url), 'utf8'), /auf diesem Gerät schon mit einem Passkey angemeldet/);
});

// Die Tür in einem kleinen Nachbau der Seite: zwei Formulare nacheinander, die Antworten kommen verkehrt herum
test('Eine späte Antwort für eine verlassene Adresse ersetzt den neueren Vorgang nicht', async () => {
  const gebaut = [], offen = [];
  const el = () => { const e = { isConnected: true, an: {}, setAttribute() {}, append() {}, focus() {}, addEventListener(n, f) { this.an[n] = f; } }; gebaut.push(e); return e; };
  const ruf = (methode, pfad, body) => new Promise(fertig => offen.push({ body, fertig }));
  const seite = new Function('el', 'ruf', `
    let vorgang = null, wege = null, stand = null, mailAuf = true, mailAdresse = '', gezeigt = 0;
    const knopf = (klasse, text, bild, tun) => ({ text, tun }), zeige = () => { gezeigt++; }, lade = async () => {}, rueckkehr = () => '';
    const kannPasskey = () => false, kenntPasskey = () => false, location = { hash: '' }, setTimeout = () => {};
    ${stueck('const ziffern =', 'async function passkeyAnmelden')}
    ${tuer}
    return { anmeldung, stand: () => ({ vorgang, mailAdresse, gezeigt }) };`)(el, ruf);
  // Je Formular legt die Tür zuerst das Formular und dann das Feld an
  const neu = () => { const ab = gebaut.length, form = seite.anmeldung(); return { form, feld: gebaut[ab + 1] }; };
  const sende = (f, adresse) => { f.feld.value = adresse; f.form.an.submit({ preventDefault() {} }); };
  const erstes = neu(); sende(erstes, 'a@example.com');
  // „Zurück zur Startseite“ und wieder zur Anmeldung: Das erste Formular ist weg, ein neues steht da
  erstes.form.isConnected = false;
  const zweites = neu(); sende(zweites, 'b@example.com');
  assert.deepEqual(offen.map(r => r.body.email), ['a@example.com', 'b@example.com']);
  offen[1].fertig({ challenge: 'B' }); await new Promise(setImmediate);
  offen[0].fertig({ challenge: 'A' }); await new Promise(setImmediate);
  assert.deepEqual(seite.stand(), { vorgang: { email: 'b@example.com', challenge: 'B' }, mailAdresse: 'b@example.com', gezeigt: 1 });
});
