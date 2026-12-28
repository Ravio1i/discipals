import test from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { angaben, fertig } from '../deploy/rechtliches.mjs';

const wurzel = join(import.meta.dirname, '..');
const lies = name => readFileSync(join(wurzel, name), 'utf8');
// Erfundene Angaben, niemand heißt oder wohnt so
const ERFUNDEN = 'Test Person\nBeispielweg 1\n00000 Musterort\npost@example.com';

test('Impressum und Datenschutz stehen im Repo nur mit Platzhaltern für Name, Anschrift und Adresse', () => {
  const i = lies('public/impressum/index.html'), d = lies('public/datenschutz/index.html');
  for (const feld of ['NAME', 'STRASSE', 'ORT', 'MAIL']) for (const s of [i, d]) assert.ok(s.includes(`{{${feld}}}`), feld);
  for (const s of [i, d]) {
    assert.doesNotMatch(s, /mailto:(?!\{\{MAIL\}\})|[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'keine echte Adresse im Repo');
    assert.doesNotMatch(s, /<script|style=|\son[a-z]+=/, 'ohne Skript und ohne Stil im Text, sonst sperrt die CSP');
    assert.doesNotMatch(s, /[–—]/);
  }
  assert.match(i, /§ 5 DDG/);
});

test('die Datenschutzerklärung nennt jeden Dienst, den der Code anspricht, und die Fristen aus dem Code', async () => {
  const d = lies('public/datenschutz/index.html');
  const fremd = new Set();
  for (const name of readdirSync(join(wurzel, 'src'))) for (const m of lies(`src/${name}`).matchAll(/https:\/\/([a-z0-9.-]+)/g)) fremd.add(m[1]);
  // Ganze Namen, nicht nur ihr Ende: Ein neuer Host fällt hier auf und muss zugeordnet werden
  const BEKANNT = { 'api.scaleway.com': 'Scaleway', 'accounts.google.com': 'Google', 'oauth2.googleapis.com': 'Google', 'www.googleapis.com': 'Google', 'appleid.apple.com': 'Apple', 'discipals.app': null };
  const dienst = host => host in BEKANNT ? BEKANNT[host] : host;
  const dienste = [...new Set([...fremd].map(dienst).filter(Boolean))];
  assert.deepEqual(dienste.sort(), ['Apple', 'Google', 'Scaleway'], 'Ein neuer Dienst im Code gehört in public/datenschutz/index.html und in diese Liste');
  for (const name of [...dienste, 'Cloudflare', 'Mozilla', 'Microsoft', 'mailbox.org']) assert.ok(d.includes(name), name);
  const { SITZUNG_TAGE, CODE_MINUTEN } = await import('../src/anmeldung.js');
  assert.ok(d.includes(`bis zu ${SITZUNG_TAGE} Tage angemeldet`));
  assert.ok(d.includes(`Der Code gilt ${CODE_MINUTEN} Minuten`));
  assert.match(d, /Konto löschen/);
  assert.match(d, /höchstens 30 Tagen/);
});

test('Startseite, Anmeldeseite und Profil führen zu Impressum und Datenschutz, auch ohne Netz bleibt die App die App', () => {
  const js = lies('public/app.js');
  assert.match(js, /\['Impressum', '\/impressum\/'\], \['Datenschutz', '\/datenschutz\/'\]/);
  assert.match(js, /los\('Anmelden und mitmachen'\), rechtliches\(\)\)/);
  assert.match(js, /schmal\.append\(anmeldung\(\), zurueck, rechtliches\(\)\)/);
  assert.match(js.slice(js.indexOf('async function profil()')), /unten = rechtliches\(\);[\s\S]*?rechts\.append\(liste, unten\)/);
  for (const seite of ['impressum', 'datenschutz']) {
    const s = lies(`public/${seite}/index.html`);
    assert.match(s, /href="\/impressum\/"/); assert.match(s, /href="\/datenschutz\/"/); assert.match(s, /<a class="logo" href="\/">/);
  }
});

test('der Deploy setzt die Angaben ein, maskiert sie und bricht ab, wenn etwas fehlt', () => {
  const ordner = mkdtempSync(join(tmpdir(), 'recht-'));
  cpSync(join(wurzel, 'public'), ordner, { recursive: true });
  fertig(ordner, ERFUNDEN);
  for (const seite of ['impressum', 'datenschutz']) {
    const s = readFileSync(join(ordner, seite, 'index.html'), 'utf8');
    assert.ok(!s.includes('{{'));
    assert.ok(s.includes('Test Person') && s.includes('Beispielweg 1') && s.includes('00000 Musterort') && s.includes('mailto:post@example.com'));
  }
  assert.equal(readFileSync(join(ordner, 'index.html'), 'utf8'), lies('public/index.html'), 'die App selbst bleibt unberührt');
  assert.equal(angaben('A & B <Test>\nBeispielweg 1\n00000 Musterort\npost@example.com').NAME, 'A &#38; B &#60;Test&#62;');
  for (const kaputt of [undefined, '', 'Test Person\nBeispielweg 1\n00000 Musterort', 'Test\nBeispielweg 1\n00000 Musterort\npost@example.com', 'Test Person\nBeispielweg 1\nMusterort\npost@example.com', 'Test Person\nBeispielweg 1\n00000 Musterort\nkeine Adresse']) {
    assert.throws(() => angaben(kaputt), e => !/Musterort|Beispielweg|example\.com/.test(e.message), 'die Meldung nennt keinen Wert');
  }
  const leer = mkdtempSync(join(tmpdir(), 'recht-'));
  writeFileSync(join(leer, 'index.html'), '<p>nichts</p>');
  assert.throws(() => fertig(leer, ERFUNDEN), /nicht gefunden/);
  writeFileSync(join(ordner, 'impressum', 'index.html'), '{{NAME}} {{FALSCH}}');
  assert.throws(() => fertig(ordner, ERFUNDEN), /Unbekannter Platzhalter/);
});

test('der Deploy füllt die Seiten nach den Tests aus, bekommt das Secret gereicht und prüft die laufende Fassung', () => {
  const wf = n => lies(`.github/workflows/${n}`);
  const d = wf('_deploy.yml');
  assert.ok(d.indexOf('run: npm test') < d.indexOf('node deploy/rechtliches.mjs public') && d.indexOf('node deploy/rechtliches.mjs public') < d.indexOf('wrangler deploy --env'));
  assert.match(d, /name: Impressum und Datenschutz ausfüllen\n        env:\n          IMPRESSUM: \$\{\{ secrets\.IMPRESSUM \}\}/);
  for (const n of ['deploy.yml', 'release.yml']) assert.match(wf(n), /^      IMPRESSUM: \$\{\{ secrets\.IMPRESSUM \}\}$/m, n);
  assert.match(lies('deploy/smoke-test.sh'), /for check in start stand recht daten;/);
});
