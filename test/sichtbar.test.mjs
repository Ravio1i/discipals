// Löcher ohne Farbe erkennbar, Leiste und Blätter am kleinen Handy, gesperrte Knöpfe lesbar
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../public/app.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const regel = wahl => { const i = css.indexOf(`\n${wahl}{`); assert.ok(i >= 0, wahl); return css.slice(i + wahl.length + 2, css.indexOf('}', i)); };
const werte = wahl => Object.fromEntries([...regel(wahl).matchAll(/(--[a-z0-9]+):([^;]+)/g)].map(m => [m[1], m[2]]));
const hell = werte(':root'), dunkel = { ...hell, ...werte('[data-thema=dunkel]') };
// Kontrast nach WCAG 2
const lang = h => h.length === 4 ? '#' + [...h.slice(1)].map(z => z + z).join('') : h;
const lum = h0 => { const h = lang(h0); const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const kontrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
// Farbton in Grad
const ton = h => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255), max = Math.max(r, g, b), d = max - Math.min(r, g, b); const t = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; return (t * 60 + 360) % 360; };

test('Ein Loch ist hohl und gestrichelt, gefüllt heißt abgehakt', () => {
  for (const wahl of ['.seg.aus', '.p.aus']) { assert.match(regel(wahl), /background:transparent/); assert.match(regel(wahl), /dashed var\(--strich\)/); }
  assert.match(regel('.seg.an'), /background:var\(--akz\)/); assert.match(regel('.p.an'), /background:var\(--akz\)/);
  assert.match(regel('.funkel .loch'), /dashed/);
});

test('Jede Challenge behält hell und dunkel denselben Farbton', () => {
  const heller = { 0: hell['--akz'] }, dunkler = {};
  for (let f = 1; f <= 5; f++) heller[f] = werte(`.f${f}`)['--akz'];
  for (let f = 0; f <= 5; f++) dunkler[f] = werte(`[data-thema=dunkel] .f${f}`)['--akz'];
  for (let f = 0; f <= 5; f++) { const d = Math.abs(ton(heller[f]) - ton(dunkler[f])); assert.ok(Math.min(d, 360 - d) < 25, `f${f}: ${heller[f]} und ${dunkler[f]}`); }
});

test('Die Leiste ist nie breiter als das Fenster', () => {
  assert.match(css, /\n\.nav\{max-width:calc\(100vw - 12px\)\}/);
  assert.match(css, /\n\.nav a\{padding:0 clamp\(8px,3\.4vw,14px\);[^}]*min-width:0/);
});

test('Knöpfe im Blatt behalten ihre Höhe, ein Tipp daneben schließt es', () => {
  const blatt = css.slice(css.indexOf('\n.frage{border-radius:20px'));
  for (const m of blatt.matchAll(/\.frage[^{]*(?:chip|haken|leicht|link)[^{]*\{[^}]*?(?:min-)?height:(\d+)px/g)) if (!/svg/.test(m[0])) assert.ok(+m[1] >= 44, m[0]);
  const { nebenBlatt } = new Function(`${app.slice(app.indexOf('const nebenBlatt'), app.indexOf('if (typeof document'))}; return { nebenBlatt };`)();
  const r = { left: 0, right: 320, top: 200, bottom: 600 };
  assert.equal(nebenBlatt(r, 100, 100), true); assert.equal(nebenBlatt(r, 100, 300), false);
  assert.match(app, /d instanceof HTMLDialogElement && d\.classList\.contains\('frage'\) && nebenBlatt\([^)]*\)[^)]*\)\) d\.close\(\)/);
});

test('Gesperrte Knöpfe werden nicht blasser, ihr Text hält 4,5 zu 1', () => {
  assert.match(regel('button:disabled'), /opacity:1/);
  for (const m of css.matchAll(/\n([^{\n]*:disabled)\{([^}]*)\}/g)) if (!/rund\.flach/.test(m[1])) assert.ok(!/opacity:\.\d/.test(m[2]), m[1]);
  assert.match(regel('.haken:disabled'), /background:var\(--aus\);color:var\(--leise\)/);
  for (const f of [hell, dunkel]) for (const grund of ['--aus', '--bg', '--fl']) assert.ok(kontrast(f['--leise'], f[grund]) >= 4.5, `${f['--leise']} auf ${f[grund]}`);
});

test('Zähler stehen in festen Ziffernbreiten', () => {
  assert.match(css, /\n\.zahl,\.tzahl,\.zeit\{font-variant-numeric:tabular-nums\}/);
});
