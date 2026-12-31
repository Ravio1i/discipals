// Kein Build: der Browser lädt diese Datei direkt.
const LEER = { groups: [], open: 0, challenges: [] };
const FARBEN = ['#CFC4FF', '#FFD9A8', '#BFEFDD', '#FFC9DE', '#C5E1FF'];
const BILD = { tonne: '<path d="M4 6h12M8 6V4h4v2M5.500 6l.800 10h7.400l.800-10M8.500 9v4M11.500 9v4"/>', stift: '<path d="M4 16l1-4 8.500-8.500 3 3L8 15z"/>', kreuz: '<path d="M5 5l10 10M15 5L5 15"/>', haken: '<path d="M4 10.5l4 4L16 6"/>', plus: '<path d="M10 4v12M4 10h12"/>', foto: '<path d="M3 7.5h2.600l1.300-2h6.200l1.300 2H17v8.500H3z"/><circle cx="10" cy="11.5" r="2.800"/>', wort: '<path d="M3.500 4.500h13v9h-8l-5 3.500z"/>', funke: '<path d="M10 3l1.600 4.400L16 9l-4.400 1.600L10 15l-1.600-4.400L4 9l4.400-1.600z"/>', daumen: '<path d="M7 9l3-5.500c1.200 0 2 .900 1.800 2.100L11.300 8H15c.900 0 1.500.800 1.300 1.700l-1 4.600c-.200.700-.800 1.200-1.500 1.200H7z"/><path d="M4 9h3v6.500H4z"/>' };
const seite = document.getElementById('seite'), konto = document.getElementById('konto');
const zustand = {};
let gewaehlt = null, ich = null, stand = null, echt = false, pool = [], themen = [], meldung = '', vorgang = null, wege = null;

// Hell oder dunkel: Die Wahl bleibt auf dem Gerät gespeichert. Ist der Speicher gesperrt, gilt sie bis zum Schließen.
function thema(wahl) {
  document.documentElement.dataset.thema = wahl;
  document.querySelector('meta[name=theme-color]').content = wahl === 'dunkel' ? '#14111F' : '#F7F6FB';
}
// Ohne eigene Wahl folgt die App dem Gerät, auch wenn es später umschaltet. Wer einmal gewählt hat, behält seine Wahl.
const themaStart = (gemerkt, geraetDunkel) => gemerkt === 'dunkel' || gemerkt === 'hell' ? gemerkt : geraetDunkel ? 'dunkel' : 'hell';
{
  let gemerkt = null;
  try { gemerkt = localStorage.getItem('thema'); } catch (_) {}
  const geraet = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  thema(themaStart(gemerkt, !!geraet?.matches));
  geraet?.addEventListener?.('change', e => { if (gemerkt !== 'dunkel' && gemerkt !== 'hell') thema(themaStart(null, e.matches)); });
  document.getElementById('thema').addEventListener('click', () => {
    const wahl = document.documentElement.dataset.thema === 'dunkel' ? 'hell' : 'dunkel';
    thema(wahl); gemerkt = wahl;
    try { localStorage.setItem('thema', wahl); } catch (_) {}
  });
}

// Baut ein Element. Texte gehen immer über textContent, nie als HTML.
function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}
function knopf(klasse, text, bild, tun) {
  const b = el('button', klasse);
  if (bild) b.innerHTML = `<svg aria-hidden="true" viewBox="0 0 20 20">${BILD[bild]}</svg>`;
  b.append(text); b.type = 'button'; b.addEventListener('click', tun);
  return b;
}
// Jeder Dialog trägt den Namen seiner ersten Überschrift (Issue 56), sonst liest ein Screenreader nur „Dialog“ vor.
// Zeichnet ein Dialog sich neu, ruft er das wieder auf
let dialogNr = 0;
function benenne(d) {
  const h = d.querySelector('h2, .satz');
  if (!h) return d.removeAttribute('aria-labelledby');
  h.id = h.id || 'dialog-titel-' + ++dialogNr;
  d.setAttribute('aria-labelledby', h.id);
}
// Ein Blatt schließt auch mit einem Tipp neben das Blatt, wie mit „Abbrechen“. Der Tipp zählt nur außerhalb seiner Fläche
const nebenBlatt = (r, x, y) => x < r.left || x > r.right || y < r.top || y > r.bottom;
if (typeof document !== 'undefined') document.addEventListener('click', e => {
  const d = e.target;
  if (d instanceof HTMLDialogElement && d.classList.contains('frage') && nebenBlatt(d.getBoundingClientRect(), e.clientX, e.clientY)) d.close();
});
const uhr = t => typeof t === 'number' ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : t || '';

async function ruf(methode, pfad, body) {
  let r;
  // Ohne Netz wirft fetch einen englischen Satz des Browsers. Hier steht stattdessen, was Sache ist.
  try { r = await fetch(pfad, { method: methode, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch (_) { throw Object.assign(new Error(methode === 'GET' ? 'Kein Netz.' : 'Kein Netz. Nichts wurde geändert.'), { netz: true }); }
  const o = await r.json().catch(() => ({}));
  // Unser Server sagt immer, was los ist. Fehlt der Satz, kam die Antwort von woanders. Dann hilft die Nummer beim Suchen.
  if (!r.ok) throw Object.assign(new Error(o.error?.message || `Das hat nicht geklappt (Fehler ${r.status}).`), { status: r.status, code: o.error?.code });
  return o;
}
// Der letzte Stand bleibt als Kopie auf dem Gerät, damit die App ohne Netz nicht wie abgemeldet aussieht.
// Abmelden und ein Nein des Servers (401) löschen die Kopie.
const KOPIE = 'stand';
let geladen = 0, ohneNetz = 0;
function vergiss() { try { localStorage.removeItem(KOPIE); } catch (_) {} }
function kopie() {
  try { const k = JSON.parse(localStorage.getItem(KOPIE)); return k && k.stand && Array.isArray(k.stand.challenges) && typeof k.um === 'number' ? k : null; } catch (_) { return null; }
}
async function lade() {
  // Was sich nie ändert (Pool, eigener Name), wird nur einmal geholt, und alles gleichzeitig statt nacheinander
  try {
    const [s, p, i] = await Promise.all([ruf('GET', '/api/today'), pool.length ? null : ruf('GET', '/api/pool').catch(() => null), ich ? null : ruf('GET', '/api/me').catch(() => null)]);
    stand = s; echt = true; geladen = Date.now(); ohneNetz = 0; if (p) { pool = p.pool; themen = p.topics || []; } if (s.me || i) ich = s.me || i;
    try { localStorage.setItem(KOPIE, JSON.stringify({ um: geladen, stand, ich })); } catch (_) {}
  } catch (e) {
    // Nur ein Nein des Servers macht zum Gast. Fehlt bloß das Netz, bleibt der letzte Stand stehen.
    if (e.status === 401) { stand = structuredClone(LEER); echt = false; ich = null; ohneNetz = 0; vergiss(); return; }
    if (stand && echt) { ohneNetz = geladen || ohneNetz || Date.now(); return; }
    const k = stand ? null : kopie();
    if (k) { stand = k.stand; ich = k.ich || null; echt = true; ohneNetz = k.um; }
    else if (!stand) { stand = structuredClone(LEER); echt = false; ich = null; }
  }
}
// Schon Geladenes wird sofort gezeigt. Ist es älter als ein paar Sekunden, kommt dahinter der neue Stand, und nur wenn er anders ist, baut sich die Seite neu.
const merke = new Map();
async function hol(pfad) {
  const da = merke.get(pfad);
  if (!da) { const wert = await ruf('GET', pfad); merke.set(pfad, { wert, um: Date.now() }); return wert; }
  if (Date.now() - da.um > 15000 && !da.laeuft) {
    da.laeuft = true;
    ruf('GET', pfad).then(wert => { const anders = JSON.stringify(wert) !== JSON.stringify(da.wert); merke.set(pfad, { wert, um: Date.now() }); if (anders) zeige(); }).catch(() => { da.laeuft = false; da.um = Date.now(); });
  }
  return da.wert;
}
const veraltet = () => { for (const e of merke.values()) e.um = 0; };
// Führt eine Änderung aus. Mit probe steht das Ergebnis sofort da, die Anfrage läuft dahinter; geht sie schief, kommt der echte Stand zurück.
async function tu(aendern, probe) {
  meldung = '';
  // Verglichen wird ohne Uhrzeiten und ohne Reihenfolge: Rutscht Erledigtes beim Server nur nach hinten, bleibt die Seite stehen
  const bild = () => JSON.stringify({ ...stand, challenges: [...stand.challenges].sort((a, b) => a.id < b.id ? -1 : 1) }, (k, v) => k === 'at' ? undefined : v);
  let vorab = null;
  // Schlägt die Anfrage fehl und auch das Nachladen, muss der vorab gezeigte Stand wieder weg
  const davor = echt ? structuredClone(stand) : null;
  if (echt && probe) { probe(); vorab = bild(); zeige(); }
  try { if (echt) { await aendern(); veraltet(); await lade(); } else probe?.(); }
  catch (e) { meldung = e.message; if (echt) { stand = davor; frisch = null; await lade(); } }
  // Stimmt der echte Stand mit dem überein, was schon zu sehen ist, bleibt die Seite stehen
  if (vorab === null || meldung || bild() !== vorab) zeige();
}
let frisch = null;
const letzter = (p, z) => { if (p.days) p.days = p.days.slice(0, -1) + z; };
// Was gerade zu sehen ist, kann aus einem älteren Stand stammen. Geändert wird deshalb immer die Challenge im aktuellen Stand.
const aktuell = c => stand.challenges.find(x => x.id === c.id) || c;
// hakt zählt die Anfragen, die noch laufen: Solange ist das Abhaken nur vorab zu sehen und nicht bestätigt (siehe installKarte)
let hakt = 0;
// Die Serie über alles wächst vorab nur im klaren Fall: der erste Haken für heute. Alles andere zeigt der Server gleich danach
const erstesHeute = c => { const t = stand.groups.find(g => g.id === c.group.id)?.today; return !!t && c.reportDay === t && !stand.challenges.some(x => x.id !== c.id && x.reportDay === t && x.members.some(p => p.me && p.done && !p.slip)); };
const hakeAb = async (alt, note) => {
  const k = textZu(alt);
  if (echt) hakt++;
  await tu(() => ruf('PUT', `/api/challenges/${alt.id}/checkin`, note == null ? {} : { note }).then(() => textDa(k, note)).finally(() => { hakt--; }), () => {
    const c = aktuell(alt), ich = c.members.find(p => p.me);
    if (!ich.done) { frisch = { id: c.id, um: Date.now() }; c.streak++; if (erstesHeute(c)) stand.streak = (stand.streak || 0) + 1; stand.open--; ich.at = Date.now(); }
    ich.done = true; ich.slip = false; if (note != null) ich.note = note; c.done = true; letzter(ich, '1');
  });
  // Bleibt die Seite stehen, weil der Server den vorab gezeigten Stand bestätigt, fehlt das Angebot noch
  if (!hakt && !meldung && !document.querySelector('.pushfrage') && installKarte(stand.challenges).length) zeige();
};
// Verkleinert das Bild auf dem Gerät (längste Seite 1280 px) und macht ein JPEG daraus. Dabei fallen auch Ort und Kameradaten weg.
// Mit quadrat wird die Mitte ausgeschnitten (Gruppenbild).
async function verkleinere(datei, max = 1280, quadrat = false) {
  const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' }), c = document.createElement('canvas');
  if (quadrat) {
    const s = Math.min(bild.width, bild.height); c.width = c.height = Math.min(max, s);
    c.getContext('2d').drawImage(bild, (bild.width - s) / 2, (bild.height - s) / 2, s, s, 0, 0, c.width, c.height);
  } else {
    const f = Math.min(1, max / Math.max(bild.width, bild.height));
    c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f);
    c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
  }
  for (const q of [.8, .6, .4]) {
    const blob = await new Promise(fertig => c.toBlob(fertig, 'image/jpeg', q));
    if (blob && blob.size <= 1024 * 1024) return blob;
  }
  throw new Error('Das Foto ist zu groß.');
}
// Texte, die beim Abhaken geschrieben, aber noch nicht angekommen sind: Bricht das Foto oder das Netz ab, ist nichts verloren
// Der Entwurf gehört zum Konto. Weg darf er erst, wenn genau dieser Text angekommen ist, nicht ein neuerer
const texte = new Map(), textZu = c => `${ich?.id} ${c.id} ${c.reportDay}`;
const textDa = (k, note) => { if (texte.get(k) === note) texte.delete(k); };
// Öffnet Kamera oder Galerie und hakt mit dem Foto ab
function fotoWahl(c) {
  const wahl = el('input'); wahl.type = 'file'; wahl.accept = 'image/*'; wahl.capture = 'environment'; wahl.hidden = true;
  wahl.addEventListener('change', () => wahl.files[0] && tu(async () => {
    const k = textZu(c), konto = ich?.id, note = c.needsText && !c.done ? texte.get(k) : null, bild = await verkleinere(wahl.files[0]);
    let r;
    try { r = await fetch(`/api/challenges/${c.id}/photo`, { method: 'PUT', headers: { 'content-type': 'image/jpeg', ...(konto ? { 'x-account': konto } : {}), ...(note ? { 'x-note': encodeURIComponent(note) } : {}) }, body: bild }); }
    catch (_) { throw new Error('Kein Netz. Das Foto wurde nicht gesendet.'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || 'Das Foto kam nicht an.');
    textDa(k, note);
  }, () => { if (!echt) meldung = 'Fotos gehen erst mit Anmeldung.'; }));
  return wahl;
}
// Das erste Foto je Gruppe: einmal sagen, wer es sieht. Gemerkt wird das nur auf diesem Gerät, je Gruppe
const FOTO_GESAGT = 'foto-gesagt';
const fotoGesagt = () => { try { const l = JSON.parse(localStorage.getItem(FOTO_GESAGT)); return Array.isArray(l) ? l : []; } catch (_) { return []; } };
function fotoAuf(c, wahl) {
  const id = c.group?.id;
  if (!echt || !id || fotoGesagt().includes(id)) return wahl.click();
  const d = el('dialog', 'frage'), reihe = el('div', 'tun');
  d.append(el('h2', '', 'Dein Foto sieht die Gruppe'), el('p', 'wort hell', `Alle in ${c.group.name} sehen das Foto. Mit „Rückgängig“ nimmst du es wieder weg.`));
  reihe.append(knopf('haken', 'Foto aufnehmen', 'foto', () => { try { localStorage.setItem(FOTO_GESAGT, JSON.stringify([...fotoGesagt(), id].slice(-50))); } catch (_) {} d.close(); wahl.click(); }), knopf('link', 'Abbrechen', null, () => d.close()));
  d.append(reihe); d.addEventListener('close', () => d.remove()); document.body.append(d); benenne(d); d.showModal();
}
// Abhaken, wie es die Challenge verlangt: erst der Text, dann das Foto, sonst gleich
function abhaken(c, wahl = null) {
  const weiter = note => wahl ? fotoAuf(c, wahl) : hakeAb(c, note);
  if (!c.needsText || c.done) return weiter();
  const d = el('dialog', 'frage'), form = el('form'), reihe = el('div', 'tun'), ja = el('button', 'haken', wahl ? 'Weiter zum Foto' : 'Abhaken');
  ja.type = 'submit'; form.append(el('p', 'satz', c.title));
  const wort = feld(form, 'Dein Text für heute', 'text', texte.get(textZu(c)) || '', { maxLength: 200, required: true, enterKeyHint: wahl ? 'next' : 'done' });
  wort.addEventListener('input', () => texte.set(textZu(c), wort.value));
  reihe.append(ja, knopf('link', 'Abbrechen', null, () => d.close())); form.append(reihe); d.append(form);
  form.addEventListener('submit', e => {
    e.preventDefault(); wort.value = wort.value.trim(); if (!form.reportValidity()) return;
    texte.set(textZu(c), wort.value); d.close(); weiter(wort.value);
  });
  d.addEventListener('close', () => d.remove()); document.body.append(d); benenne(d); d.showModal(); wort.focus();
}
function fotoKnopf(c, klasse, text) {
  const wahl = fotoWahl(c);
  const b = knopf(klasse, text, 'foto', () => abhaken(c, wahl));
  if (!text) b.setAttribute('aria-label', c.done ? 'Foto ergänzen' : 'Mit Foto abhaken');
  const huelle = el('span', 'huelle'); huelle.append(b, wahl);
  return huelle;
}
// Bild der Gruppe. Die Marke hinten sorgt dafür, dass nach einem Wechsel das neue Bild kommt.
function gruppenBild(g, klasse = 'gbild') {
  const i = el('img', klasse); i.src = `/api/groups/${g.id}/image?v=${encodeURIComponent(g.image)}`; i.alt = ''; i.decoding = 'async';
  return i;
}
// Bild der Gruppe in den Einstellungen: ansehen und, wer bearbeiten darf, hinzufügen, wechseln, entfernen
function bildZeile(g, d) {
  const zeile = el('div', 'gbildzeile'), tun = el('div', 'rechte');
  if (d.image) zeile.append(gruppenBild(d, 'gbild gb-gross')); else { const leer = el('span', 'gbild gb-gross gb-leer', (d.name.trim()[0] || '?').toUpperCase()); leer.setAttribute('aria-hidden', 'true'); zeile.append(leer); }
  if (d.can.edit) {
    const wahl = el('input'); wahl.type = 'file'; wahl.accept = 'image/*'; wahl.hidden = true;
    wahl.addEventListener('change', () => wahl.files[0] && tu(async () => {
      const r = await fetch(`/api/groups/${g.id}/image`, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: await verkleinere(wahl.files[0], 512, true) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || 'Das Bild kam nicht an.');
    }));
    tun.append(knopf('link', d.image ? 'Bild ändern' : 'Bild hinzufügen', null, () => wahl.click()), wahl);
    if (d.image) tun.append(sicher('Entfernen', 'Bild wirklich entfernen?', () => tu(() => ruf('DELETE', `/api/groups/${g.id}/image`))));
    zeile.append(tun);
  }
  return zeile;
}
function foto(key, name, klasse = 'mini') {
  const i = el('img', klasse); i.src = '/api/photos/' + key; i.alt = `Foto von ${name}`; i.loading = 'lazy';
  return i;
}
const nimmZurueck = alt => tu(() => ruf('DELETE', `/api/challenges/${alt.id}/checkin`), () => {
  const c = aktuell(alt), ich = c.members.find(p => p.me);
  if (!ich.done) return;
  if (!ich.slip) { c.streak = Math.max(0, c.streak - 1); if (erstesHeute(c)) stand.streak = Math.max(0, (stand.streak || 0) - 1); }
  ich.done = false; ich.slip = false; ich.note = ''; c.done = false; stand.open++; letzter(ich, '0');
});

let schreibt = null;
function karte(p, nr) {
  const li = el('li', 'karte' + (p.me ? ' ich' : ''));
  const bild = el('div', 'bild', p.name[0].toUpperCase()); bild.style.background = FARBEN[nr % FARBEN.length]; bild.setAttribute('aria-hidden', 'true');
  const text = el('div', 'text'), name = el('div', 'name');
  name.append(el('span', '', p.me ? 'Du' : p.name), el('span', 'zeit', uhr(p.at)));
  text.append(name, el('div', 'wort', p.slip ? `Ausnahme: ${p.note}` : p.note || (p.photo ? 'Mit Foto' : '')));
  if (p.slip) li.classList.add('riss');
  li.append(bild, text);
  if (p.photo) li.append(foto(p.photo, p.me ? 'dir' : p.name));
  return li;
}
// Textbausteine zum Anstupsen. Bei „Etwas lassen“ geht es um gestern, deshalb eigene. Frech, aber nie über Körper, Krankheit, Herkunft oder Geld
const BAUSTEINE = ['Wo bleibst du?', 'Heute noch, oder?', 'Ich bin schon fertig. Nur so.', 'Das Sofa verrät nichts. Ich schon.', 'Ausreden bitte schriftlich.', 'Ohne dich fehlt was.', 'Du schaffst das!'];
const BAUSTEINE_ANTI = ['Und, wie war gestern?', 'Gestern geschafft? Sag schon.', 'Ich hab schon geantwortet. Nur so.', 'Ausreden bitte schriftlich.', 'Ohne dich fehlt was.', 'Wir sind gespannt.'];
const SMILEYS = ['💪', '🔥', '👀', '⏰', '🐌', '😴', '😏', '😂', '🙈', '😇', '🥳', '👏', '🏆', '🚀'];
const STUPS_MAX = 120;
// Setzt ein Stück an die Schreibstelle. Zwischen Wörtern und Smileys bleibt ein Leerzeichen, zwischen zwei Smileys nicht. Passt es nicht mehr, bleibt alles, wie es war
function setzeEin(text, von, bis, stueck) {
  // Nicht als eine Klasse in eckigen Klammern: Damit erkennt V8 14.6 (Node 26) am Ende des Textes keine Smileys
  const bild = /(?:\p{Extended_Pictographic}|\u{FE0F})$/u, vor = text.slice(0, von), nach = text.slice(bis);
  const mitte = (vor && !/\s$/.test(vor) && !(bild.test(vor) && bild.test(stueck)) ? ' ' : '') + stueck + (nach && !/^\s/.test(nach) ? ' ' : '');
  const neu = vor + mitte + nach;
  return neu.length > STUPS_MAX ? { text, stelle: bis } : { text: neu, stelle: vor.length + mitte.length };
}
// Ein Baustein, der schon dasteht, geht mit dem nächsten Tipp wieder weg
const nimmRaus = (text, stueck) => text.replace(stueck, '').replace(/\s+/g, ' ').trim();
// Anstupsen: Wer selbst durch ist, darf jede fehlende Person einmal am Tag anstupsen, mit eigenem Text oder ohne (dann kommt ein Spruch)
function stupse(c, p, sag, b) {
  if (!c.teasing) return sag('In dieser Challenge wird nicht angestupst.');
  if (!c.done) return sag('Erst selbst abhaken, dann darfst du anstupsen.');
  if (p.teased) return sag(`${p.name} ist heute schon angestupst.`);
  const d = el('dialog', 'frage'), form = el('form'), bausteine = el('div', 'chips'), smileys = el('div', 'smileys'), fehler = el('p', 'meldung'), reihe = el('div', 'tun'), ja = el('button', 'haken', 'Anstupsen');
  ja.type = 'submit'; fehler.setAttribute('role', 'alert'); fehler.hidden = true;
  form.append(el('p', 'satz', `${p.name} anstupsen`), bausteine);
  const wort = feld(form, 'Dein Text', 'text', '', { maxLength: STUPS_MAX, placeholder: 'Leer kommt ein Spruch', enterKeyHint: 'send', autocomplete: 'off' });
  const zeig = () => { for (const k of bausteine.children) k.setAttribute('aria-pressed', String(wort.value.includes(k.textContent))); };
  // Der Fokus bleibt, wo er ist: Sonst ginge am Handy bei jedem Tipp die Tastatur auf
  const rein = stueck => { const n = setzeEin(wort.value, wort.selectionStart, wort.selectionEnd, stueck); wort.value = n.text; wort.setSelectionRange(n.stelle, n.stelle); zeig(); };
  for (const t of c.kind === 'anti' ? BAUSTEINE_ANTI : BAUSTEINE) bausteine.append(knopf('chip', t, null, () => { if (wort.value.includes(t)) { wort.value = nimmRaus(wort.value, t); zeig(); } else rein(t); }));
  for (const s of SMILEYS) smileys.append(knopf('smiley', s, null, () => rein(s)));
  smileys.setAttribute('role', 'group'); smileys.setAttribute('aria-label', 'Smileys'); bausteine.setAttribute('role', 'group'); bausteine.setAttribute('aria-label', 'Textbausteine');
  wort.addEventListener('input', zeig); zeig();
  reihe.append(ja, knopf('link', 'Abbrechen', null, () => d.close())); form.append(smileys, reihe, fehler); d.append(form);
  form.addEventListener('submit', async e => {
    e.preventDefault(); if (ja.disabled) return;
    ja.disabled = true; fehler.hidden = true;
    const text = wort.value.trim();
    try { if (echt) await ruf('POST', `/api/challenges/${c.id}/tease`, { userId: p.id, ...(text ? { text } : {}) }); }
    catch (x) { fehler.textContent = x.message; fehler.hidden = false; ja.disabled = false; return; }
    // Auch der neueste Stand soll es wissen, falls er inzwischen nachgeladen wurde
    p.teased = true; const q = aktuell(c).members.find(m => m.id === p.id); if (q) q.teased = true;
    d.close(); b.classList.add('stupst'); sag(`${p.name} ist angestupst.`);
  });
  d.addEventListener('close', () => d.remove()); document.body.append(d); benenne(d); d.showModal();
}
// Das Kommentarfeld klappt nur auf, wenn man es will
function kommentar(c) {
  const form = el('form', 'zeile'), feld = el('input'), ich = c.members.find(p => p.me);
  feld.type = 'text'; feld.maxLength = 200; feld.placeholder = 'Kommentar dazu'; feld.setAttribute('aria-label', 'Kommentar'); feld.value = ich?.note || ''; feld.required = !!c.needsText;
  const senden = el('button', 'rund voll'); senden.type = 'submit'; senden.setAttribute('aria-label', 'Kommentar speichern');
  senden.innerHTML = '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 16V4M5 9l5-5 5 5"/></svg>';
  form.append(feld, senden);
  form.addEventListener('submit', e => { e.preventDefault(); feld.value = feld.value.trim(); if (!form.reportValidity()) return; schreibt = null; hakeAb(c, feld.value); });
  return form;
}

// Jede Challenge hat ihre Farbe (Klassen f0 bis f5 in app.css). Der Server vergibt sie beim Anlegen, danach bleibt sie.
// Ältere Challenges ohne gespeicherte Farbe bekommen eine aus ihrer Kennung, auch die ändert sich nie.
function farbe(c) {
  if (c.color != null) return 'f' + c.color;
  let h = 0; for (const z of String(c.id)) h = (h * 31 + z.charCodeAt(0)) >>> 0;
  return 'f' + h % 6;
}
// Zustand eines Tages der Challenge für eine Person: abgehakt, verpasst, noch nicht dabei, heute oder noch nicht dran
const tagArt = (c, p, t) => t === c.day - 1 ? 'heute' + (p.slip ? ' riss' : p.done ? ' an' : '') : t >= c.day ? 'kommt' : p.days?.[t] === '1' ? 'an' : p.days?.[t] === 'x' ? 'riss' : p.days?.[t] === '-' ? 'vor' : 'aus';
// Der Ring: ein Strich pro Tag der Challenge, oben geht es los. Bei sehr langen Challenges teilen sich mehrere Tage einen Strich.
function ring(c, ich) {
  const n = Math.min(c.days, 60), r = el('div', 'ring' + (n > 40 ? ' viele' : n <= 10 ? ' kurz' : '')), striche = el('div', 'huelle');
  striche.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < n; i++) {
    const von = Math.floor(i * c.days / n), bis = Math.floor((i + 1) * c.days / n) - 1;
    const s = el('span', 'seg ' + tagArt(c, ich, c.day - 1 >= von && c.day - 1 <= bis ? c.day - 1 : von));
    s.style.setProperty('--w', ((i + .5) / n * 360).toFixed(2) + 'deg'); s.style.setProperty('--i', i);
    striche.append(s);
  }
  r.append(striche);
  return r;
}
// Abhaken: ein Tipp auf den Haken genau in der Mitte des Rings. Steht für sich, damit sich die Art des Abhakens leicht tauschen lässt.
function abhakFlaeche(c) {
  const ich = c.members.find(p => p.me), anti = c.kind === 'anti';
  const b = el('button', 'abhak' + (ich?.slip ? ' riss' : c.done && !c.waiting ? ' voll' : '')), wahl = c.needsPhoto && !c.done ? fotoWahl(c) : null;
  b.type = 'button'; b.innerHTML = `<svg aria-hidden="true" viewBox="0 0 20 20">${ich?.slip ? BILD.kreuz : BILD.haken}</svg>`;
  b.setAttribute('aria-label', c.waiting ? `${c.title}: morgen bestätigst du den ersten Tag` : ich?.slip ? `${c.title}: gestern nicht geschafft` : anti ? (c.done ? `${c.title}: gestern geschafft` : `${c.title}: gestern geschafft, bestätigen`) : c.done ? `${c.title}: heute geschafft` : c.needsPhoto ? `${c.title} mit Foto abhaken` : `${c.title} für heute abhaken`);
  if (c.done) b.disabled = true; else b.addEventListener('click', () => abhaken(c, wahl));
  return wahl ? [b, wahl] : [b];
}
// Anti-Challenge: Gestern hat es nicht geklappt. Die Ausnahme braucht einen Grund, die Gruppe sieht ihn.
function frageAusnahme(c) {
  const d = el('dialog', 'frage'), form = el('form'), fehler = el('p', 'meldung'), reihe = el('div', 'tun'), ja = el('button', 'haken', 'Ausnahme eintragen');
  fehler.setAttribute('role', 'alert'); fehler.hidden = true; ja.type = 'submit';
  form.append(el('h2', '', c.title), el('p', 'satz', 'Gestern nicht geschafft?'), el('p', 'wort hell', 'Passiert. Trag kurz ein, warum. Die Gruppe sieht die Ausnahme, und deine Serie beginnt neu.'));
  const grund = feld(form, 'Was war los?', 'text', '', { maxLength: 200, required: true, placeholder: 'z. B. Omas Sonntagsbraten' });
  reihe.append(ja, knopf('link', 'Abbrechen', null, () => d.close())); form.append(reihe, fehler); d.append(form);
  form.addEventListener('submit', async e => {
    e.preventDefault(); ja.disabled = true;
    try { if (echt) await ruf('PUT', `/api/challenges/${c.id}/checkin`, { slip: true, note: grund.value }); veraltet(); d.close(); await lade(); zeige(); }
    catch (x) { fehler.textContent = x.message; fehler.hidden = false; ja.disabled = false; }
  });
  d.addEventListener('close', () => d.remove()); document.body.append(d); benenne(d); d.showModal();
}
// Die Leute der Challenge, jede Person einmal: Kreis (voll heißt hat schon), ihre Tage als Punkte, dazu Uhrzeit und was sie schrieb.
// Höchstens 31 Tage passen nebeneinander, bei längeren Challenges wandert der Ausschnitt mit.
function leuteListe(c, sag) {
  const breite = Math.min(c.days, 31), von = Math.max(0, Math.min(c.day - 25, c.days - breite)), liste = el('ul', 'leute');
  for (const p of c.members) {
    const wer = p.me ? 'Du' : p.name, li = el('li', 'mensch' + (p.slip ? ' riss' : p.done ? ' da' : '')), text = el('div', 'text'), kopf = el('div', 'name'), feld = el('div', 'pfeld');
    const geschafft = [...p.days || ''].filter(z => z === '1').length, stupsbar = !p.done && !p.me && !c.waiting;
    const kern = el(stupsbar ? 'button' : 'span', 'kern', p.name[0].toUpperCase());
    if (stupsbar) { kern.type = 'button'; kern.setAttribute('aria-label', `${p.name} fehlt noch, anstupsen`); kern.addEventListener('click', () => stupse(c, p, sag, kern)); }
    else kern.setAttribute('aria-hidden', 'true');
    kopf.append(el('span', '', wer), el('span', 'zeit', p.done ? uhr(p.at) : c.waiting ? '' : 'offen'));
    feld.style.setProperty('--n', breite); feld.setAttribute('role', 'img'); feld.setAttribute('aria-label', `${geschafft} von ${mz(c.day, 'Tag', 'Tagen')} geschafft`);
    for (let t = von; t < von + breite; t++) { const s = el('span', 'p ' + tagArt(c, p, t)); s.style.setProperty('--i', t - von); feld.append(s); }
    text.append(kopf, feld);
    if (p.done && (p.slip || p.note)) text.append(el('div', 'wort', p.slip ? `Ausnahme: ${p.note}` : p.note));
    li.append(kern, text);
    if (p.photo) li.append(foto(p.photo, p.me ? 'dir' : p.name));
    liste.append(li);
  }
  return liste;
}

// Begrüßung mit Namen, darunter steht, was heute noch offen ist
function gruss(mitLage = true) {
  const cs = stand.challenges, offen = cs.filter(c => !c.done), kasten = el('div', 'gruss'), lage = el('p', 'lage');
  const was = c => c.kind === 'anti' ? `${c.title} für gestern` : c.label ?? (c.target > 0 ? `${c.target} ${c.unit || c.title}` : c.title);
  lage.textContent = !cs.length ? 'Heute steht noch nichts an.' : !offen.length ? 'Heute ist alles abgehakt.'
    : offen.length === 1 ? `Heute noch offen: ${was(offen[0])}` : `Heute noch offen: ${offen.length} von ${cs.filter(c => !c.waiting).length}`;
  // Begrüßt wird mit dem Vornamen, also dem ersten Wort des Namens
  const vorname = ich?.name?.trim().split(/\s+/)[0];
  kasten.append(el('h1', 'gross', vorname ? `Hallo ${vorname}` : 'Hallo'));
  // Mit Tagesring steht die Zahl schon dort, zweimal zählen verwirrt nur
  if (mitLage) kasten.append(lage);
  // Dieselbe Zahl wie der Ring im Profil: Tage in Folge mit mindestens einem Haken. Der Server rechnet sie an einer Stelle
  const streak = stand.streak || 0;
  if (streak) kasten.append(el('span', 'sticker', `${mz(streak, 'Tag', 'Tage')} in Folge`));
  return kasten;
}
// Eine Challenge: links der Ring mit Haken, rechts (am Handy darunter) die Leute und die Punktkarte
function gross(c, ueber = c.group.name) {
  const ich = c.members.find(p => p.me), sagt = el('p', 'sagt'), sag = t => { sagt.textContent = t; };
  sagt.setAttribute('role', 'status');
  const r = ring(c, ich), mitte = el('div', 'mitte'), worum = el('div', 'worum');
  const anti = c.kind === 'anti';
  // Steht der Name schon als Überschrift darüber, reicht im Ring der Tag
  // Die Einheit allein sagt oft nicht, worum es geht (Minuten), dann steht der Name dabei
  const eigen = c.target > 0 && c.unit && c.unit.toLowerCase() !== c.title.toLowerCase();
  if (ueber !== c.title) worum.append(eigen ? `${c.unit} · ${c.title}` : c.title, el('br'));
  else if (eigen) worum.append(c.unit, el('br'));
  worum.append(c.waiting ? 'ab morgen bestätigen' : anti ? `Gestern, Tag ${c.day} von ${c.days}` : `Tag ${c.day} von ${c.days}`);
  mitte.append(el('div', 'zahl', c.target > 0 ? String(c.target) : String(c.day || 1)), ...abhakFlaeche(c), worum);
  r.append(mitte);
  // Der Jubel nach dem Abhaken läuft einmal durch, auch wenn die Seite dabei aufgefrischt wird
  if (frisch?.id === c.id && Date.now() - frisch.um < 900) { r.classList.add('jubel'); r.style.setProperty('--seit', Date.now() - frisch.um); }
  const links = el('div', 'spalte'), rechts = el('div', 'spalte'), zwei = el('div', 'zwei');
  links.append(el('h2', 'unsichtbar', `${c.title}, Tag ${c.day} von ${c.days}`), el('p', 'vor mittig', ueber), r);
  if (c.waiting) links.append(el('p', 'hinweis mittig', 'Läuft seit heute. Morgen bestätigst du, ob du den ersten Tag geschafft hast.'));
  else if (anti && !c.done) {
    const tun = el('div', 'tun mittig');
    tun.append(el('span', 'frag', 'Gestern geschafft? Tipp auf den Haken.'), knopf('leicht', 'Ausnahme', 'kreuz', () => frageAusnahme(c)));
    links.append(tun);
  } else if (c.done) {
    const tun = el('div', 'tun mittig');
    if (!ich?.slip) tun.append(knopf('leicht', 'Kommentar', 'wort', () => { schreibt = schreibt === c.id ? null : c.id; zeige(); if (schreibt) setTimeout(() => seite.querySelector('.zeile input')?.focus(), 0); }));
    if (!anti) tun.append(fotoKnopf(c, 'leicht', 'Foto'));
    tun.append(knopf('link', 'Rückgängig', null, () => nimmZurueck(c)));
    links.append(tun);
    if (schreibt === c.id) links.append(kommentar(c));
  }
  // Allein in der Gruppe braucht es keine Zählung, nur die eigenen Punkte
  if (c.members.length > 1) rechts.append(el('h2', 'titel', c.waiting ? 'Wer dabei ist' : `${anti ? 'Gestern' : 'Heute'} · ${c.members.filter(p => p.done).length}/${c.members.length} fertig`));
  rechts.append(leuteListe(c, sag), sagt);
  zwei.append(links, rechts); zwei.classList.add(farbe(c));
  return [zwei];
}
// Der Tagesring: mein Tag über alle Gruppen. Ein Bogen pro Challenge in ihrer Farbe, voll heißt erledigt.
function tagesring(cs) {
  const n = cs.length, fertig = cs.filter(c => c.done).length, U = 2 * Math.PI * 90, lang = Math.max(4, U / n - 26), r = el('div', 'tagesring' + (fertig === n ? ' ganz' : ''));
  const boegen = cs.map((c, i) => {
    const ich = c.members.find(p => p.me), neu = frisch?.id === c.id && Date.now() - frisch.um < 900;
    return `<circle class="tseg ${farbe(c)}${ich?.slip ? ' riss' : c.done ? ' an' : ''}${neu ? ' neu' : ''}" cx="110" cy="110" r="90" stroke-dasharray="${lang.toFixed(1)} ${U.toFixed(1)}" transform="rotate(${(-90 + (i * 360 + 13 * 360 / U) / n).toFixed(1)} 110 110)"/>`;
  });
  r.innerHTML = `<svg viewBox="0 0 220 220" aria-hidden="true">${boegen.join('')}</svg>`;
  r.querySelectorAll('.tseg').forEach((b, i) => { b.style.setProperty('--i', i); if (b.classList.contains('neu')) b.style.setProperty('--seit', Date.now() - frisch.um); });
  const mitte = el('div', 'tmitte');
  if (fertig === n) { mitte.innerHTML = `<span class="tfertig"><svg aria-hidden="true" viewBox="0 0 20 20">${BILD.haken}</svg></span>`; mitte.append(el('span', 'twort', 'Alles erledigt')); }
  else { const zahl = el('span', 'tzahl'); zahl.append(String(fertig), el('i', '', `/${n}`)); mitte.append(zahl, el('span', 'twort', 'heute erledigt')); }
  r.append(mitte); r.setAttribute('role', 'img'); r.setAttribute('aria-label', `${fertig} von ${mz(n, 'Challenge', 'Challenges')} heute erledigt`);
  return r;
}
// Von Heute in die Gruppe, genau zu dieser Challenge
function oeffne(c) {
  gewaehlt = c.group.id;
  const z = zustand[c.group.id] ||= { tab: 'runde', wer: 'ich', monat: null, tag: null, laden: false, auf: null };
  z.tab = 'runde'; z.versatz = 0; z.wahl = c.id; neuAuf = false;
  location.hash = '#gruppen';
}
// Eine Challenge als Zeile: links führt der Tipp in die Gruppe, rechts wird abgehakt
function zeile(c) {
  const ich = c.members.find(p => p.me), anti = c.kind === 'anti', li = el('li', `czeile ${farbe(c)}` + (c.waiting ? ' wartet' : ich?.slip ? ' riss erledigt' : c.done ? ' erledigt' : ''));
  const zu = el('button', 'zu'), text = el('span', 'text'), dabei = c.members.filter(p => p.done).length, wort = el('span', 'wort');
  zu.type = 'button'; zu.addEventListener('click', () => oeffne(c));
  wort.append(c.waiting ? `${c.group.name} · erste Antwort morgen` : ich?.slip ? `${c.group.name} · Ausnahme: ${ich.note}` : c.members.length > 1 ? `${c.group.name} · ${dabei}/${c.members.length} fertig` : c.group.name);
  const was = el('span', 'was', c.label ?? (c.target > 0 ? `${c.target} ${c.unit || c.title}` : c.title));
  if (anti && !c.waiting) was.append(el('span', 'gestern', 'für gestern'));
  text.append(was, wort);
  zu.append(el('span', 'tupfer'), text); zu.setAttribute('aria-label', `${c.title} in ${c.group.name} öffnen`);
  li.append(zu);
  if (c.waiting) return li;
  if (c.done) {
    // Erledigt ist leise. Zurücknehmen braucht zwei Tipps, damit es nicht aus Versehen passiert
    if (zurueckAuf === c.id) li.append(knopf('link', 'Rückgängig', null, () => { zurueckAuf = null; nimmZurueck(c); }));
    const b = knopf('ckreis voll', '', ich?.slip ? 'kreuz' : 'haken', () => { zurueckAuf = zurueckAuf === c.id ? null : c.id; zeige(); });
    b.setAttribute('aria-label', `${c.title}: erledigt. Zurücknehmen anbieten`); b.setAttribute('aria-expanded', String(zurueckAuf === c.id)); li.append(b);
  } else if (anti) {
    const antwort = el('div', 'antwort');
    antwort.append(knopf('klein voll', 'Geschafft', 'haken', () => hakeAb(c)), knopf('klein rand', 'Ausnahme', null, () => frageAusnahme(c)));
    antwort.setAttribute('role', 'group'); antwort.setAttribute('aria-label', `${c.title} gestern`); li.append(antwort);
  } else if (c.needsPhoto) li.append(fotoKnopf(c, 'ckreis', ''));
  else { const b = knopf('ckreis', '', 'haken', () => abhaken(c)); b.setAttribute('aria-label', `${c.title} abhaken`); li.append(b); }
  return li;
}
// Mehrere Challenges: oben der Tagesring, daneben oder darunter erst das Offene, dann das Erledigte
let erledigtAuf = null, zurueckAuf = null;
function meinTag(cs, hinweise) {
  const zaehlt = cs.filter(c => !c.waiting), offen = zaehlt.filter(c => !c.done), fertig = zaehlt.filter(c => c.done), wartet = cs.filter(c => c.waiting);
  // Anti-Fragen stehen oben: Sie gehören zu gestern und sind am schnellsten beantwortet
  offen.sort((a, b) => (b.kind === 'anti') - (a.kind === 'anti'));
  const links = el('div', 'spalte'), rechts = el('div', 'spalte'), zwei = el('div', 'zwei mein');
  const reihe = (titel, liste) => { const ul = el('ul', 'liste'); ul.append(...liste.map(zeile)); return [el('h2', 'titel', titel), ul]; };
  // Im Ring hat jede Challenge ihren festen Platz, egal ob schon erledigt
  const fest = [...(zaehlt.length ? zaehlt : cs)].sort((a, b) => (a.group.name + a.title + a.id).localeCompare(b.group.name + b.title + b.id, 'de'));
  links.append(tagesring(fest), ...pushFrage(cs), ...installKarte(cs));
  if (offen.length) rechts.append(...reihe(`Offen · ${offen.length}`, offen));
  if (fertig.length) {
    // Viel Erledigtes klappt ein, solange noch etwas offen ist
    const auf = erledigtAuf ?? (!offen.length || fertig.length <= 3), kopf = knopf('titel klappt', `Erledigt · ${fertig.length}`, null, () => { erledigtAuf = !auf; zeige(); });
    kopf.setAttribute('aria-expanded', String(auf));
    const h = el('h2', 'titel ohne'); h.append(kopf); rechts.append(h);
    if (auf) { const ul = el('ul', 'liste'); ul.append(...fertig.map(zeile)); rechts.append(ul); }
  }
  if (wartet.length) rechts.append(...reihe('Ab morgen', wartet));
  const merke = el('div', 'merkliste'); merke.append(...hinweise); rechts.append(merke);
  zwei.append(links, rechts);
  return [zwei];
}

function formular(titel, platz, knopfText, senden) {
  const form = el('form', 'leer'), feld = el('input'), id = 'f' + Math.random().toString(36).slice(2, 8);
  const label = el('label', 'titel', titel); label.htmlFor = id; feld.id = id; feld.type = 'text'; feld.maxLength = 40; feld.placeholder = platz; feld.required = true;
  const b = el('button', 'haken', knopfText); b.type = 'submit';
  form.append(label, feld, b);
  form.addEventListener('submit', e => { e.preventDefault(); senden(feld.value); });
  return form;
}
// Neue Gruppe in drei Schritten: Name, wie die Gruppe läuft, Challenge für den ersten Zeitraum.
// Vorausgewählt ist das Übliche (monatlich, alle dürfen einladen), alles lässt sich später in der Gruppe ändern.
let entwurf = null;
// Vor der ersten Gruppe: Der Name kommt bei der Anmeldung per E-Mail aus der Adresse. Hier sieht man ihn, bevor ihn andere sehen, und kann ihn ändern
const NAME_FRAGE = 'So sehen dich die anderen';
const nameFeld = form => feld(form, NAME_FRAGE, 'text', ich?.name || '', { maxLength: 40, required: true, autocomplete: 'nickname' });
async function merkeName(wert) {
  const name = String(wert || '').trim().replace(/\s+/g, ' ');
  if (echt && name && name !== ich?.name) ich = await ruf('PUT', '/api/me', { name });
}
const IDEEN_ZUERST = 8;
const ideenSicht = (pool, gewaehlt, alle) => alle ? pool : pool.filter((p, i) => i < IDEEN_ZUERST || p.id === gewaehlt);
function neueGruppe() {
  const e = entwurf ||= { schritt: 1, name: '', ich: ich?.name || '', monatlich: true, tage: 14, alle: true, vorlage: null };
  const form = el('form', 'leer fuehrung'), fehler = el('p', 'meldung'), reihe = el('div', 'tun'), weiter = el('button', 'haken', e.schritt < 3 ? 'Weiter' : 'Gruppe anlegen');
  fehler.setAttribute('role', 'alert'); fehler.hidden = true; weiter.type = 'submit';
  const stufen = el('div', 'stufen'); stufen.setAttribute('aria-label', `Schritt ${e.schritt} von 3`); stufen.setAttribute('role', 'img');
  for (let i = 1; i <= 3; i++) stufen.append(el('span', i <= e.schritt ? 'an' : ''));
  form.append(stufen);
  let lies = () => {};
  if (e.schritt === 1) {
    form.append(el('h2', '', 'Wie heißt eure Gruppe?'), el('p', 'wort hell', 'Du kannst allein starten und deine Leute später per Link einladen.'));
    const name = feld(form, 'Name der Gruppe', 'text', e.name, { maxLength: 40, required: true, placeholder: 'z. B. Die Sofahelden' });
    const eigen = echt && !stand.groups.length ? nameFeld(form) : null; if (eigen) eigen.value = e.ich;
    lies = () => { e.name = name.value; if (eigen) e.ich = eigen.value; };
  } else if (e.schritt === 2) {
    form.append(el('h2', '', 'Wie läuft eure Gruppe?'), el('p', 'wort hell', 'So machen es die meisten. Du kannst es später in der Gruppe ändern.'));
    const [ml, monatlich] = schalter('Monatliche Challenges', e.monatlich), [al, alle] = schalter('Alle dürfen einladen', e.alle), eigen = el('div', 'eigen-takt');
    const tage = feld(eigen, 'Neuer Zeitraum alle so viele Tage', 'number', e.tage, { min: 2, max: 366, required: true, inputMode: 'numeric' });
    eigen.append(el('p', 'wort hell', 'Zum Beispiel 7 für jede Woche oder 14 für alle zwei Wochen.'));
    eigen.hidden = e.monatlich; tage.disabled = e.monatlich;
    monatlich.addEventListener('change', () => { eigen.hidden = monatlich.checked; tage.disabled = monatlich.checked; });
    form.append(ml, el('p', 'wort hell unter', 'Jeden Monat eine neue Runde. Wer mitten im Monat startet, macht bis zum Monatsende.'), eigen, al, el('p', 'wort hell unter', 'Ausgeschaltet laden nur Admins ein.'));
    lies = () => { e.monatlich = monatlich.checked; e.alle = alle.checked; if (!e.monatlich) e.tage = +tage.value; };
  } else {
    const heute = new Date().toLocaleDateString('en-CA'), ende = e.monatlich ? tagPlus(heute.slice(0, 8) + '01', monatLang(heute) - 1) : tagPlus(heute, e.tage - 1), liste = el('div', 'chips');
    form.append(el('h2', '', 'Was ist eure Challenge für den ersten Zeitraum?'), el('p', 'wort hell', `Der erste Zeitraum geht von heute bis ${kurz(ende)}.`));
    // Höchstens acht Ideen auf einmal, der Rest hinter „Mehr Ideen“ (Issue 56). Die gewählte bleibt immer sichtbar
    const male = () => {
      const chips = ideenSicht(pool, e.vorlage, e.mehrIdeen).map(p => { const b = knopf('chip', p.title, null, () => { e.vorlage = e.vorlage === p.id ? null : p.id; male(); }); b.setAttribute('aria-pressed', String(e.vorlage === p.id)); return b; });
      if (pool.length > IDEEN_ZUERST) { const m = knopf('link', e.mehrIdeen ? 'Weniger Ideen' : 'Mehr Ideen', null, () => { e.mehrIdeen = !e.mehrIdeen; male(); }); m.setAttribute('aria-expanded', String(!!e.mehrIdeen)); chips.push(m); }
      liste.replaceChildren(...chips);
    };
    male(); reihe.classList.add('klebt');
    form.append(liste, el('p', 'wort hell', 'Nichts dabei? Leg die Gruppe ohne Challenge an und starte danach eine eigene.'));
    lies = () => { weiter.textContent = e.vorlage ? 'Gruppe anlegen' : 'Gruppe ohne Challenge anlegen'; };
    liste.addEventListener('click', () => lies()); lies();
  }
  if (e.schritt > 1) reihe.append(knopf('link', 'Zurück', null, () => { lies(); e.schritt--; zeige(); }));
  reihe.append(weiter);
  if (stand.groups.length) reihe.append(knopf('link', 'Abbrechen', null, () => { entwurf = null; neuAuf = false; zeige(); }));
  form.append(reihe, fehler);
  form.addEventListener('submit', async x => {
    x.preventDefault(); lies();
    if (e.schritt < 3) { e.schritt++; return zeige(); }
    weiter.disabled = true;
    try {
      if (!stand.groups.length) await merkeName(e.ich);
      const g = await ruf('POST', '/api/groups', { name: e.name, period: e.monatlich ? 'month' : 'days', periodDays: e.monatlich ? undefined : e.tage, inviteBy: e.alle ? 'all' : 'admins', challenge: e.vorlage ? { template: e.vorlage } : undefined });
      // Danach direkt in die neue Gruppe, mit offenem Einladungslink
      entwurf = null; neuAuf = false; gewaehlt = g.id; zustand[g.id] = { tab: 'runde', wer: 'ich', monat: null, tag: null, laden: true, auf: null };
      await lade(); aufGruppen() ? zeige() : (location.hash = '#gruppen');
    } catch (f) { fehler.textContent = f.message; fehler.hidden = false; weiter.disabled = false; }
  });
  return form;
}
// Einladung: teilen, wo das Handy es kann, sonst kopieren
function einladung(g, mehr) {
  const link = `${location.origin}/#join=${g.inviteCode}`, kasten = el('div', 'leer'), reihe = el('div', 'tun');
  const kopieren = knopf('link', 'Link kopieren', null, async () => { await navigator.clipboard?.writeText(link).catch(() => {}); kopieren.textContent = 'Kopiert'; });
  if (navigator.share) reihe.append(knopf('haken', 'Einladung teilen', null, () => navigator.share({ title: 'Discipals', text: `Mach mit bei ${g.name} auf Discipals:`, url: link }).catch(() => {})));
  reihe.append(kopieren);
  if (mehr) reihe.append(mehr);
  kasten.append(el('div', 'titel', 'Schick deinen Leuten den Link'), reihe);
  return kasten;
}
// Knopf, der erst beim zweiten Tippen etwas tut
function sicher(text, frage, tun) {
  let scharf = false, zeit;
  const b = knopf('link', text, null, () => {
    if (scharf) return tun();
    scharf = true; b.textContent = frage; b.classList.add('scharf');
    zeit = setTimeout(() => { scharf = false; b.textContent = text; b.classList.remove('scharf'); }, 4000);
  });
  return b;
}
// Rechnen mit Kalendertagen (JJJJ-MM-TT), ohne Zeitzonen
const tagPlus = (tag, n) => new Date(Date.parse(tag + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const tageBis = (von, bis) => Math.round((Date.parse(bis) - Date.parse(von)) / 864e5);
const kurz = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE', { day: 'numeric', month: 'long' });
const monatName = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE', { month: 'long' });
const monatLang = t => new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 0)).getUTCDate();
// Ein Zeitraum in Worten: der Monat, wenn er genau einen Kalendermonat füllt, sonst von bis
const ganzerMonat = z => z.start.slice(8) === '01' && z.start.slice(0, 7) === z.end.slice(0, 7) && tagPlus(z.end, 1).slice(8) === '01';
const zeitText = z => ganzerMonat(z) ? monatName(z.start) : `${kurz(z.start)} bis ${kurz(z.end)}`;
// Wann eine neue Challenge laufen kann: im laufenden Zeitraum der Gruppe (dann von heute bis zu dessen Ende), in einem der kommenden
// oder an frei gewählten Tagen. lage sagt, was in der Zeit schon läuft und ob es dieselbe Challenge dort schon gibt.
const monatKurz = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE', { month: 'short' }).replace('.', '');
const spanne = (a, b) => a === b ? kurz(a) : a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)}. bis ${kurz(b)}` : `${kurz(a)} bis ${kurz(b)}`;
function lage(g, p, x) {
  x.monat = ganzerMonat({ start: x.startDay, end: x.endDay }) ? monatName(x.startDay) : null;
  const dabei = g.plan.filter(c => c.startDay <= x.endDay && c.endDay >= x.startDay);
  x.doppelt = dabei.some(c => (p.id && c.template === p.id) || c.title.toLowerCase() === p.title.toLowerCase());
  x.dazu = x.doppelt ? [] : dabei;
  return x;
}
function zeitraeume(g, p) {
  return g.periods.map((x, n) => {
    const z = lage(g, p, { period: n, startDay: n ? x.start : g.today, endDay: x.end });
    z.text = !n ? 'Jetzt' : z.monat ? z.monat + (x.start.slice(0, 4) !== g.today.slice(0, 4) && x.start.slice(5, 7) === g.today.slice(5, 7) ? ' ' + x.start.slice(0, 4) : '')
      : `${+x.start.slice(8)}. ${monatKurz(x.start)} bis ${+x.end.slice(8)}. ${monatKurz(x.end)}`;
    return z;
  });
}
// Monatsblatt zum Antippen: erster Tipp ist der erste Tag, der zweite der letzte. Höchstens ein Jahr lang und ein Jahr voraus.
function tageWahl(g, f, neu) {
  const kasten = el('div', 'tagwahl'), kopf = el('div', 'tkopf'), gitter = el('div', 'tgitter'), letzter = tagPlus(g.today, 366);
  const m = f.monat, erster = m + '-01', leer = (new Date(erster + 'T12:00:00').getDay() + 6) % 7;
  const zurueck = knopf('rund flach', '‹', null, () => { f.monat = monatPlus(m, -1); neu(); }), vor = knopf('rund flach', '›', null, () => { f.monat = monatPlus(m, 1); neu(); });
  zurueck.setAttribute('aria-label', 'Monat davor'); vor.setAttribute('aria-label', 'Monat danach');
  zurueck.disabled = m <= g.today.slice(0, 7); vor.disabled = m >= letzter.slice(0, 7);
  kopf.append(zurueck, el('span', 'name', monatText(m)), vor);
  for (const w of ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']) gitter.append(el('span', 'wt', w));
  for (let i = 0; i < leer; i++) gitter.append(el('span'));
  for (let n = 1; n <= monatLang(erster); n++) {
    const t = `${m}-${String(n).padStart(2, '0')}`, b = knopf('tg', String(n), null, () => {
      if (!f.von || f.bis || t < f.von) { f.von = t; f.bis = null; } else f.bis = t;
      neu();
    });
    b.disabled = t < g.today || t > letzter || (f.von && !f.bis && tageBis(f.von, t) > 365);
    if (t === g.today) b.classList.add('heute');
    if (f.von && (t === f.von || t === f.bis)) { b.classList.add('rand'); if (f.bis) b.classList.add(...[t === f.von && 'von', t === f.bis && 'bis'].filter(Boolean)); b.setAttribute('aria-pressed', 'true'); }
    else if (f.von && f.bis && t > f.von && t < f.bis) b.classList.add('drin');
    b.setAttribute('aria-label', kurz(t));
    gitter.append(b);
  }
  const n = f.von && f.bis ? tageBis(f.von, f.bis) + 1 : 0;
  kasten.append(kopf, gitter, el('p', 'wort', n ? (n === 1 ? '1 Tag' : `${n} Tage`) : f.von ? 'Jetzt den letzten Tag antippen' : 'Ersten Tag antippen'));
  return kasten;
}
// Ganze Zahl aus einem Feld. „10.000“ meint zehntausend: Ein Zahlenfeld des Browsers macht daraus still 10, deshalb liest die App selbst.
const ganzeZahl = t => { const s = String(t ?? '').trim(); return /^(\d+|\d{1,3}([.,\s’']\d{3})+)$/.test(s) ? +s.replace(/\D/g, '') : NaN; };
// Aus einem Eintrag der Sammlung werden die Angaben im Formular. Alles bleibt änderbar.
const ausPool = p => ({ ziel: null, title: p.title, kind: p.kind || 'streak', startAmount: p.startAmount ? String(p.startAmount) : '', step: p.step ? String(p.step) : '', unit: p.unit || '', needsPhoto: !!p.needsPhoto, needsText: false });
// Neue Challenge in Schritten: die eigene Challenge mit Art und Einzelheiten (auf Wunsch aus der Liste „Inspiration“ vorgefüllt), dann der Zeitraum.
// Am Ende steht die Rückfrage mit Gruppe und Zeitraum. Erst „Ja, hinzufügen“ legt die Challenge an.
// Mit bearb (einer Challenge aus dem Zeitraum) wird dieselbe Maske zum Bearbeiten: Speichern statt Weiter, daneben Löschen.
const entwuerfe = new Map();
// Ein Entwurf lohnt das Merken, sobald etwas eingetragen ist
const entwurfVoll = e => !!(e.eigen.title.trim() || e.eigen.startAmount || e.eigen.unit || e.eigen.kind !== 'streak' || e.eigen.needsPhoto || e.eigen.needsText || e.schritt === 'wann');
function neueChallenge(g, lieber = null, vorab = null, danach = null, bearb = null) {
  // Nur die leere „Neue Challenge“ merkt sich einen Entwurf, nicht das Bearbeiten und nicht eine Idee aus der Inspiration
  const merk = !bearb && !vorab, alt = merk ? entwuerfe.get(g.id) : null;
  const leer = () => ({ schritt: 'eigen', p: null, eigen: { title: '', kind: 'streak', startAmount: '', step: '', unit: '', needsPhoto: false, needsText: false, teasing: true }, z: null, frei: { an: false, von: null, bis: null, monat: g.today.slice(0, 7) } });
  const d = el('dialog', 'frage'), e = alt || leer();
  const fertig = () => { e.fertig = true; entwuerfe.delete(g.id); };
  const wahlKnopf = (name, text, an, tun) => { const b = knopf('option', '', null, tun); b.append(el('span', 'name', name), el('span', 'wort', text)); b.setAttribute('aria-pressed', String(an)); return b; };
  if (vorab) Object.assign(e.eigen, ausPool(vorab));
  if (bearb) Object.assign(e.eigen, { title: bearb.title, kind: bearb.kind, startAmount: bearb.startAmount || '', step: bearb.step || '', unit: bearb.unit || '', needsPhoto: bearb.needsPhoto, needsText: bearb.needsText, teasing: bearb.teasing });
  const male = () => {
    const teile = [];
    if (e.schritt === 'was') {
      teile.push(el('p', 'satz', 'Inspiration'));
      e.thema = e.thema || themen[0]?.id;
      const reiter = el('div', 'chips zeiten rollt'), liste = el('div', 'chips ideenliste');
      for (const t of themen) { const b = knopf('chip', t.name, null, () => { e.thema = t.id; male(); }); b.setAttribute('aria-pressed', String(t.id === e.thema)); reiter.append(b); }
      for (const p of pool.filter(x => !themen.length || x.topic === e.thema)) liste.append(knopf('chip', `${p.icon || ''} ${p.title}`.trim(), null, () => { Object.assign(e.eigen, ausPool(p)); e.schritt = 'eigen'; male(); }));
      teile.push(reiter, liste);
      const reihe = el('div', 'tun'); reihe.append(knopf('link', 'Zurück', null, () => { e.schritt = 'eigen'; male(); }));
      teile.push(reihe);
    } else if (e.schritt === 'eigen') {
      const form = el('form'), x = e.eigen, arten = el('div', 'optionen'), mehr = el('div');
      form.append(el('p', 'satz', bearb ? 'Challenge bearbeiten' : 'Neue Challenge'));
      if (entwuerfe.get(g.id) === e) { const z = el('p', 'wort hell entwurf', 'Dein Entwurf von vorhin. '); z.append(knopf('link', 'Verwerfen', null, () => { entwuerfe.delete(g.id); Object.assign(e, leer()); male(); })); form.append(z); }
      const titel = feld(form, 'Name', 'text', x.title, { maxLength: 60, required: true, placeholder: 'z. B. Treppen steigen' });
      // Das Ziel als Wahl und als Satz zum Ausfüllen: nur abhaken, jeden Tag dieselbe Zahl oder jeden Tag mehr
      x.ziel = x.ziel || (x.startAmount ? (+x.step ? 'mehr' : 'fest') : 'ohne');
      const ziele = el('div', 'chips gleich'), satz = el('div', 'zielsatz'), schau = el('p', 'wort schau');
      const zahlFeld = (wert, name, mehr2) => { const i = el('input', 'kurzfeld'); Object.assign(i, { type: 'text', value: wert, inputMode: 'numeric', autocomplete: 'off', required: true, placeholder: mehr2.placeholder || '' }); i.setAttribute('aria-label', name);
        const pruefe = () => { const n = ganzeZahl(i.value); i.setCustomValidity(!i.value.trim() || (n >= 1 && n <= mehr2.max) ? '' : `Eine ganze Zahl von 1 bis ${mehr2.max.toLocaleString('de-DE')}`); };
        i.addEventListener('input', pruefe); pruefe(); return i; };
      let menge = null, schritt = null, einheit = null;
      const vorschau = () => {
        const a = ganzeZahl(menge?.value), k = x.ziel === 'mehr' ? ganzeZahl(schritt?.value) || 0 : 0, was = einheit?.value.trim() || titel.value.trim() || '…';
        schau.textContent = !a ? '' : k ? `Tag 1: ${a}, Tag 2: ${a + k}, Tag 3: ${a + 2 * k} … Tag 30: ${a + 29 * k} ${was}` : `Jeden Tag ${a} ${was}`;
      };
      const zeigZiel = () => {
        const alt = { a: menge?.value ?? x.startAmount, k: schritt?.value ?? x.step, e: einheit?.value ?? x.unit };
        ziele.replaceChildren(...[['ohne', 'Nur abhaken'], ['fest', 'Feste Zahl'], ['mehr', 'Jeden Tag mehr']].map(([wert, name]) => { const b = knopf('chip', name, null, () => { x.ziel = wert; zeigZiel(); }); b.setAttribute('aria-pressed', String(x.ziel === wert)); return b; }));
        menge = schritt = einheit = null;
        if (x.ziel === 'ohne') { satz.replaceChildren(); schau.textContent = ''; return; }
        menge = zahlFeld(alt.a, x.ziel === 'mehr' ? 'Zahl am ersten Tag' : 'Zahl pro Tag', { max: 1000000, placeholder: '10' });
        einheit = el('input', 'wasfeld'); Object.assign(einheit, { type: 'text', value: alt.e, maxLength: 20, placeholder: 'was? z. B. Minuten' }); einheit.setAttribute('aria-label', 'Einheit');
        const z1 = el('div', 'zeile1'); z1.append(el('span', '', x.ziel === 'mehr' ? 'Start mit' : 'Jeden Tag'), menge, einheit);
        satz.replaceChildren(z1);
        if (x.ziel === 'mehr') { schritt = zahlFeld(ganzeZahl(alt.k) ? alt.k : '1', 'Jeden Tag mehr', { max: 100000 }); const z2 = el('div', 'zeile1'); z2.append(el('span', '', 'und jeden Tag'), schritt, el('span', '', 'mehr')); satz.append(z2); }
        for (const f of [menge, schritt, einheit]) f?.addEventListener('input', vorschau);
        vorschau();
      };
      titel.addEventListener('input', vorschau);
      mehr.append(el('div', 'marke oben', 'Ziel'), ziele, satz, schau);
      zeigZiel();
      const [fl, foto] = schalter('Braucht ein Foto', x.needsPhoto), [tl, braucht] = schalter('Braucht einen Text', x.needsText), [nl, necken] = schalter('Anstupsen erlaubt', x.teasing);
      mehr.append(fl, tl);
      const lies = e.lies = () => Object.assign(x, { title: titel.value, startAmount: x.ziel === 'ohne' ? '' : ganzeZahl(menge.value) || '', step: x.ziel === 'mehr' ? ganzeZahl(schritt.value) || '' : '', unit: x.ziel === 'ohne' ? '' : einheit.value, needsPhoto: foto.checked, needsText: braucht.checked, teasing: necken.checked });
      const zeigArt = () => { arten.replaceChildren(wahlKnopf('Etwas tun', 'Jeden Tag abhaken', x.kind === 'streak', () => { x.kind = 'streak'; zeigArt(); }), wahlKnopf('Etwas lassen', 'Am Tag danach bestätigen', x.kind === 'anti', () => { x.kind = 'anti'; zeigArt(); })); mehr.hidden = x.kind === 'anti'; };
      zeigArt();
      const weiter = el('button', 'haken', bearb ? 'Speichern' : 'Weiter'), reihe = el('div', 'tun'), fehler = el('p', 'meldung'); weiter.type = 'submit';
      fehler.setAttribute('role', 'alert'); fehler.hidden = true;
      reihe.append(bearb ? knopf('leicht', bearb.state === 'upcoming' ? 'Absagen' : 'Löschen', 'tonne', () => { d.close(); frageLoeschen(bearb); })
        : knopf('leicht', 'Inspiration', 'funke', () => { lies(); e.schritt = 'was'; male(); }), weiter, knopf('link', 'Abbrechen', null, () => d.close()));
      // Die Art steht fest, sobald die Challenge läuft
      form.append(...(bearb && bearb.state !== 'upcoming' ? [] : [el('div', 'marke oben', 'Art'), arten]), mehr, nl, fehler, reihe);
      form.addEventListener('submit', async ev => {
        ev.preventDefault(); lies();
        if (!bearb) { e.p = { title: x.title.trim(), eigen: true, kind: x.kind }; e.schritt = 'wann'; return male(); }
        weiter.disabled = true;
        try { await ruf('PUT', `/api/challenges/${bearb.id}`, { title: x.title, kind: x.kind, unit: x.unit, startAmount: +x.startAmount || 0, step: +x.step || 0, needsPhoto: x.needsPhoto, needsText: x.needsText, teasing: x.teasing }); merke.clear(); d.close(); await lade(); zeige(); }
        catch (fe) { fehler.textContent = fe.message; fehler.hidden = false; weiter.disabled = false; }
      });
      teile.push(form);
    } else {
      const zs = zeitraeume(g, e.p), wahl = el('div', 'chips zeiten rollt'), warn = el('p', 'hinweis'), fehler = el('p', 'meldung'), reihe = el('div', 'tun'), f = e.frei;
      e.z = zs.find(x => x.period === e.z?.period) || zs.find(x => x.period === lieber && !x.doppelt) || zs.find(x => !x.doppelt && !x.dazu.length) || zs.find(x => !x.doppelt) || zs[0];
      // Eigene Tage: gilt erst, wenn erster und letzter Tag gewählt sind
      const z = f.an ? (f.von && f.bis ? lage(g, e.p, { startDay: f.von, endDay: f.bis }) : null) : e.z, anti = (e.p.kind || 'streak') === 'anti';
      const chip = (text, an, tun) => { const b = knopf('chip', text, null, tun); b.setAttribute('aria-pressed', String(an)); return b; };
      for (const x of zs) wahl.append(chip(x.text, !f.an && x === e.z, () => { f.an = false; e.z = x; male(); }));
      wahl.prepend(chip('Eigene Tage', f.an, () => { f.an = true; male(); }));
      wahl.prepend(wahl.children[1]);
      warn.textContent = !z ? '' : z.doppelt ? `„${e.p.title}“ läuft in der Zeit schon.`
        : z.dazu.length ? `Dann läuft auch ${z.dazu.map(c => `„${c.title}“ (bis ${kurz(c.endDay)})`).join(' und ')}.` : '';
      warn.hidden = !warn.textContent; fehler.setAttribute('role', 'alert'); fehler.hidden = true;
      const wasGenau = () => { const x = e.eigen; return { title: x.title, kind: x.kind, unit: x.unit, startAmount: +x.startAmount || 0, step: +x.step || 0, needsPhoto: x.needsPhoto, needsText: x.needsText, teasing: x.teasing }; };
      const wannGenau = () => f.an ? { startDay: z.startDay, days: tageBis(z.startDay, z.endDay) + 1 } : { period: z.period };
      const ja = knopf('haken', 'Hinzufügen', 'haken', async () => {
        ja.disabled = true;
        try { await ruf('POST', `/api/groups/${g.id}/challenges`, { ...wasGenau(), ...wannGenau() }); fertig(); merke.clear(); d.close(); await lade(); danach ? danach() : zeige(); }
        catch (fe) { fehler.textContent = fe.message; fehler.hidden = false; ja.disabled = false; }
      });
      ja.disabled = !z || z.doppelt;
      // Vorschlagen statt gleich anlegen: Das geht für alle, auch für die, die keine Challenge starten dürfen
      const vor = knopf(g.can.edit ? 'leicht' : 'haken', 'Vorschlagen', 'daumen', async () => {
        vor.disabled = true;
        try { await ruf('POST', `/api/groups/${g.id}/suggestions`, { ...wasGenau(), ...wannGenau() }); fertig(); merke.clear(); d.close(); await lade(); danach ? danach() : zeige(); }
        catch (fe) { fehler.textContent = fe.message; fehler.hidden = false; vor.disabled = false; }
      });
      vor.disabled = !z || z.doppelt || z.startDay < g.today;
      reihe.append(...(g.can.edit ? [ja, vor] : [vor]), knopf('link', 'Zurück', null, () => { e.schritt = 'eigen'; male(); }));
      teile.push(el('p', 'satz', !z ? `Wann läuft „${e.p.title}“?` : `„${e.p.title}“ ${z.monat ? `für ${z.monat}` : z.startDay === z.endDay ? `am ${kurz(z.startDay)}` : `vom ${spanne(z.startDay, z.endDay)}`} ${g.can.edit ? 'hinzufügen' : 'vorschlagen'}?`),
        ...(anti ? [el('p', 'wort hell', 'Ihr bestätigt jeden Tag den Tag davor.')] : []), wahl, ...(f.an ? [tageWahl(g, f, male)] : []), warn, fehler, reihe);
    }
    const links = d.querySelector('.zeiten')?.scrollLeft;
    d.replaceChildren(...teile);
    benenne(d);
    if (links) d.querySelector('.zeiten')?.scrollTo(links, 0);
  };
  // Schließen (Abbrechen, Esc, Zurück, Tipp daneben) wirft nichts weg: Der Entwurf wartet je Gruppe, bis er angelegt oder verworfen ist
  d.addEventListener('close', () => {
    if (merk && !e.fertig) { if (e.schritt === 'eigen') e.lies?.(); e.lies = null; entwurfVoll(e) ? entwuerfe.set(g.id, e) : entwuerfe.delete(g.id); }
    d.remove();
  });
  male(); document.body.append(d); benenne(d); d.showModal();
}
// Knopf „Neue Challenge“ mit einer Zeile dazu, warum er da steht
function planen(g, titel, text, lieber = null) {
  const kasten = hinweisKarte(titel, text);
  kasten.append(knopf('haken schmal', 'Neue Challenge', 'plus', () => neueChallenge(g, lieber)));
  return kasten;
}
// Hinweis, wenn in einer Gruppe nichts läuft oder die letzte Challenge in den nächsten Tagen endet und danach nichts geplant ist
function ausblick(g, kurzForm = false) {
  if (!g.plan.length) return g.can.edit ? planen(g, `${g.name} hat noch keine Challenge`, 'Such aus, was ihr macht. Es geht von heute bis zum Ende des Zeitraums.', 0) : hinweisKarte(`${g.name} hat noch keine Challenge`, 'Starten können sie in dieser Gruppe nur Admins.');
  const ende = g.plan.map(c => c.endDay).sort().at(-1), rest = tageBis(g.today, ende);
  if (rest > 7) return null;
  const wann = rest === 0 ? 'Heute' : rest === 1 ? 'Morgen' : `Am ${kurz(ende)}`, titel = `${wann} endet die letzte Challenge von ${g.name}`;
  if (kurzForm) {
    // Auf Heute nur eine Zeile: Abhaken geht vor Planen
    const z = el('div', 'merk'); const naechster = g.periods?.[1], leer = naechster && g.period?.kind === 'month' ? `${monatName(naechster.start)} ist noch leer` : `Nach dem ${kurz(ende)} ist noch nichts geplant`;
    z.append(el('span', '', stand.groups.length > 1 ? `${g.name}: ${leer}` : leer));
    if (g.can.edit) z.append(knopf('link', 'Planen', null, () => neueChallenge(g, 1)));
    return z;
  }
  return g.can.edit ? planen(g, titel, 'Für danach ist noch nichts geplant. Such jetzt schon aus, womit es weitergeht.', 1) : hinweisKarte(titel, 'Für danach ist noch nichts geplant. Starten können neue Challenges in dieser Gruppe nur Admins.');
}
function hinweisKarte(titel, text) { const k = el('div', 'leer'); k.append(el('div', 'titel', titel)); if (text) k.append(el('p', 'wort hell', text)); return k; }
// Challenge loswerden: beenden und die Einträge behalten (vorausgewählt) oder ganz löschen, dann sind auch die Einträge weg
// Stift an einer Challenge: öffnet die Maske zum Bearbeiten
function cstift(g, c) {
  const b = knopf('rund flach cstift', '', 'stift', () => neueChallenge(g, null, null, null, c));
  b.setAttribute('aria-label', `„${c.title}“ bearbeiten`); b.title = 'Bearbeiten';
  return b;
}
function frageLoeschen(c) {
  const d = el('dialog', 'frage'), wahl = el('div', 'optionen'), warn = el('p', 'hinweis warn'), fehler = el('p', 'meldung'), reihe = el('div', 'tun'), vorbei = c.state === 'done';
  let weg = vorbei;
  const ja = knopf('haken', '', null, async () => {
    ja.disabled = true;
    try { await ruf('DELETE', `/api/challenges/${c.id}${weg ? '?entries=delete' : ''}`); merke.clear(); d.close(); await lade(); zeige(); }
    catch (x) { fehler.textContent = x.message; fehler.hidden = false; ja.disabled = false; }
  });
  const male = () => {
    const opt = (name, text, wert) => { const b = knopf('option', '', null, () => { weg = wert; male(); }); b.append(el('span', 'name', name), el('span', 'wort', text)); b.setAttribute('aria-pressed', String(weg === wert)); return b; };
    wahl.replaceChildren(...(vorbei ? [] : [opt(c.state === 'upcoming' ? 'Absagen' : 'Beenden, Einträge behalten', c.state === 'upcoming' ? 'Sie startet dann nicht' : 'Gestern war dann der letzte Tag', false)]), opt('Ganz löschen', 'Mit allen Einträgen und Fotos', true));
    warn.textContent = weg ? `${c.entries ? `${mz(c.entries, 'Eintrag', 'Einträge')} von euch ${c.entries === 1 ? 'ist' : 'sind'} dann weg` : 'Alle Einträge dazu sind dann weg'}, auch aus Kalender und Serie. Das lässt sich nicht zurückholen.` : '';
    warn.hidden = !weg; ja.textContent = weg ? 'Endgültig löschen' : c.state === 'upcoming' ? 'Absagen' : 'Beenden'; ja.classList.toggle('gefahr', weg);
  };
  fehler.setAttribute('role', 'alert'); fehler.hidden = true;
  reihe.append(ja, knopf('link', 'Abbrechen', null, () => d.close()));
  d.append(el('h2', '', c.title), el('p', 'satz', vorbei ? 'Diese Challenge löschen?' : 'Was soll mit der Challenge passieren?'), wahl, warn, fehler, reihe);
  d.addEventListener('close', () => d.remove());
  male(); document.body.append(d); benenne(d); d.showModal();
}

// Vorschau der Einladung: Wer den Link hat, sieht vor dem Anmelden, welche Gruppe es ist und was dort läuft.
// Der Server gibt dafür nie Mitglieder heraus. Ohne Netz bleibt es beim Satz ohne Vorschau.
// Der Code geht im Körper der Anfrage, nicht in der Adresse. Eine Antwort gilt kurz und wird beim nächsten Öffnen
// und bei jedem Öffnen der Seite neu geholt: Ein ersetzter Link soll nicht weiter wie gültig aussehen. Solange zeigt die Seite den alten Stand.
const schau = new Map(), schauHolt = new Set(), SCHAU_MS = 30000;
function vorschau(code) {
  const da = schau.get(code);
  if ((!da || Date.now() - da.um > SCHAU_MS) && !schauHolt.has(code)) {
    schauHolt.add(code);
    // „Gilt nicht mehr“ heißt nur die Antwort des Servers zu genau diesem Code, kein anderes 404
    ruf('POST', '/api/invite', { code }).then(v => v, e => e.code === 'invite_not_found' ? { weg: true } : null).then(v => {
      schauHolt.delete(code);
      const vorher = JSON.stringify(da?.v ?? null);
      if (v) schau.set(code, { v, um: Date.now() });
      if (v && JSON.stringify(v) !== vorher && location.hash.toLowerCase() === '#join=' + code.toLowerCase()) zeige();
    });
  }
  return da?.v ?? null;
}
function einladungBild(v) {
  if (v.weg) return [];
  const c = v.challenge, zeile = el('div', 'einl'), text = el('div', 'einltext');
  if (c) { const r = ring({ id: c.title, days: c.days, day: c.day, color: c.color }, { days: '1'.repeat(c.day - 1) }); r.classList.add('mini', farbe({ id: c.title, color: c.color })); zeile.append(r); }
  text.append(el('div', 'name', v.name), el('div', 'wort', [v.members === 1 ? '1 Person' : `${v.members} Leute`, c ? `„${c.title}“, Tag ${c.day} von ${c.days}` : 'gerade läuft keine Challenge'].join(' · ')));
  zeile.append(text);
  return [zeile, el('p', 'einlregel', 'Jeden Tag ein Punkt, wer fehlt, hat ein Loch.')];
}
// Wer über einen Einladungslink kommt und sich erst anmelden muss, landet danach wieder bei der Einladung
const MERK = 'einladung';
function heute() {
  const cs = stand.challenges, teile = [];
  const beitritt = location.hash.match(/^#join=([a-z0-9]{4,20})$/i)?.[1];
  if (meldung) { const m = el('p', 'meldung', meldung); m.setAttribute('role', 'alert'); teile.push(m); }
  // Abhaken geht vor Planen: Läuft etwas, ist der Hinweis auf den leeren nächsten Zeitraum nur eine Zeile
  const hinweise = echt && cs.length ? stand.groups.map(g => ausblick(g, g.plan.length > 0)).filter(Boolean) : [];
  if (beitritt) {
    const kasten = el('div', 'leer');
    const v = vorschau(beitritt);
    kasten.append(el('h1', '', 'Du bist eingeladen'), ...(v ? einladungBild(v) : []), el('div', '', v?.weg ? 'Dieser Einladungslink gilt nicht mehr. Lass dir einen neuen schicken.' : echt ? 'Tritt der Gruppe bei und mach mit.' : v ? 'Melde dich kurz an, danach bist du direkt in der Gruppe.' : 'Deine Leute warten schon. Melde dich kurz an, danach bist du direkt in der Gruppe.'));
    if (v?.weg) { teile.push(kasten); return void setze(...teile); }
    if (!echt) { sessionStorage.setItem(MERK, beitritt); const a = el('a', 'haken schmal', 'Anmelden und beitreten'); a.href = '#anmelden'; kasten.append(a); }
    if (echt) {
      const eigen = stand.groups.length ? null : nameFeld(kasten);
      kasten.append(knopf('haken', 'Beitreten', 'haken', () => tu(async () => { if (eigen) await merkeName(eigen.value); await ruf('POST', '/api/join', { code: beitritt }); history.replaceState(null, '', '/#heute'); })));
    }
    teile.push(kasten);
  } else if (cs.length === 1) { const merke = el('div', 'merkliste'); merke.append(...hinweise); teile.push(gruss(), ...pushFrage(cs), ...gross(cs[0]), ...installKarte(cs), merke); }
  else if (cs.length) teile.push(gruss(false), ...meinTag(cs, hinweise));
  else {
    teile.push(gruss());
    const kommt = stand.groups.flatMap(g => g.plan.map(c => ({ ...c, gruppe: g.name }))).sort((a, b) => a.startDay < b.startDay ? -1 : 1)[0];
    if (!stand.groups.length) teile.push(hinweisKarte('Noch keine Gruppe', 'Leg eine an, allein oder mit deinen Leuten. Oder lass dir einen Einladungslink schicken.'));
    else if (kommt) teile.push(hinweisKarte(`„${kommt.title}“ startet am ${kurz(kommt.startDay)}`, `In ${kommt.gruppe}. Bis dahin gibt es hier nichts abzuhaken.`));
  }
  if (echt && !beitritt) {
    if (!cs.length) for (const g of stand.groups) { const a = ausblick(g); if (a) teile.push(a); }
    if (!cs.length) for (const g of stand.groups) if (g.inviteCode) teile.push(einladung(g));
    if (!stand.groups.length) teile.push(neueGruppe());
  }
  setze(...teile);
}
const mz = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const tagText = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
function schalter(text, an) {
  const l = el('label', 'schalter'), k = el('input'); k.type = 'checkbox'; k.checked = an;
  l.append(k, el('span', '', text));
  return [l, k];
}
function feld(form, text, typ, wert, mehr = {}) {
  const id = 'f' + Math.random().toString(36).slice(2, 8), l = el('label', 'marke', text), i = el('input');
  l.htmlFor = id; Object.assign(i, { id, type: typ, value: wert, ...mehr });
  form.append(l, i);
  return i;
}
// Monatskalender der Gruppe: Umschalter Ich oder Gruppe, ein Tipp auf einen Tag zeigt, wer was abgehakt hat
const WOCHE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const monatText = m => new Date(m + '-15T12:00:00').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const monatPlus = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
async function monat(g, z) {
  const k = await hol(`/api/groups/${g.id}/calendar${z.monat ? '?month=' + z.monat : ''}`).catch(() => null), kasten = el('div', 'kalender');
  if (!k) { kasten.append(el('p', 'wort', 'Der Kalender lässt sich gerade nicht laden.')); return kasten; }
  z.monat = k.month;
  const kopf = el('div', 'kkopf'), blatt = el('div', 'tun eng'), wahl = el('div', 'wahl'), raster = el('div', 'monat');
  const zurueck = knopf('klein hell', '‹', null, () => { z.monat = monatPlus(k.month, -1); z.tag = null; zeige(); }), vor = knopf('klein hell', '›', null, () => { z.monat = monatPlus(k.month, 1); z.tag = null; zeige(); });
  zurueck.setAttribute('aria-label', 'Monat davor'); vor.setAttribute('aria-label', 'Monat danach');
  blatt.append(zurueck, el('h2', '', monatText(k.month)), vor);
  for (const [wer, text] of [['ich', 'Ich'], ['gruppe', 'Gruppe']]) {
    const b = knopf('klein hell', text, null, () => { z.wer = wer; zeige(); });
    b.setAttribute('aria-pressed', String(z.wer === wer)); wahl.append(b);
  }
  kopf.append(blatt, wahl);
  for (const w of WOCHE) raster.append(el('span', 'wt', w));
  for (let i = 0; i < k.offset; i++) raster.append(el('span'));
  for (const t of k.days) {
    const stufe = z.wer === 'ich' ? t.mineLevel : t.groupLevel, b = knopf('t s' + stufe + (t.day === k.today ? ' heute' : '') + (t.day === z.tag ? ' auf' : ''), String(+t.day.slice(8)), null, () => { z.tag = z.tag === t.day ? null : t.day; zeige(); });
    b.setAttribute('aria-label', `${tagText(t.day)}: ${z.wer === 'ich' ? `${t.mine} von ${t.open}` : `${t.done} von ${t.possible}`} abgehakt`);
    b.disabled = t.day > k.today || !t.open;
    raster.append(b);
  }
  kasten.append(kopf, raster);
  const t = k.days.find(x => x.day === z.tag);
  if (t) {
    const liste = el('ul', 'liste');
    t.entries.forEach((e, i) => liste.append(karte({ name: e.name, me: e.me, at: e.at, note: `${e.challenge}${e.note ? ': ' + e.note : ''}`, photo: e.photo }, i)));
    kasten.append(el('h3', 'titel', `${tagText(t.day)}: ${t.done} von ${t.possible} abgehakt`), t.entries.length ? liste : el('p', 'wort', 'An dem Tag hat niemand abgehakt.'));
  }
  return kasten;
}
async function fotoWand(g) {
  const { photos } = await hol(`/api/groups/${g.id}/photos`).catch(() => ({ photos: [] })), teile = [];
  teile.push(el('p', 'wort', photos.length ? mz(photos.length, 'Foto', 'Fotos') : 'Noch keine Fotos. Sie erscheinen hier, sobald jemand mit Bild abhakt.'));
  for (const tag of [...new Set(photos.map(f => f.day))]) {
    const raster = el('div', 'raster');
    for (const f of photos.filter(x => x.day === tag)) {
      const kachel = el('figure', 'kachel');
      kachel.append(foto(f.photo, f.me ? 'dir' : f.name, ''), el('figcaption', '', f.note ? `${f.me ? 'Du' : f.name}: ${f.note}` : f.me ? 'Du' : f.name));
      raster.append(kachel);
    }
    teile.push(el('h2', 'titel', tagText(tag)), raster);
  }
  return teile;
}
// Leute und Verwaltung einer Gruppe: wer dabei ist, was läuft, einladen, umbenennen, gehen
const ZUSTAND = { running: 'läuft', upcoming: 'kommt', done: 'vorbei' };
async function verwaltung(g, z) {
  const d = await hol(`/api/groups/${g.id}`).catch(() => null);
  if (!d) return [el('p', 'wort', 'Die Gruppe lässt sich gerade nicht laden.')];
  const leute = el('ul', 'liste');
  d.members.forEach((p, i) => {
    const li = karte({ name: p.name, me: p.me, at: p.admin ? 'Admin' : '', note: `${p.checkins} Mal abgehakt` }, i);
    // Admins ernennen weitere Admins und nehmen Leute raus
    if (d.can.admin && !p.me) {
      const reihe = el('div', 'rechte');
      // Admins dürfen andere entfernen und die Gruppe ändern: wie jede heikle Aktion erst nach einem zweiten Tipp
      reihe.append(sicher(p.admin ? 'Admin entziehen' : 'Zum Admin machen', p.admin ? `${p.name} die Admin-Rechte nehmen?` : `${p.name} wirklich zum Admin machen?`, () => tu(() => ruf('PUT', `/api/groups/${g.id}/members/${p.id}`, { admin: !p.admin }))),
        sicher('Entfernen', `${p.name} wirklich entfernen?`, () => tu(() => ruf('DELETE', `/api/groups/${g.id}/members/${p.id}`))));
      li.querySelector('.text').append(reihe);
    }
    leute.append(li);
  });
  const teile = [...(d.image || d.can.edit ? [bildZeile(g, d)] : []), el('h2', 'titel', mz(d.members.length, 'Person', 'Leute')), leute];
  if (d.challenges.length) {
    const liste = el('ul', 'liste');
    for (const c of d.challenges) {
      const li = el('li', 'karte' + (c.state === 'done' ? ' matt' : '')), text = el('div', 'text');
      const wann = c.state === 'running' ? `Tag ${c.day} von ${c.days}` : c.state === 'upcoming' ? `ab ${tagText(c.startDay)}` : mz(c.days, 'Tag', 'Tage');
      text.append(el('div', 'name', c.title), el('div', 'wort', `${ZUSTAND[c.state]}, ${wann}`));
      li.append(text);
      if (d.can.edit) li.append(knopf('link', c.state === 'running' ? 'Beenden' : c.state === 'upcoming' ? 'Absagen' : 'Löschen', null, () => frageLoeschen(c)));
      liste.append(li);
    }
    teile.push(el('h2', 'titel', 'Challenges'), liste);
  }
  if (d.inviteCode) teile.push(einladung(d, sicher('Neuer Link', 'Alter Link gilt dann nicht mehr. Sicher?', () => tu(() => ruf('POST', `/api/groups/${g.id}/invite`, {})))));
  if (d.can.admin) {
    const kasten = el('div', 'leer');
    const [el1, einladen] = schalter('Alle dürfen einladen', d.inviteBy === 'all'), [el2, aendern] = schalter('Alle dürfen Challenges starten', d.editBy === 'all');
    einladen.addEventListener('change', () => tu(() => ruf('PUT', `/api/groups/${g.id}`, { inviteBy: einladen.checked ? 'all' : 'admins' })));
    aendern.addEventListener('change', () => tu(() => ruf('PUT', `/api/groups/${g.id}`, { editBy: aendern.checked ? 'all' : 'admins' })));
    kasten.append(el1, el2);
    teile.push(kasten);
    // Rhythmus: monatlich oder alle n Tage. Laufende Challenges bleiben, die Änderung gilt ab dem nächsten Zeitraum.
    const takt = el('form', 'leer'), [ml, monatlich] = schalter('Jeden Monat neue Challenges', d.period.kind === 'month'), eigen = el('div', 'eigen-takt');
    const tage = feld(eigen, 'Neuer Zeitraum alle so viele Tage', 'number', d.period.days, { min: 2, max: 366, required: true, inputMode: 'numeric' });
    const sp = el('button', 'haken schmal', 'Speichern'); sp.type = 'submit'; eigen.append(sp);
    eigen.hidden = monatlich.checked;
    monatlich.addEventListener('change', () => { eigen.hidden = monatlich.checked; if (monatlich.checked) tu(() => ruf('PUT', `/api/groups/${g.id}`, { period: 'month' })); });
    takt.addEventListener('submit', x => { x.preventDefault(); tu(() => ruf('PUT', `/api/groups/${g.id}`, { period: 'days', periodDays: +tage.value })); });
    takt.append(ml, eigen, el('div', 'wort lang', 'Gilt ab dem nächsten Zeitraum.'));
    teile.push(takt);
  }
  if (d.can.edit) {
    const name = formular('Gruppe umbenennen', 'Neuer Name', 'Speichern', neu => tu(() => ruf('PUT', `/api/groups/${g.id}`, { name: neu })));
    name.querySelector('input').value = d.name;
    teile.push(name);
  }
  const allein = d.members.length === 1, raus = el('div', 'tun');
  raus.append(sicher('Gruppe verlassen', allein ? 'Du bist allein hier, die Gruppe wird gelöscht. Sicher?' : 'Deine Einträge bleiben in der Gruppe. Sicher?', () => tu(async () => { await ruf('DELETE', `/api/groups/${g.id}/membership`); gewaehlt = null; })));
  teile.push(raus);
  return teile;
}
// Die Runde der Gruppe: ein Zeitraum mit seinen Challenges, zum Blättern. Was läuft, hat den großen Ring zum Abhaken,
// was kommt oder vorbei ist, einen kleinen. Ein leerer Zeitraum lädt zum Planen ein.
async function runde(g, z) {
  const r = await hol(`/api/groups/${g.id}/periods/${z.versatz || 0}`).catch(() => null);
  // Die Nachbarn schon mal holen, damit das Blättern sofort da ist
  for (const n of [-1, 1]) hol(`/api/groups/${g.id}/periods/${(z.versatz || 0) + n}`).catch(() => {});
  if (!r) return [el('p', 'hinweis', 'Der Zeitraum lässt sich gerade nicht laden.')];
  const kopf = el('div', 'rkopf'), mitte = el('div', 'rmitte'), teile = [kopf];
  const blatt = (text, n, marke) => { const b = knopf('rund flach', text, null, () => { z.versatz = (z.versatz || 0) + n; z.neu = false; bewege(); zeige(); }); b.setAttribute('aria-label', marke); return b; };
  const rest = tageBis(r.today, r.end), wie = r.state === 'running' ? (rest === 0 ? 'letzter Tag' : `noch ${mz(rest, 'Tag', 'Tage')}`) : r.state === 'upcoming' ? `ab ${kurz(r.start)}` : 'vorbei';
  mitte.append(el('h2', '', ganzerMonat(r) ? `${monatName(r.start)} ${r.start.slice(0, 4)}` : zeitText(r)), el('div', 'wort', wie));
  kopf.append(blatt('‹', -1, 'Zeitraum davor'), mitte, blatt('›', 1, 'Zeitraum danach'));
  if (z.versatz) { const b = knopf('link', 'Zurück zu jetzt', null, () => { z.versatz = 0; bewege(); zeige(); }); b.classList.add('jetzt'); teile.push(b); }
  // Kalender und Fotos klappen direkt unter dem Zeitraum auf
  const klapp = el('div', 'wahl klapp');
  for (const [was, text] of [['kalender', 'Kalender'], ['fotos', 'Fotos']]) {
    const b = knopf('klein hell', text, null, () => { z.auf = z.auf === was ? null : was; if (z.auf === 'kalender') { z.monat = r.start.slice(0, 7); z.tag = null; } zeige(); });
    b.setAttribute('aria-expanded', String(z.auf === was)); b.setAttribute('aria-pressed', String(z.auf === was)); klapp.append(b);
  }
  teile.push(klapp);
  if (z.auf === 'kalender') teile.push(await monat(g, z)); else if (z.auf === 'fotos') teile.push(...await fotoWand(g));
  // Mehrere Challenges im Zeitraum: eine ist zu sehen, gewechselt wird per Tipp auf den Namen, mit den Pfeiltasten oder per Wischen.
  // Jede hat ihre Farbe, und beim Wechsel schiebt sich die neue von der Seite herein, damit man den Wechsel auch merkt.
  const cs = r.challenges, c = cs.find(x => x.id === z.wahl) || cs.find(x => stand.challenges.some(v => v.id === x.id && !v.done)) || cs[0], buehne = el('div', 'wechsel');
  const nr = cs.indexOf(c), zu = i => { if (i < 0 || i >= cs.length || i === nr) return false; z.von = { farbe: farbe(c), richtung: i > nr ? 'r' : 'l' }; z.wahl = cs[i].id; bewege(); zeige(); return true; };
  if (c) {
    // Die gezeigte Challenge bleibt stehen, auch wenn sie gerade abgehakt wurde
    z.wahl = c.id;
    buehne.classList.add('ton', farbe(c));
    if (bewegt && z.von) { const schleier = el('span', `schleier ${z.von.farbe}`); schleier.setAttribute('aria-hidden', 'true'); buehne.classList.add('von-' + z.von.richtung); buehne.append(schleier); }
    z.von = null;
  }
  if (cs.length > 1) {
    const namen = el('div', 'wahl rollt reiter'); namen.setAttribute('role', 'tablist'); namen.setAttribute('aria-label', 'Challenges in diesem Zeitraum');
    cs.forEach((x, i) => {
      const offen = stand.challenges.some(v => v.id === x.id && !v.done), b = knopf(`klein hell ${farbe(x)}` + (offen ? ' offen' : stand.challenges.some(v => v.id === x.id) ? ' durch' : ''), x.title, null, () => zu(i));
      b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(x === c)); b.setAttribute('aria-pressed', String(x === c)); b.tabIndex = x === c ? 0 : -1; if (x === c) b.dataset.gewaehlt = '1';
      namen.append(b);
    });
    namen.addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); z.fokus = true; zu(nr + (e.key === 'ArrowRight' ? 1 : -1)); } });
    teile.push(namen);
    // Am Rand schaut die Farbe der Nachbarn hervor: Da geht es weiter
    for (const [i, wo] of [[nr - 1, 'l'], [nr + 1, 'r']]) if (cs[i]) { const n = el('span', `nachbar ${wo} ${farbe(cs[i])}`); n.setAttribute('aria-hidden', 'true'); buehne.append(n); }
    // Wischen: Die Karte geht mit dem Finger mit. Senkrechtes Rollen hat Vorrang, und ganz am Bildschirmrand gehört die Geste dem Browser (Zurück).
    let x0 = null, y0 = 0, quer = null;
    const lass = () => { x0 = null; buehne.classList.remove('zieht'); buehne.style.removeProperty('translate'); buehne.style.removeProperty('opacity'); };
    buehne.addEventListener('touchstart', e => {
      const t = e.touches[0], rollt = e.target.closest?.('.rollt,.kreise,.punkte');
      if (e.touches.length > 1 || t.clientX < 24 || t.clientX > innerWidth - 24 || (rollt && rollt.scrollWidth > rollt.clientWidth)) return void (x0 = null);
      x0 = t.clientX; y0 = t.clientY; quer = null;
    }, { passive: true });
    buehne.addEventListener('touchmove', e => {
      if (x0 === null) return;
      const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
      if (quer === null && Math.abs(dx) + Math.abs(dy) > 10) { quer = Math.abs(dx) > 1.3 * Math.abs(dy); if (quer) buehne.classList.add('zieht'); }
      if (!quer) return;
      // Ohne Nachbarn in der Richtung gibt die Karte nur wenig nach
      const weit = cs[nr + (dx < 0 ? 1 : -1)] ? dx : dx / 10;
      buehne.style.setProperty('translate', `${weit.toFixed(0)}px 0`); buehne.style.setProperty('opacity', String(Math.max(.35, 1 - Math.abs(weit) / 320)));
    }, { passive: true });
    buehne.addEventListener('touchend', e => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, weiter = quer && Math.abs(dx) > 56; lass(); if (weiter) zu(nr + (dx < 0 ? 1 : -1)); }, { passive: true });
    buehne.addEventListener('touchcancel', lass, { passive: true });
  }
  if (c) {
    const voll = stand.challenges.find(x => x.id === c.id);
    if (voll) {
      buehne.append(...gross(voll, c.title));
      // Der Stift sitzt direkt am Namen der Challenge: umbenennen, verändern, und im Dialog unten löschen. Nur für die, die es dürfen.
      const name = buehne.querySelector('.vor.mittig');
      if (r.can.edit && name) { const huelle = el('span', 'cname', name.textContent); name.replaceChildren(huelle); huelle.append(cstift(g, c)); }
    }
    else {
      // Kommt noch oder ist vorbei: kleiner Ring mit meinem Verlauf
      const li = el('div', 'rkarte' + (c.state === 'done' ? ' matt' : '')), text = el('div', 'text'), klein = ring({ days: c.days, day: c.state === 'upcoming' ? 0 : c.days + 1 }, { done: false, days: c.mine });
      klein.classList.add('mini');
      const geschafft = [...c.mine].filter(x => x === '1').length, meine = [...c.mine].filter(x => x !== '-').length;
      text.append(el('div', 'name', c.title), el('div', 'wort', c.state === 'upcoming' ? `${c.startDay === r.start && c.endDay === r.end ? '' : spanne(c.startDay, c.endDay) + ', '}${mz(c.days, 'Tag', 'Tage')}${c.needsPhoto ? ', mit Foto' : ''}` : `${kurz(c.startDay)} bis ${kurz(c.endDay)}. Du hast ${geschafft} von ${mz(meine, 'Tag', 'Tagen')} geschafft.`));
      li.append(klein, text);
      if (r.can.edit) li.append(c.state === 'upcoming' ? cstift(g, c) : knopf('link', 'Löschen', null, () => frageLoeschen(c)));
      buehne.append(li);
    }
    teile.push(buehne);
  }
  // Planen und vorschlagen geht für jetzt und die nächsten zwölf Zeiträume
  const n = z.versatz || 0, wort = ganzerMonat(r) ? monatName(r.start) : 'diesen Zeitraum', ideen = r.suggestions || [];
  if (ideen.length) teile.push(vorschlaege(r));
  if (n >= 0 && n <= 12) {
    if (!r.can.edit) {
      if (!r.challenges.length && !ideen.length) teile.push(hinweisKarte(`Für ${wort} ist noch nichts geplant`));
      const b = knopf('haken', 'Challenge vorschlagen', 'daumen', () => neueChallenge(g, n)); b.classList.add('jetzt'); teile.push(b);
    }
    else if (r.challenges.length || ideen.length) { const b = knopf('link stark', 'Weitere Challenge', 'plus', () => neueChallenge(g, n)); b.classList.add('jetzt'); teile.push(b); }
    else teile.push(planen(g, `Für ${wort} ist noch nichts geplant`, n ? 'Such jetzt schon aus, womit es weitergeht.' : 'Such aus, was ihr macht. Es geht von heute bis zum Ende des Zeitraums.', n));
  } else if (!r.challenges.length) teile.push(hinweisKarte(r.state === 'done' ? 'In dem Zeitraum lief nichts' : 'Noch nichts geplant'));
  return teile;
}
// Vorschläge eines Zeitraums: wer dafür ist, ein Knopf zum Zustimmen, und für die, die starten dürfen, „Starten“.
// Der Daumen ist eine Stimme und sieht bewusst anders aus als der Haken zum Abhaken.
function vorschlaege(r) {
  const kasten = el('div', 'ideen');
  kasten.append(el('div', 'lage ikopf', 'Vorschläge'));
  for (const v of r.suggestions) {
    const k = el('div', 'idee'), text = el('div', 'text'), reihe = el('div', 'itun');
    const wann = v.startDay === r.start && v.endDay === r.end ? '' : spanne(v.startDay, v.endDay), von = v.own ? 'von dir' : v.by ? `von ${v.by}` : '';
    text.append(el('div', 'name', v.title), el('div', 'wort', [wann, von].filter(Boolean).join(' · ')));
    const b = knopf('chip dafuer', String(v.votes.length), 'daumen', () => tu(() => ruf(v.voted ? 'DELETE' : 'PUT', `/api/suggestions/${v.id}/vote`)));
    b.setAttribute('aria-pressed', String(v.voted)); b.setAttribute('aria-label', `${v.voted ? 'Stimme zurücknehmen' : 'Dafür stimmen'}, bisher ${v.votes.length}`);
    reihe.append(el('span', 'wort wer', v.votes.join(', ')));
    if (v.can.drop) reihe.append(sicher('Entfernen', 'Wirklich entfernen?', () => tu(() => ruf('DELETE', `/api/suggestions/${v.id}`))));
    if (v.can.start) reihe.append(sicher('Starten', 'Jetzt für alle starten?', () => tu(() => ruf('POST', `/api/suggestions/${v.id}/start`))));
    const oben = el('div', 'ioben'); oben.append(text, b);
    k.append(oben, reihe); kasten.append(k);
  }
  return kasten;
}
// Die gewählte Gruppe steht in der Adresse, damit Neuladen und ein Lesezeichen sie wiederfinden:
// #gruppen, #gruppen/<id> und #gruppen/<id>/einstellungen. Alles andere ist keine Gruppen-Adresse
const gruppenOrt = hash => { const m = /^#gruppen(?:\/([A-Za-z0-9_-]{1,64})(\/einstellungen)?)?$/.exec(hash); return m ? { id: m[1] || null, einst: !!m[2] } : null; };
const gruppenHash = (id, einst) => id ? `#gruppen/${id}${einst ? '/einstellungen' : ''}` : '#gruppen';
const aufGruppen = () => !!gruppenOrt(location.hash);
// Nur nach einem Wechsel der Adresse (und beim Start) bestimmt sie die Gruppe. Danach führt die Seite, und die Adresse folgt ihr
let liesOrt = true;
function ausOrt() {
  if (!liesOrt) return; liesOrt = false;
  const o = gruppenOrt(location.hash), g = o?.id && stand.groups.find(x => x.id === o.id);
  // Eine Adresse mit unbekannter Gruppe zeigt die erste, nicht die zuletzt gewählte
  if (!g) { if (o?.id) { gewaehlt = null; neuAuf = false; } return; }
  gewaehlt = g.id; neuAuf = false;
  const z = zustand[g.id] ||= { tab: 'runde', wer: 'ich', monat: null, tag: null, laden: false, auf: null };
  if (o.einst) z.tab = 'leute'; else if (z.tab === 'leute') z.tab = 'runde';
}
// Gruppen nach einer Liste von Kennungen ordnen. Was nicht darin steht, bleibt hinten, wie beim Server
const ordne = (gruppen, folge) => { const nr = g => { const n = folge.indexOf(g.id); return n < 0 ? folge.length : n; }; return gruppen.sort((a, b) => nr(a) - nr(b)); };
// Wie viele Plätze ein gezogenes Element weiterrückt: Es tauscht, sobald seine Kante über die Mitte des Nachbarn geht
const tauscht = (links, breite, vor, nach) => nach && links + breite > nach.links + nach.breite / 2 ? 1 : vor && links < vor.links + vor.breite / 2 ? -1 : 0;
// Lange halten hebt eine Gruppe an, Ziehen schiebt sie an ihren Platz. Wer vorher wischt, rollt die Reihe wie immer,
// und ein kurzer Tipp wechselt die Gruppe. Solange gezogen wird, wartet jedes Neuzeichnen (siehe setze).
let zieht = false, wartet = false;
// Reihenfolgen gehen nacheinander zum Server, sonst könnte eine ältere, die unterwegs hängt, die neuere überschreiben
let sortiert = Promise.resolve();
const speichereFolge = folge => sortiert = sortiert.catch(() => {}).then(() => ruf('PUT', '/api/me/groups', { order: folge }));
function sortierbar(reihe, fertig) {
  let halt = null;
  const plaetze = () => [...reihe.children].filter(x => x.dataset.gruppe), folge = () => plaetze().map(x => x.dataset.gruppe);
  reihe.addEventListener('pointerdown', e => {
    const teil = e.target.closest('[data-gruppe]');
    if (halt || !teil || !e.isPrimary || e.button || e.target.closest('.stift')) return;
    const ende = new AbortController(), hoer = { signal: ende.signal }, x0 = e.clientX, y0 = e.clientY, zeiger = e.pointerId;
    let x = x0, griff = 0, vorher = null, bild = 0;
    const mass = t => t?.dataset.gruppe ? { links: t.offsetLeft - reihe.offsetLeft, breite: t.offsetWidth } : null;
    const rutsche = (t, von) => { if (!matchMedia('(prefers-reduced-motion:reduce)').matches) t.animate([{ transform: `translateX(${von}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' }); };
    const stelleHin = () => {
      const r = reihe.getBoundingClientRect(), alle = plaetze(), rand = mass(alle.at(-1)), breite = teil.offsetWidth;
      const links = Math.max(mass(alle[0]).links, Math.min(rand.links + rand.breite - breite, x - r.left + reihe.scrollLeft - griff));
      for (let n; n = tauscht(links, breite, mass(teil.previousElementSibling), mass(teil.nextElementSibling));) {
        // Bewegt wird der Nachbar, nicht das gezogene Element: Aus der Seite genommen, verlöre es den Finger
        const nachbar = n > 0 ? teil.nextElementSibling : teil.previousElementSibling, alt = nachbar.offsetLeft;
        n > 0 ? teil.before(nachbar) : teil.after(nachbar);
        rutsche(nachbar, alt - nachbar.offsetLeft);
      }
      teil.style.transform = `translateX(${links - mass(teil).links}px) scale(1.05)`;
    };
    // Am Rand rollt die Reihe mit, sonst käme man bei vielen Gruppen nicht ans andere Ende
    const rolle = () => {
      const r = reihe.getBoundingClientRect(), zug = x < r.left + 36 ? -7 : x > r.right - 36 ? 7 : 0;
      if (zug) { reihe.scrollLeft += zug; stelleHin(); }
      bild = requestAnimationFrame(rolle);
    };
    const hebe = () => {
      if (!teil.isConnected) return schluss();
      zieht = true; vorher = folge().join();
      griff = x0 - teil.getBoundingClientRect().left;
      teil.classList.add('gehoben'); reihe.classList.add('sortiert');
      navigator.vibrate?.(12);
      stelleHin(); bild = requestAnimationFrame(rolle);
    };
    const uhrwerk = setTimeout(hebe, 400);
    function schluss(gilt) {
      clearTimeout(uhrwerk); cancelAnimationFrame(bild); ende.abort(); halt = null;
      if (vorher === null) return;
      teil.classList.remove('gehoben'); teil.style.transform = ''; reihe.classList.remove('sortiert');
      // Das Loslassen ist kein Tipp auf die Gruppe
      const still = c => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', still, true); setTimeout(() => removeEventListener('click', still, true), 60);
      const neu = folge(), offen = wartet; zieht = wartet = false;
      if (gilt && neu.join() !== vorher) fertig(neu); else if (offen || neu.join() !== vorher) zeige();
    }
    halt = { aktiv: () => vorher !== null };
    addEventListener('pointermove', m => {
      if (m.pointerId !== zeiger) return;
      x = m.clientX;
      if (vorher !== null) stelleHin(); else if (Math.hypot(x - x0, m.clientY - y0) > 8) schluss();
    }, hoer);
    addEventListener('pointerup', m => { if (m.pointerId === zeiger) schluss(true); }, hoer);
    addEventListener('pointercancel', m => { if (m.pointerId === zeiger) schluss(); }, hoer);
    addEventListener('blur', () => schluss(), hoer);
  });
  // Angehoben gehört der Finger dem Ziehen, nicht dem Rollen. Das geht nur mit einem Lauscher, der nicht passiv ist
  reihe.addEventListener('touchmove', e => { if (halt?.aktiv() && e.cancelable) e.preventDefault(); }, { passive: false });
  reihe.addEventListener('contextmenu', e => { if (halt) e.preventDefault(); });
  reihe.addEventListener('dragstart', e => e.preventDefault());
}
// Gruppen: oben wechseln und neu anlegen, darunter eine Gruppe mit Einladen, Kalender, Fotos und Leuten, dazu neue Challenges
let neuAuf = false;
async function gruppen() {
  if (!stand.groups.length) return setze(el('h1', 'gross', 'Gruppen'), hinweisKarte('Noch keine Gruppe', 'Leg eine an, allein oder mit deinen Leuten. Oder lass dir einen Einladungslink schicken.'), neueGruppe());
  const g = stand.groups.find(x => x.id === gewaehlt) || stand.groups[0], teile = [];
  if (meldung) { const m = el('p', 'meldung', meldung); m.setAttribute('role', 'alert'); teile.push(m); meldung = ''; }
  // Wechseln und anlegen stehen immer ganz oben. An der gewählten Gruppe sitzt immer der Stift zu Leuten und Einstellungen.
  // Lange halten und ziehen ordnet die Gruppen um.
  const z = zustand[g.id] ||= { tab: 'runde', wer: 'ich', monat: null, tag: null, laden: false, auf: null }, meins = zeigNr;
  const fertig = () => { if (aufGruppen() && meins === zeigNr) { setze(...teile); if (z.fokus) { z.fokus = false; seite.querySelector('[data-gewaehlt]')?.focus(); } } };
  // Die Adresse folgt der Seite, ohne einen Schritt im Verlauf. Nur in die Einstellungen führt ein echter Schritt: Zurück verlässt sie wieder
  if (!neuAuf && aufGruppen() && location.hash !== gruppenHash(g.id, z.tab === 'leute')) history.replaceState(null, '', gruppenHash(g.id, z.tab === 'leute'));
  const optionen = () => { neuAuf = false; if (z.tab === 'leute') return zeige(); liesOrt = true; location.hash = gruppenHash(g.id, true); };
  const wahl = el('div', 'wahl breit rollt');
  wahl.setAttribute('role', 'group'); wahl.setAttribute('aria-label', 'Gruppe wechseln');
  for (const x of stand.groups) {
    const hier = x.id === g.id && !neuAuf;
    const b = knopf('klein hell', x.name, null, () => { if (!hier) { gewaehlt = x.id; neuAuf = false; bewege(); zeige(); } });
    b.setAttribute('aria-pressed', String(hier)); wahl.append(b);
    if (x.image) { b.prepend(gruppenBild(x)); b.classList.add('mitgb'); }
    b.dataset.gruppe = x.id;
    if (hier) {
      // Der Stift gehört zur gewählten Gruppe und ist immer da: Name und Stift stecken zusammen in einer Pille
      const stift = knopf('rund flach stift', '', 'stift', optionen), pille = el('span', 'gpille');
      stift.setAttribute('aria-label', `${x.name} bearbeiten: Leute und Einstellungen`); stift.setAttribute('aria-pressed', String(z.tab === 'leute'));
      b.replaceWith(pille); pille.append(b, stift); delete b.dataset.gruppe; pille.dataset.gruppe = x.id;
    }
  }
  const plus = knopf('klein rand mitbild', 'Neue Gruppe', 'plus', () => { neuAuf = !neuAuf; entwurf = null; zeige(); });
  plus.setAttribute('aria-pressed', String(neuAuf)); wahl.append(plus);
  // Die offene Gruppe bleibt offen, auch wenn sie nur als erste der Liste gezeigt wurde
  if (stand.groups.length > 1) sortierbar(wahl, folge => { gewaehlt = g.id; tu(() => speichereFolge(folge), () => ordne(stand.groups, folge)); });
  teile.push(wahl);
  if (neuAuf) { teile.push(neueGruppe()); return fertig(); }
  if (z.tab === 'leute') {
    const b = knopf('link', '‹ Zurück zur Gruppe', null, () => { liesOrt = true; location.hash = gruppenHash(g.id, false); });
    teile.push(b, el('h1', 'gross', g.name), el('p', 'lage', 'Einstellungen'), ...await verwaltung(g, z));
    return fertig();
  }
  const kopf = el('div', 'gkopf'), name = el('div');
  // Der Name steht schon oben in der Auswahl. Darunter reicht eine Zeile: wie viele Leute, und Einladen.
  name.append(el('h1', 'unsichtbar', g.name), el('p', 'lage', g.members === 1 ? 'Nur du bisher' : mz(g.members, 'Person', 'Leute')));
  kopf.append(name);
  if (g.inviteCode) { const b = knopf('link stark', 'Einladen', 'plus', () => { z.laden = !z.laden; zeige(); }); b.setAttribute('aria-expanded', String(z.laden)); kopf.append(b); }
  teile.push(kopf);
  if (z.laden && g.inviteCode) teile.push(einladung(g));
  if (!g.inviteCode) teile.push(el('p', 'hinweis', 'Einladen dürfen in dieser Gruppe nur Admins.'));
  teile.push(...await runde(g, z));
  fertig();
}
// Passkey: Fingerabdruck, Gesicht oder Bildschirmsperre statt Code. Gilt nur für die Adresse, unter der die App gerade läuft.
const b64 = p => btoa(String.fromCharCode(...new Uint8Array(p))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const kannPasskey = () => !!window.PublicKeyCredential;
// Kennt dieses Gerät schon einen Passkey? Das merkt sich nur das Gerät, der Server erfährt es nicht
const PASSKEY_DA = 'passkey';
const kenntPasskey = () => { try { return localStorage.getItem(PASSKEY_DA) === '1'; } catch (_) { return false; } };
const merkePasskey = an => { try { if (an) localStorage.setItem(PASSKEY_DA, '1'); else localStorage.removeItem(PASSKEY_DA); } catch (_) {} };
// Der Code aus der Mail: nur die Ziffern zählen, Leerzeichen und Striche vom Einfügen nicht
const ziffern = t => String(t).replace(/\D/g, '').slice(0, 6);
// Was an der Tür steht, von oben nach unten: Wege, die beim ersten Besuch gehen, zuerst.
// Der Passkey ist nur dann der große Knopf, wenn dieses Gerät schon einen kennt, sonst steht er klein darunter
function tuerWege(wege, kann, kennt) {
  const gross = ['apple', 'google'].filter(n => wege && wege[n]).concat('email');
  return kann && kennt ? { gross: ['passkey', ...gross], klein: [] } : { gross, klein: kann ? ['passkey'] : [] };
}
async function passkeyAnmelden() {
  const { challenge } = await ruf('POST', '/api/auth/passkey/challenge', {});
  const c = await navigator.credentials.get({ publicKey: { challenge: unb64(challenge), userVerification: 'required', rpId: location.hostname } });
  await ruf('POST', '/api/auth/passkey/login', { id: c.id, client: b64(c.response.clientDataJSON), auth: b64(c.response.authenticatorData), sig: b64(c.response.signature) });
  merkePasskey(true);
}
async function passkeyAnlegen(ich) {
  const { challenge } = await ruf('POST', '/api/auth/passkey/challenge', {});
  const c = await navigator.credentials.create({ publicKey: {
    challenge: unb64(challenge), rp: { name: 'Discipals', id: location.hostname }, user: { id: new TextEncoder().encode(ich.id), name: ich.name, displayName: ich.name },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', userVerification: 'required' } } });
  await ruf('POST', '/api/passkeys', { id: c.id, client: b64(c.response.clientDataJSON), spki: b64(c.response.getPublicKey()), alg: c.response.getPublicKeyAlgorithm() });
  merkePasskey(true);
}
// Anmelden mit E-Mail-Adresse und Code: erst die Adresse, dann die sechs Ziffern aus der Mail. Darunter die anderen Wege.
// Woher jemand von Google oder Apple zurückkommt, steht in der Adresse und bleibt stehen, bis man die Seite wechselt
const RUECKKEHR = { failed: 'Das hat nicht geklappt. Versuch es nochmal.',
  connected: 'Verbunden. Damit kannst du dich ab jetzt anmelden.', taken: 'Damit ist schon ein anderes Konto verbunden.', exists: 'Dieser Anbieter ist schon verbunden. Trenne ihn erst.' };
let zurueckText = '';
function rueckkehr() {
  const grund = new URLSearchParams(location.search).get('login');
  if (!grund) return zurueckText;
  history.replaceState(null, '', '/#profil');
  return zurueckText = Object.hasOwn(RUECKKEHR, grund) ? RUECKKEHR[grund] : '';
}
// Die Zeichen von Apple und Google in ihren eigenen Farben und Formen, so verlangen es beide. Dieselben wie in den anderen Apps
const ZEICHEN = {
  apple: '<svg class="voll" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>',
  google: '<svg class="voll" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  email: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7.5 8 6 8-6"/></svg>',
};
let mailAuf = false, mailAdresse = '';
function anmeldung() {
  const form = el('form', 'leer anmeld'), feld = el('input'), label = el('label', 'marke'), b = el('button', 'haken breit'), fehler = el('p', 'meldung');
  fehler.setAttribute('role', 'alert'); fehler.hidden = true; feld.id = 'anmelden'; label.htmlFor = 'anmelden'; feld.required = true; b.type = 'submit';
  const sag = t => { fehler.textContent = t; fehler.hidden = !t; };
  const drin = async () => { stand = null; mailAuf = false; mailAdresse = ''; await lade(); location.hash = '#heute'; zeige(); };
  const mitPasskey = async () => {
    // Wer den Dialog schließt, hat nichts falsch gemacht: keine Meldung
    try { await passkeyAnmelden(); await drin(); } catch (x) { if (x.name !== 'NotAllowedError') sag(x.message); }
  };
  const { gross, klein } = tuerWege(wege, kannPasskey(), kenntPasskey()), nurMail = !gross.some(n => n === 'apple' || n === 'google');
  const zurueck = rueckkehr();
  if (!vorgang && !mailAuf && !nurMail) {
    // Zuerst stehen nur Knöpfe da. Das Feld für die Adresse kommt erst nach dem Tipp auf die E-Mail
    form.append(el('h1', '', 'Anmelden'), el('p', 'wort lang', 'Ein Passwort brauchst du nicht.'), fehler);
    for (const [i, name] of gross.entries()) {
      const klasse = name === 'passkey' ? 'haken breit weg1' : 'haken hell breit weg';
      if (name === 'passkey') form.append(knopf(klasse, 'Mit Passkey anmelden', null, mitPasskey));
      else {
        const k = name === 'email' ? knopf(klasse, '', null, () => { mailAuf = true; zeige(); }) : el('a', klasse);
        if (name !== 'email') k.href = `/api/auth/${name}/start`;
        k.innerHTML = ZEICHEN[name]; k.append({ apple: 'Mit Apple anmelden', google: 'Mit Google anmelden', email: 'Mit E-Mail anmelden' }[name]); form.append(k);
      }
    }
    if (klein.length) form.append(knopf('link', 'Mit Passkey anmelden', null, mitPasskey));
    if (zurueck) sag(zurueck);
    return form;
  }
  if (vorgang) {
    label.textContent = `Code aus der Mail an ${vorgang.email}`; b.textContent = 'Anmelden';
    feld.type = 'text'; feld.inputMode = 'numeric'; feld.autocomplete = 'one-time-code'; feld.maxLength = 12; feld.placeholder = '6 Ziffern'; feld.value = vorgang.devCode || '';
    form.append(el('h1', '', 'Schau in deine Mails'), el('p', 'wort lang', 'Wir haben dir sechs Ziffern geschickt. Sie gelten ein paar Minuten.'));
  } else {
    label.textContent = 'E-Mail-Adresse'; b.textContent = 'Code schicken';
    feld.type = 'email'; feld.autocomplete = 'email'; feld.autocapitalize = 'none'; feld.spellcheck = false; feld.enterKeyHint = 'send'; feld.placeholder = 'du@beispiel.de'; feld.value = mailAdresse;
    form.append(el('h1', '', 'Anmelden'), el('p', 'wort lang', 'Wir schicken dir einen Code per Mail. Ein Passwort brauchst du nicht.'));
  }
  // Ohne Apple und Google steht das Feld gleich da. Kennt das Gerät einen Passkey, steht er groß darüber
  if (nurMail && !vorgang && gross.includes('passkey')) form.append(knopf('haken breit weg1', 'Mit Passkey anmelden', null, mitPasskey));
  form.append(label, feld, b, fehler);
  // Solange eine Anfrage unterwegs ist, führt kein Link aus dem Schritt: Ihre Antwort träfe sonst auf einen anderen Stand
  let laeuft = false, gesendet = '';
  if (zurueck) sag(zurueck);
  if (vorgang) form.append(knopf('link', 'Andere Adresse', null, () => { if (laeuft) return; vorgang = null; mailAuf = true; zeige(); }));
  else if (!nurMail) form.append(knopf('link', 'Zurück', null, () => { if (laeuft) return; mailAuf = false; mailAdresse = feld.value.trim(); zeige(); }));
  else if (klein.length) form.append(knopf('link', 'Mit Passkey anmelden', null, mitPasskey));
  // Der Fokus liegt im Feld, sobald es erscheint. Auf der Startseite ohne Tipp nicht, dort ginge sonst gleich die Tastatur auf
  if (vorgang || mailAuf) setTimeout(() => { if (feld.isConnected) feld.focus(); }, 0);
  const ab = async () => {
    if (laeuft) return; laeuft = true; b.disabled = true; sag('');
    try {
      if (vorgang) { gesendet = ziffern(feld.value); await ruf('POST', '/api/auth/email/verify', { challenge: vorgang.challenge, code: gesendet }); vorgang = null; return await drin(); }
      const adresse = feld.value.trim(), antwort = await ruf('POST', '/api/auth/email/start', { email: feld.value });
      // Wer die Seite inzwischen verlassen hat: Die späte Antwort gehört zu keinem Schritt mehr
      if (!form.isConnected) return;
      mailAdresse = adresse; vorgang = { email: adresse, ...antwort };
      zeige();
    } catch (x) {
      sag(x.message); b.disabled = false; laeuft = false;
      // Wer den Code verbessert, während der alte noch unterwegs war: Der neue geht danach einmal von selbst ab
      const neu = vorgang && feld.isConnected ? ziffern(feld.value) : '';
      if (neu.length === 6 && neu !== gesendet) ab();
    }
  };
  form.addEventListener('submit', e => { e.preventDefault(); ab(); });
  // Mit der sechsten Ziffer geht der Code von selbst ab, auch beim Einfügen und beim Vorschlag der Tastatur
  if (vorgang) feld.addEventListener('input', () => { if (ziffern(feld.value).length === 6) ab(); });
  return form;
}
// Erinnerungen: Web Push. Auf dem iPhone geht das nur, wenn die App auf dem Home-Bildschirm liegt.
const kannPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushAbo = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
async function pushAn() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Mitteilungen sind für Discipals gesperrt. Erlaube sie in den Einstellungen deines Geräts.');
  const { key } = await ruf('GET', '/api/push/key'), reg = await navigator.serviceWorker.ready;
  const schon = await reg.pushManager.getSubscription(), abo = schon || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  // Kennt der Server das Gerät nicht, darf es auch hier nicht als „An“ gelten
  try { await ruf('POST', '/api/push/subscribe', { endpoint: abo.endpoint }); }
  catch (x) { if (!schon) await abo.unsubscribe().catch(() => {}); throw x; }
}
async function pushAus() {
  const abo = await pushAbo();
  if (abo) { await ruf('DELETE', '/api/push/subscribe', { endpoint: abo.endpoint }).catch(() => {}); await abo.unsubscribe(); }
}
// Eine Zeile in einem Dialog des Profils: links worum es geht, rechts der Knopf dazu
function reihe(titel, text, ...tun) {
  const r = el('div', 'reihe'), t = el('div', 'text'), hin = el('div', 'wort hin');
  hin.setAttribute('role', 'status'); r.setAttribute('role', 'group'); r.setAttribute('aria-label', titel);
  t.append(el('div', 'name', titel), ...(text ? [el('div', 'wort', text)] : []), hin); r.append(t, ...tun);
  r.sag = x => { hin.textContent = x.name === 'NotAllowedError' ? 'Abgebrochen.' : x.message; };
  return r;
}
// Dialog aus dem Profil: Überschrift, Inhalt, darunter „Fertig“. Wechselt die Seite darunter (Zurück im Browser), geht er zu.
function blatt(titel, inhalt, zu = 'Fertig') {
  const d = el('dialog', 'frage'), h = el('h2', 'satz', titel), unten = el('div', 'tun'), weg = () => d.close();
  h.id = 'blatt-titel'; d.setAttribute('aria-labelledby', h.id);
  unten.append(knopf('link', zu, null, weg));
  d.append(h, inhalt, unten);
  addEventListener('hashchange', weg);
  d.addEventListener('close', () => { removeEventListener('hashchange', weg); d.remove(); });
  document.body.append(d); d.showModal();
  return d;
}
// Ein Dialog, der erst laden muss, geht nur noch auf, wenn das Profil derselben Person offen ist
const nochHier = () => { const wer = ich?.id; return () => location.hash === '#profil' && ich?.id === wer; };
// Erinnerungen: oben dieses Gerät, darunter drei Schalter und die Uhrzeiten für das Konto (was überhaupt gemeldet wird und wann)
const PUSH_ARTEN = [['checkin', 'Wenn jemand abhakt'], ['tease', 'Wenn dich jemand anstupst'], ['evening', 'Wenn bei dir noch etwas offen ist']];
const pushIstAn = async () => kannPush() && Notification.permission === 'granted' && !!await pushAbo().catch(() => null);
// Ob dieses Gerät meldet, weiß nur der Browser. Die Seite wartet nicht darauf, das Wort kommt nach.
const zeigePush = async () => { const wort = (await pushIstAn()) ? 'An' : 'Aus', an = seite.querySelector('.push-an'); if (an) an.textContent = wort; };
// Wie oft und wann die eigene Erinnerung kommt: ein bis drei Uhrzeiten, volle Stunden außerhalb der Nachtruhe
const ZEITEN = Array.from({ length: 15 }, (_, i) => i + 7), ZEIT_VORSCHLAG = [20, 12, 8, 17];
// Mehr Zeiten: die nächste freie aus dem Vorschlag dazu. Weniger: die späteste bleibt am längsten.
const zeitenAuf = (alt, n) => {
  const neu = [...alt].sort((a, b) => a - b).slice(-n);
  for (const h of ZEIT_VORSCHLAG) if (neu.length < n && !neu.includes(h)) neu.push(h);
  return neu.sort((a, b) => a - b);
};
const zeitenText = l => `um ${l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' : ''}${l.at(-1)} Uhr`;
function zeitenWahl(anfang, sag) {
  let zeiten = anfang;
  const z = el('div', 'zeitwahl');
  const male = () => {
    const oft = el('div', 'chips gleich'), wann = el('div', 'wann');
    oft.setAttribute('role', 'group'); oft.setAttribute('aria-label', 'Wie oft am Tag');
    for (const n of [1, 2, 3]) { const b = knopf('chip', `${n}-mal`, null, () => stelleUm(zeitenAuf(zeiten, n), () => `[data-n="${n}"]`)); b.dataset.n = n; b.setAttribute('aria-pressed', String(zeiten.length === n)); oft.append(b); }
    zeiten.forEach((h, i) => {
      const s = el('select'); s.dataset.h = h; s.setAttribute('aria-label', zeiten.length > 1 ? `${i + 1}. Uhrzeit` : 'Uhrzeit');
      for (const x of ZEITEN) { const o = el('option', '', `${x} Uhr`); o.value = x; o.selected = x === h; o.disabled = x !== h && zeiten.includes(x); s.append(o); }
      s.addEventListener('change', () => stelleUm(zeiten.map((alt, j) => j === i ? +s.value : alt).sort((a, b) => a - b), gut => `[data-h="${gut ? s.value : h}"]`));
      wann.append(s);
    });
    z.replaceChildren(oft, wann);
  };
  // Erst wenn der Server die Zeiten hat, stehen sie auch hier. Sonst springt die Wahl zurück.
  // Danach sind die Knöpfe neu gebaut: fokus nennt den, auf dem man gerade war.
  const stelleUm = async (neu, fokus) => {
    let gut = false;
    z.querySelectorAll('button,select').forEach(x => { x.disabled = true; });
    try { zeiten = (await ruf('PUT', '/api/push/settings', { hours: neu })).hours; merkeLage({ hours: zeiten }); gut = true; sag({ message: '' }); } catch (x) { sag(x); }
    male(); z.querySelector(fokus(gut)).focus();
  };
  male();
  return z;
}
async function erinnerungen() {
  const hier = nochHier(), an = await pushIstAn(), hin = el('p', 'hinweis'), kasten = el('div');
  hin.setAttribute('role', 'status');
  const sag = x => { hin.textContent = x.message; };
  // Der Schalter springt zurück, wenn es nicht geklappt hat, und ist zu, solange die Anfrage läuft
  const zeile = (text, wert, setzen) => {
    const [l, k] = schalter(text, wert);
    l.classList.add('pzeile');
    k.addEventListener('change', async () => { hin.textContent = ''; k.disabled = true; try { await setzen(k.checked); } catch (x) { k.checked = !k.checked; sag(x); } k.disabled = false; });
    return l;
  };
  kasten.append(kannPush() ? zeile('Auf diesem Gerät', an, async ja => { await (ja ? pushAn() : pushAus()); await zeigePush(); await lade(); })
    : el('p', 'wort hell', 'Auf diesem Gerät geht das nicht. Am iPhone erst über „Teilen“ zum Home-Bildschirm hinzufügen.'));
  // Diese Schalter gehören zum Konto: Sie stehen auch da, wenn dieses Gerät nichts meldet
  const wahl = await ruf('GET', '/api/push/settings').catch(() => null);
  if (wahl) {
    const zeiten = zeitenWahl(wahl.hours, sag);
    zeiten.hidden = !wahl.evening;
    kasten.append(el('h3', 'titel', 'Auf allen Geräten'), ...PUSH_ARTEN.map(([art, text]) => zeile(text, wahl[art], async ja => { await ruf('PUT', '/api/push/settings', { [art]: ja }); if (art === 'evening') { zeiten.hidden = !ja; merkeLage({ evening: ja }); } })), zeiten);
  }
  kasten.append(hin, el('p', 'hinweis', 'Von 22 bis 7 Uhr ist Ruhe.'));
  if (hier()) blatt('Erinnerungen', kasten);
}
// Solange bei dieser Person keine Erinnerung ankommt, sagt Heute das bei jedem Öffnen, bei einer Challenge über dem Ring, damit es nicht unter einer langen Liste verschwindet. „Später“ gilt nur für diese Person und nur bis zum nächsten Tag.
// Es zählt das Konto: Wer am Handy erinnert wird, hört davon am Mac nichts. Erst der Tipp auf „Einschalten“ löst die Frage des Systems aus.
const PUSH_SPAETER = 'push-spaeter';
const merkeLage = neu => { if (stand?.reminders) stand.reminders = { ...stand.reminders, ...neu }; };
// Was fehlt: aus (Gerät anmelden), gesperrt (vom System), iphone (erst auf den Home-Bildschirm), schalter (im Profil aus) oder null
function erinnerungFehlt(lage, kann, recht, iphone) {
  if (!lage) return null;
  if (lage.devices > 0) return lage.evening ? null : 'schalter';
  return kann ? recht === 'denied' ? 'gesperrt' : 'aus' : iphone ? 'iphone' : null;
}
const PUSH_TEXT = {
  aus: 'Du hast keine Erinnerungen an. Schalt sie ein, damit deine Serie nicht reißt.',
  schalter: 'Du hast keine Erinnerungen an. Schalt sie ein, damit deine Serie nicht reißt.',
  gesperrt: 'Erinnerungen sind hier gesperrt. Erlaube Discipals Mitteilungen in den Einstellungen deines Geräts.',
  iphone: 'Du hast keine Erinnerungen an. Am iPhone gehen sie erst vom Home-Bildschirm aus.',
};
const tagHier = () => new Date().toLocaleDateString('sv-SE'), spaeterMarke = () => `${ich.id} ${tagHier()}`;
function pushFrage(cs) {
  let spaeter = null;
  try { spaeter = localStorage.getItem(PUSH_SPAETER); } catch (_) {}
  if (!ich || !cs.length || spaeter === spaeterMarke()) return [];
  const was = erinnerungFehlt(stand.reminders, kannPush(), kannPush() ? Notification.permission : '', installWeg(false, navigator.userAgent, navigator.maxTouchPoints) === 'iphone');
  if (!was) return [];
  const z = el('div', 'pushfrage'), wort = el('p', '', PUSH_TEXT[was]);
  wort.setAttribute('role', 'status');
  z.append(wort);
  if (was === 'iphone') z.append(knopf('link', 'So geht es', null, installieren));
  else if (was !== 'gesperrt') z.append(knopf('link', 'Einschalten', null, async () => {
    const { evening, hours } = stand.reminders;
    z.querySelectorAll('button').forEach(b => { b.disabled = true; });
    try {
      if (was === 'aus') await pushAn();
      if (!evening) await ruf('PUT', '/api/push/settings', { evening: true });
      merkeLage({ devices: 1, evening: true });
      wort.textContent = `Erinnerungen sind an, ${zeitenText(hours)}. Ändern kannst du das im Profil.`;
      z.querySelectorAll('button').forEach(b => b.remove());
    } catch (x) { wort.textContent = x.message; z.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
  }));
  z.append(knopf('link', 'Später', null, () => { try { localStorage.setItem(PUSH_SPAETER, spaeterMarke()); } catch (_) {} z.remove(); }));
  return [z];
}
// Auf den Startbildschirm: nie an der Tür, einmal nach dem ersten eigenen Abhaken, und immer im Profil (#57, #67)
const INSTALL_ZU = 'install-zu';
const installZeigen = (installiert, zu, erfolg) => !installiert && !zu && !!erfolg;
// Wo der Browser selbst fragen kann, fragt er. Am iPhone und iPad geht es nur von Hand über „Teilen“.
const installWeg = (hatFrage, ua, finger) => hatFrage ? 'frage' : /iPhone|iPad|iPod/.test(ua) || /Macintosh/.test(ua) && finger > 1 ? 'iphone' : 'sonst';
const INSTALL_TEXT = {
  iphone: ['Tippe in Safari auf „Teilen“.', 'Wähle „Zum Home-Bildschirm“.', 'Erst von dort gehen am iPhone auch Erinnerungen.'],
  sonst: ['Öffne das Menü deines Browsers.', 'Wähle „Installieren“ oder „Zum Startbildschirm hinzufügen“.', 'Steht das dort nicht, kann dieser Browser es nicht. Chrome, Edge und Safari können es.'],
};
let installFrage = null;
const installiert = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
if (typeof document !== 'undefined') {
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); installFrage = e; });
  addEventListener('appinstalled', () => { installFrage = null; document.querySelector('.installkarte')?.remove(); });
}
async function installieren() {
  const weg = installWeg(!!installFrage, navigator.userAgent, navigator.maxTouchPoints);
  if (weg === 'frage') { const f = installFrage; installFrage = null; f.prompt(); await f.userChoice.catch(() => {}); return; }
  const [eins, zwei, dazu] = INSTALL_TEXT[weg], kasten = el('div'), liste = el('ol', 'schritte');
  liste.append(el('li', '', eins), el('li', '', zwei));
  kasten.append(liste, el('p', 'hinweis', dazu));
  blatt('Als App installieren', kasten);
}
function installKarte(cs) {
  let zu = true;
  try { zu = !!localStorage.getItem(INSTALL_ZU); } catch (_) {}
  // Zwei Angebote auf einmal sind eines zu viel: Der Hinweis auf die Erinnerungen geht vor
  if (!ich || hakt || !installZeigen(installiert(), zu, cs.some(c => c.done && !c.waiting)) || pushFrage(cs).length) return [];
  const z = el('div', 'pushfrage installkarte'), wort = el('p', '', 'Leg es auf den Startbildschirm. Dann ist Discipals einen Tipp entfernt.');
  const schliess = () => { try { localStorage.setItem(INSTALL_ZU, '1'); } catch (_) {} z.remove(); };
  z.append(wort, knopf('link', 'So geht es', null, () => { schliess(); installieren(); }), knopf('link', 'Nicht jetzt', null, schliess));
  return [z];
}
// Anmeldewege im Profil: verbinden und trennen. Der Server erlaubt beides nur kurz nach einer Anmeldung und sagt das dann.
async function anmeldewege() {
  const kasten = el('div'), hier = nochHier();
  let mailWeg = null, lauf = 0;
  const male = async () => {
    const meiner = ++lauf;
    if (!wege) wege = await ruf('GET', '/api/auth/providers').catch(() => null);
    const [da, pk] = await Promise.all([ruf('GET', '/api/auth/ways').then(r => r.ways).catch(() => null), kannPasskey() ? ruf('GET', '/api/passkeys').catch(() => ({ passkeys: null })) : null]);
    // Eine ältere Antwort überschreibt keine neuere
    if (meiner !== lauf) return;
    const zeilen = da ? [] : [el('p', 'wort hell', 'Lässt sich gerade nicht laden.')];
    for (const [name, titel] of da ? [['email', 'E-Mail'], ['google', 'Google'], ['apple', 'Apple']] : []) {
      const w = da.find(x => x.provider === name);
      if (!w && !wege?.[name]) continue;
      const r = reihe(titel, w ? w.email || 'Verbunden' : '', w
        ? sicher('Trennen', 'Wirklich trennen?', async () => { try { await ruf('DELETE', '/api/auth/ways/' + name); await male(); } catch (x) { r.sag(x); } })
        : knopf('link', name === 'email' && mailWeg ? 'Schließen' : 'Verbinden', null, async () => {
          if (name === 'email') { mailWeg = mailWeg ? null : {}; return male(); }
          try { location.href = (await ruf('POST', `/api/auth/${name}/connect`, {})).url; } catch (x) { r.sag(x); }
        }));
      zeilen.push(r);
      if (name === 'email' && !w && mailWeg) {
        const schritt = mailWeg.challenge, form = formular(schritt ? `Code aus der Mail an ${mailWeg.email}` : 'E-Mail-Adresse', schritt ? '6 Ziffern' : 'du@beispiel.de', schritt ? 'Verbinden' : 'Code schicken', async wert => {
          try {
            if (schritt) { await ruf('POST', '/api/auth/email/connect', { challenge: schritt, code: wert }); mailWeg = null; }
            else mailWeg = { email: wert.trim(), ...await ruf('POST', '/api/auth/email/start', { email: wert }) };
            await male();
          } catch (x) { r.sag(x); }
        }), feld = form.querySelector('input');
        Object.assign(feld, schritt ? { inputMode: 'numeric', autocomplete: 'one-time-code', maxLength: 6, value: mailWeg.devCode || '' } : { type: 'email', autocomplete: 'email', maxLength: 254 });
        form.classList.add('innen'); zeilen.push(form);
      }
    }
    if (pk) {
      const r = reihe('Passkey', pk.passkeys ? 'Eingerichtet' : pk.passkeys === null ? 'Lässt sich gerade nicht laden.' : 'Fingerabdruck, Gesicht oder Bildschirmsperre',
        knopf('link', pk.passkeys ? 'Hinzufügen' : 'Einrichten', null, async () => { try { await passkeyAnlegen(ich); await male(); } catch (x) { r.sag(x); } }));
      if (pk.passkeys) r.append(sicher('Alle löschen', 'Wirklich löschen?', async () => { try { await ruf('DELETE', '/api/passkeys'); merkePasskey(false); await male(); } catch (x) { r.sag(x); } }));
      zeilen.push(r);
    }
    // Nach dem Neuzeichnen bleibt der Fokus in derselben Zeile, bei einem Formular in seinem Feld
    const vorher = document.activeElement?.closest?.('.reihe')?.getAttribute('aria-label') || (kasten.contains(document.activeElement) ? 'E-Mail' : '');
    kasten.replaceChildren(...zeilen);
    if (vorher) (kasten.querySelector('form input') || kasten.querySelector(`[aria-label="${vorher}"] button`))?.focus();
  };
  await male();
  if (hier()) blatt('Anmeldung', kasten);
}
function frageName() {
  const form = el('form'), fehler = el('p', 'meldung'), ja = el('button', 'haken', 'Speichern');
  fehler.setAttribute('role', 'alert'); fehler.hidden = true; ja.type = 'submit';
  const i = feld(form, NAME_FRAGE, 'text', ich.name, { maxLength: 40, required: true, autocomplete: 'nickname' });
  form.id = 'name-form'; ja.setAttribute('form', form.id); form.append(fehler);
  const d = blatt('Dein Name', form, 'Abbrechen');
  d.querySelector('.tun').prepend(ja); i.focus();
  form.addEventListener('submit', async e => {
    e.preventDefault(); ja.disabled = true; fehler.hidden = true;
    try { ich = await ruf('PUT', '/api/me', { name: i.value }); } catch (x) { fehler.textContent = x.message; fehler.hidden = false; ja.disabled = false; return; }
    d.close(); veraltet(); await lade(); zeige();
  });
}
// Konto löschen: erst der Dialog, dann der Knopf darin, und der Server verlangt eine frische Anmeldung. Danach ist auf diesem Gerät nichts mehr vom Konto.
function frageKontoWeg() {
  // Gelöscht wird nur dieses Konto, auch wenn sich in einem anderen Tab inzwischen jemand anderes angemeldet hat
  const kasten = el('div'), fehler = el('p', 'meldung'), wer = ich.id;
  fehler.setAttribute('role', 'alert'); fehler.hidden = true;
  kasten.append(el('p', 'wort hell', 'Alle deine Einträge und Fotos sind dann weg, in jeder Gruppe. Das lässt sich nicht zurückholen.'), fehler);
  const d = blatt('Konto löschen?', kasten, 'Abbrechen'), ja = knopf('haken gefahr', 'Endgültig löschen', null, async () => {
    ja.disabled = true; fehler.hidden = true;
    try { await ruf('DELETE', '/api/me', { id: wer }); } catch (x) { fehler.textContent = x.netz ? 'Keine Antwort. Lade die Seite neu, dann siehst du, ob dein Konto weg ist.' : x.message; fehler.hidden = false; ja.disabled = false; return; }
    vergiss(); stand = null; ich = null; merkePasskey(false); d.close(); await lade(); location.hash = ''; zeige();
  });
  // Ein doppelter Tipp auf „Konto löschen“ darf nicht gleich diesen Knopf treffen
  ja.disabled = true; setTimeout(() => { ja.disabled = false; }, 700);
  d.querySelector('.tun').prepend(ja);
}
// Der Ring im Profil hat 30 Tage. Wer gerade erst anfängt, sieht seinen ersten Tag oben und den Rest als Tage, die noch kommen,
// nicht als verpasst. Danach sind es die letzten 30 Tage. Liegen Einträge vor dem Kalender (total ist größer), ist niemand neu.
const RING_TAGE = 30;
function ringTage({ days, total }) {
  const erster = days.findIndex(t => t.count), summe = days.reduce((n, t) => n + t.count, 0), heute = days.length - 1;
  const neu = !total || (summe === total && erster > heute - RING_TAGE), von = !neu ? heute - RING_TAGE + 1 : erster < 0 ? heute : erster;
  return Array.from({ length: RING_TAGE }, (_, i) => {
    const t = days[von + i];
    return !t ? 'vor' : von + i === heute ? (t.count ? 'heute an' : 'heute') : t.count ? 'an' : 'aus';
  });
}
function profilRing(k) {
  const tage = ringTage(k), r = el('div', 'ring pring'), striche = el('div', 'huelle'), mitte = el('div', 'pmitte');
  tage.forEach((art, i) => { const s = el('span', 'seg ' + art); s.style.setProperty('--w', ((i + .5) / tage.length * 360).toFixed(2) + 'deg'); s.style.setProperty('--i', i); striche.append(s); });
  striche.setAttribute('aria-hidden', 'true');
  // Ist die Serie gerissen, steht in der Mitte, was bleibt, und keine Null
  const [zahl, text] = k.streak ? [k.streak, k.streak === 1 ? 'Tag in Folge' : 'Tage in Folge'] : k.total ? [k.total, 'mal abgehakt'] : [0, 'Heute ist ein guter Tag für Tag eins'];
  mitte.append(el('div', 'pzahl', zahlDe(zahl)), el('div', 'ptext', text));
  r.append(striche, mitte);
  return r;
}
// Unter dem Ring steht nur, was der Ring nicht schon sagt. Gibt es ältere Tage, öffnet die Zeile den Verlauf.
function profilZeile(k) {
  const teile = [];
  if (k.record > k.streak) teile.push(`Rekord ${mz(k.record, 'Tag', 'Tage')}`);
  if (k.streak && k.total > k.streak) teile.push(`${zahlDe(k.total)}-mal abgehakt`);
  if (k.days.slice(0, -RING_TAGE).some(t => t.count)) return [knopf('pmehr', [...teile, 'Verlauf'].join(' · '), null, () => verlauf(k))];
  return teile.length ? [el('p', 'pmehr', teile.join(' · '))] : [];
}
// Der Verlauf beginnt mit der ersten Woche, in der etwas abgehakt ist
function verlauf(k) {
  const kasten = el('div'), felder = el('div', 'felder'), legende = el('div', 'legende'), ab = Math.floor(k.days.findIndex(t => t.count) / 7) * 7, tage = k.days.slice(ab);
  for (const t of tage) { const f = el('span', 'f s' + t.level); f.title = `${tagText(t.day)}: ${t.count}`; felder.append(f); }
  felder.setAttribute('role', 'img'); felder.setAttribute('aria-label', `An ${tage.filter(t => t.count).length} von ${tage.length} Tagen abgehakt`);
  legende.append('Am Tag abgehakt:');
  for (const [stufe, text] of [[1, '1'], [2, '2'], [3, 'mehr']]) legende.append(el('span', 'f s' + stufe), text);
  kasten.append(felder, legende);
  // Der Kalender reicht 15 Wochen zurück. Gibt es ältere Einträge, wäre „Seit dem“ falsch
  blatt(k.total > k.days.reduce((n, t) => n + t.count, 0) ? 'Letzte 15 Wochen' : `Seit dem ${kurz(tage[0].day)}`, kasten);
}
// Eine Zeile der Einstellungen, die einen Dialog öffnet: links das Wort, rechts der Stand
function pzeile(text, tun, wert) {
  // Der Dialog kommt erst nach einer Anfrage: Ein zweiter Tipp in der Zeit öffnet keinen zweiten
  let laeuft = false;
  const b = knopf('pzeile', '', null, async () => { if (laeuft) return; laeuft = true; try { await tun(); } finally { laeuft = false; } });
  b.append(el('span', 'name', text)); if (wert) b.append(wert);
  b.insertAdjacentHTML('beforeend', '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M8 5l5 5-5 5"/></svg>');
  return b;
}
// Profil: der Name, der Ring mit der Serie und vier kurze Zeilen. Alles Seltene liegt einen Tipp tiefer in Dialogen.
async function profil() {
  // Lädt der Kalender nicht, bleiben Name, Einstellungen und Abmelden trotzdem erreichbar
  const hinweis = rueckkehr(), meins = zeigNr, k = await hol('/api/calendar').catch(() => null);
  if (location.hash !== '#profil' || meins !== zeigNr) return;
  const teile = [], kopf = el('h1', 'gross pkopf', ich?.name || 'Profil'), zwei = el('div', 'zwei mein'), links = el('div', 'spalte'), rechts = el('div', 'spalte'), liste = el('div', 'einst'), unten = rechtliches();
  if (hinweis) { const h = el('p', 'hinweis', hinweis); h.setAttribute('role', 'status'); teile.push(h); }
  if (ich) { const b = knopf('rund flach cstift', '', 'stift', frageName); b.setAttribute('aria-label', 'Name ändern'); kopf.append(b); }
  links.append(...(k ? [profilRing(k), ...profilZeile(k)] : [el('p', 'hinweis', 'Der Kalender lässt sich gerade nicht laden.')]));
  if (ich) {
    liste.append(pzeile('Erinnerungen', erinnerungen, el('span', 'wort push-an')), pzeile('Anmeldung', anmeldewege));
  }
  // Läuft die App schon vom Startbildschirm, fehlt die Zeile
  if (!installiert()) liste.append(pzeile('Als App installieren', installieren));
  // Hell oder dunkel: der Schalter drückt den Knopf, der für Gäste oben in der Leiste steht
  const [dl, dunkel] = schalter('Dunkles Design', document.documentElement.dataset.thema === 'dunkel'); dl.classList.add('pzeile');
  dunkel.addEventListener('change', () => document.getElementById('thema').click());
  liste.append(dl, knopf('pzeile name', 'Abmelden', null, async () => { await ruf('POST', '/api/auth/logout', {}).catch(() => {}); vergiss(); stand = null; ich = null; await lade(); location.hash = ''; zeige(); }));
  unten.classList.add('pfuss');
  if (ich) unten.append(knopf('link', 'Konto löschen', null, frageKontoWeg));
  rechts.append(liste, unten); zwei.append(links, rechts);
  setze(...teile, kopf, zwei);
  zeigePush();
}

// Startseite für Besucher ohne Anmeldung: zeigt, worum es geht. Nichts davon ist bedienbar, nichts wird geladen.
const SPRUECHE = ['Die vier Löcher? Alle von Ben.', 'Mira hat ihren Punkt seit 07:12 Uhr.', 'Tessa, heute noch. Nicht nächstes Jahr.', 'Ein Loch sieht jeder. Auch deins.', 'Jonas ist durch. Und du so?'];
const NECK = ['Mira hat 24 Liegestütze erledigt und grinst gerade sehr.', 'Jonas ist durch. Arme noch im Bett?', 'Tessa wartet auf dich. Das macht sich nicht von allein.', 'Kurze Durchsage: Alle haben schon. Du noch nicht.', 'Mira stupst dich an: Ausreden zählen nicht.'];
// Zwei Gesichter aus Punkten und Ringen: Mira ist seit dem Morgen durch, Ben legt kurz vor Mitternacht los
const reihePunkte = (y, loecher) => Array.from({ length: 7 }, (_, i) => `<circle class="${loecher.includes(i) ? 'mleer' : 'mpunkt'}${i === 6 ? ' letzter' : ''}" cx="${32 + i * 16}" cy="${y}" r="5.5"/>`).join('');
const MEME_MIRA = `<svg viewBox="0 0 160 130" aria-hidden="true"><g class="wipp"><circle class="mring" cx="80" cy="54" r="38"/><circle class="mauge" cx="66" cy="48" r="7.5"/><circle class="mauge" cx="94" cy="48" r="7.5"/><path class="mstrich" d="M66 48h28M64 64q16 14 32 0"/></g>${reihePunkte(116, [])}</svg>`;
const MEME_BEN = `<svg viewBox="0 0 160 130" aria-hidden="true"><g class="bibber"><circle class="mring loch" cx="80" cy="54" r="38"/><circle class="mhohl" cx="66" cy="48" r="8"/><circle class="mhohl" cx="94" cy="48" r="8"/><circle class="mauge" cx="66" cy="50" r="2.5"/><circle class="mauge" cx="94" cy="50" r="2.5"/><circle class="mhohl" cx="80" cy="70" r="5"/></g><circle class="mtropf" cx="30" cy="40" r="4"/><circle class="mtropf zwei" cx="131" cy="30" r="4"/><circle class="mtropf drei" cx="124" cy="62" r="3"/>${reihePunkte(116, [1, 4, 6])}</svg>`;
let takt = null;
function willkommen() {
  const los = text => { const l = el('a', 'los', text); l.href = '#anmelden'; l.insertAdjacentHTML('beforeend', '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M4 10h12M11 5l5 5-5 5"/></svg>'); return l; };
  // Jeder Abschnitt hat ein Bild und einen Text. Am Handy stehen sie untereinander, am großen Bildschirm nebeneinander.
  const teil = (klasse, bild, ...text) => { const s = el('section', klasse), b = el('div', 'schau-teil'), t = el('div', 'lese-teil'); b.append(...bild); t.append(...text); s.append(b, t); return s; };
  // Oben: ein Feld aus Punkten, das funkelt. Die Löcher sind verpasste Tage.
  const feld = el('div', 'funkel'), spruch = el('div', 'spruch'), wort = el('div', '', SPRUECHE[0]);
  feld.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 91; i++) {
    const p = el('span', [17, 44, 58, 80].includes(i) ? 'loch' : 's' + (1 + i * 7 % 3));
    p.style.setProperty('--d', (1.2 + i * 37 % 23 / 10).toFixed(1) + 's'); p.style.setProperty('--v', (-(i * 53 % 30) / 10).toFixed(1) + 's');
    feld.append(p);
  }
  spruch.append(wort);
  const buehne = teil('lp-oben', [feld, spruch], el('h1', '', 'Jeden Tag ein Punkt.'),
    el('p', 'lang', 'Discipals ist für Challenges mit deinen Leuten. Wer abhakt, füllt seinen Punkt. Wer fehlt, hat ein Loch, und alle sehen es.'), los('Anmelden und loslegen'));
  // Der Ring, wie er in der App aussieht
  const r = ring({ days: 31, day: 24 }, { done: false, days: '11111111011111110111111' }), mitte = el('div', 'mitte');
  r.classList.add('schau'); mitte.setAttribute('aria-hidden', 'true'); mitte.append(el('div', 'zahl', '24')); r.append(mitte);
  const kreis = teil('lp-ring', [r], el('h2', '', 'Der Ring ist eure Challenge.'), el('p', 'lang', 'Jeder Strich ist ein Tag. Am ersten Tag eine Liegestütze, an Heiligabend vierundzwanzig. Oder lesen, kalt duschen, Treppen steigen: Ihr sucht euch aus, was zählt.'));
  const blase = el('div', 'blase'), neck = el('div', '', NECK[0]);
  blase.append(el('div', 'von', 'Die Jungs · jetzt'), neck);
  const push = teil('lp-stups', [blase], el('h2', '', 'Wer fehlt, hört davon.'), el('p', 'lang', 'Hakt jemand ab, bekommen die anderen einen frechen Spruch aufs Handy. Wer durch ist, darf anstupsen.'));
  // Die Sprüche wechseln durch, jeder ploppt neu auf. Wer weniger Bewegung will, sieht nur den ersten.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let n = 0;
    const neu = (e, t) => { e.textContent = t; e.parentElement.classList.remove('plopp'); void e.offsetWidth; e.parentElement.classList.add('plopp'); };
    takt = setInterval(() => { n++; neu(wort, SPRUECHE[n % SPRUECHE.length]); neu(neck, NECK[n % NECK.length]); }, 3000);
  }
  const bilder = el('div', 'bilder');
  for (const [oben, bild, unten] of [['Mira, 07:12', MEME_MIRA, 'Längst durch.'], ['Ben, 23:58', MEME_BEN, 'Noch 24.']]) {
    const f = el('figure', 'bildwitz'), b = el('div'); b.innerHTML = bild;
    f.append(el('div', 'oben', oben), b, el('figcaption', '', unten)); bilder.append(f);
  }
  const meme = teil('lp-zwei', [bilder], el('h2', '', 'Es gibt zwei Sorten.'), el('p', 'lang', 'Die einen sind vor dem Kaffee fertig. Die anderen brauchen jemanden, der nervt. Zusammen klappt es.'));
  const fuss = el('section', 'fuss');
  fuss.append(el('h2', '', 'Und du so?'), el('p', 'lang', 'Melde dich an, leg eine Gruppe an und schick deinen Leuten den Link. Du kannst auch erst mal allein anfangen.'), los('Anmelden und mitmachen'), rechtliches());
  const lp = el('div', 'lp'); lp.append(buehne, kreis, push, meme, fuss);
  setze(lp);
  // Was ins Bild kommt, legt los
  const teile = lp.querySelectorAll('section');
  if (!('IntersectionObserver' in window)) return teile.forEach(t => t.classList.add('da'));
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('da'); io.unobserve(e.target); } }), { threshold: .3 });
  teile.forEach(t => io.observe(t));
}
// Impressum und Datenschutz sind eigene Seiten ohne Skript (public/impressum, public/datenschutz), erreichbar ohne Anmeldung
function rechtliches() {
  const n = el('nav', 'rechtlich'); n.setAttribute('aria-label', 'Rechtliches');
  for (const [text, ziel] of [['Impressum', '/impressum/'], ['Datenschutz', '/datenschutz/']]) { const a = el('a', 'link', text); a.href = ziel; n.append(a); }
  return n;
}
async function anmelden() {
  if (!wege) wege = await ruf('GET', '/api/auth/providers').catch(() => null);
  const zurueck = el('a', 'link zurueck', 'Zurück zur Startseite'), schmal = el('div', 'engseite'); zurueck.href = '#';
  schmal.append(anmeldung(), zurueck, rechtliches());
  if (!echt && /^#(anmelden|profil)$/.test(location.hash)) setze(schmal);
}
// Rechts oben: angemeldet der eigene Kreis zum Profil, sonst der Knopf zum Anmelden
function kontoKnopf() {
  const hier = location.hash.slice(1);
  konto.hidden = !echt && /^(anmelden|profil)$/.test(hier);
  if (echt) { konto.className = 'konto kreis-ich'; konto.href = '#profil'; konto.textContent = (ich?.name || '?')[0].toUpperCase(); konto.setAttribute('aria-label', 'Profil und Einstellungen'); }
  else { konto.className = 'konto'; konto.href = '#anmelden'; konto.textContent = 'Anmelden'; konto.removeAttribute('aria-label'); }
  hier === 'profil' && echt ? konto.setAttribute('aria-current', 'page') : konto.removeAttribute('aria-current');
}
// Setzt den Inhalt der Seite. Bewegung zum Einstieg gibt es nur, wenn vorher bewege() gerufen wurde (Seite geladen, gewechselt, gewischt).
// Sonst steht das Neue still da, und Fokus, Getipptes und seitlich Gerolltes bleiben, wo sie waren.
let bewegt = true;
const bewege = () => { bewegt = true; };
// Ein Element im neuen Inhalt wiederfinden: das soundsovielte mit derselben Art und Beschriftung
const merkmal = e => [e.tagName, e.type, e.placeholder, e.name, e.getAttribute('aria-label'), e.tagName === 'BUTTON' ? e.textContent : ''].join('|');
const stelle = e => { const m = merkmal(e); return [m, [...seite.querySelectorAll(e.tagName)].filter(x => merkmal(x) === m).indexOf(e)]; };
const finde = ([m, n]) => [...seite.querySelectorAll(m.split('|')[0])].filter(x => merkmal(x) === m)[n];
function setze(...teile) {
  // Mitten im Ziehen bleibt die Seite stehen, gezeichnet wird nach dem Loslassen
  if (zieht) return void (wartet = true);
  const aktiv = seite.contains(document.activeElement) && document.activeElement !== seite ? document.activeElement : null, wo = aktiv && stelle(aktiv);
  const gerollt = bewegt ? [] : [...seite.querySelectorAll('.rollt')].map(e => e.scrollLeft);
  const getippt = bewegt ? [] : [...seite.querySelectorAll('input,textarea')].filter(e => !/^(checkbox|radio|file)$/.test(e.type)).map(e => [e.value, stelle(e)]);
  seite.classList.toggle('ruhig', !bewegt);
  // Was endlos läuft (Blinken, Wackeln), setzt im selben Takt fort statt von vorn zu beginnen
  seite.style.setProperty('--jetzt', Math.round(performance.now()));
  seite.replaceChildren(...teile);
  if (bewegt) return void (bewegt = false);
  seite.querySelectorAll('.rollt').forEach((e, i) => { if (gerollt[i]) e.scrollLeft = gerollt[i]; });
  for (const [wert, w] of getippt) { const da = finde(w); if (da) da.value = wert; }
  const ziel = wo && finde(wo);
  if (!ziel) return;
  ziel.focus({ preventScroll: true });
  try { ziel.setSelectionRange(aktiv.selectionStart, aktiv.selectionEnd); } catch (_) {}
}
// Inspiration: die Sammlung fertiger Challenges, zum Durchwischen (eine Karte nach der anderen) oder als Übersicht nach Themen.
// „Nehmen“ führt in den Dialog für eine neue Challenge, vorausgefüllt. Bei mehreren Gruppen kommt vorher die Frage, in welcher.
const insp = { modus: 'wisch', thema: null, i: 0, folge: null, von: 0 };
const zahlDe = n => n.toLocaleString('de-DE');
const zielText = p => p.kind === 'anti' ? 'Am Tag danach bestätigen' : !p.startAmount ? 'Jeden Tag abhaken' : p.step ? `Start mit ${zahlDe(p.startAmount)} ${p.unit}, jeden Tag ${p.step} mehr` : `Jeden Tag ${zahlDe(p.startAmount)} ${p.unit}`;
function nimm(p) {
  const gs = stand.groups, auf = g => neueChallenge(g, null, p, () => { gewaehlt = g.id; bewege(); location.hash = '#gruppen'; });
  if (!gs.length) return void (location.hash = '#gruppen');
  if (gs.length === 1) return auf(gs[0]);
  const d = el('dialog', 'frage'), wahl = el('div', 'optionen'), reihe = el('div', 'tun');
  for (const g of gs) { const b = knopf('option', '', null, () => { d.close(); auf(g); }); b.append(el('span', 'name', g.name)); wahl.append(b); }
  reihe.append(knopf('link', 'Abbrechen', null, () => d.close()));
  d.append(el('p', 'satz', `„${p.title}“ in welcher Gruppe?`), wahl, reihe);
  d.addEventListener('close', () => d.remove());
  document.body.append(d); benenne(d); d.showModal();
}
function inspiration() {
  // Die Reihenfolge zum Wischen wird einmal gemischt, damit nicht immer dieselbe Karte oben liegt
  if (!insp.folge || insp.folge.length !== pool.length) { insp.folge = pool.map((_, n) => n); for (let n = insp.folge.length - 1; n > 0; n--) { const k = Math.floor(Math.random() * (n + 1)); [insp.folge[n], insp.folge[k]] = [insp.folge[k], insp.folge[n]]; } }
  const kopf = el('div', 'ikopf2'), um = el('div', 'umschalter'), filter = el('div', 'chips ithemen rollt'), teile = [];
  for (const [wert, name] of [['wisch', 'Wischen'], ['alle', 'Übersicht']]) { const b = knopf('klein', name, null, () => { insp.modus = wert; insp.von = 0; bewege(); zeige(); }); b.setAttribute('aria-pressed', String(insp.modus === wert)); um.append(b); }
  kopf.append(el('h1', 'gross', 'Inspiration'), um);
  for (const t of [{ id: null, name: 'Alle' }, ...themen]) { const b = knopf('chip', t.name, null, () => { insp.thema = t.id; insp.i = 0; insp.von = 0; bewege(); zeige(); }); b.setAttribute('aria-pressed', String(insp.thema === t.id)); filter.append(b); }
  teile.push(kopf, filter);
  const themaName = id => themen.find(t => t.id === id)?.name || '';
  if (insp.modus === 'alle') {
    const gitter = el('div', 'igitter');
    pool.forEach((p, n) => {
      if (insp.thema && p.topic !== insp.thema) return;
      const b = knopf(`ikachel f${n % 6}`, '', null, () => nimm(p)), bild = el('span', 'ibild', p.icon || '');
      bild.setAttribute('aria-hidden', 'true');
      b.append(bild, el('span', 'name', p.title), el('span', 'wort', zielText(p)));
      gitter.append(b);
    });
    teile.push(gitter);
    return setze(...teile);
  }
  const reihe = insp.folge.filter(n => !insp.thema || pool[n].topic === insp.thema), anzahl = reihe.length;
  if (!anzahl) return setze(...teile);
  insp.i = ((insp.i % anzahl) + anzahl) % anzahl;
  const nr = reihe[insp.i], p = pool[nr], geh = n => { insp.i += n; insp.von = n; bewege(); zeige(); };
  const stapel = el('div', 'istapel'), karte = el('div', `ikarte f${nr % 6}` + (insp.von > 0 ? ' von-r' : insp.von < 0 ? ' von-l' : '')), bild = el('div', 'ibild', p.icon || ''), tun = el('div', 'iwahl');
  bild.setAttribute('aria-hidden', 'true'); insp.von = 0;
  karte.append(el('div', 'ithema', themaName(p.topic)), bild, el('h2', 'ititel', p.title), el('p', 'wort', zielText(p)));
  // Wischen: Die Karte folgt dem Finger und kippt leicht. Weit genug gezogen kommt die nächste, sonst federt sie zurück.
  let x0 = null, y0 = 0, dx = 0, quer = false;
  karte.addEventListener('pointerdown', ev => { if (ev.pointerType === 'mouse' && ev.button) return; x0 = ev.clientX; y0 = ev.clientY; dx = 0; quer = false; });
  karte.addEventListener('pointermove', ev => {
    if (x0 === null) return;
    dx = ev.clientX - x0;
    if (!quer) { if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(ev.clientY - y0)) return; quer = true; karte.setPointerCapture(ev.pointerId); karte.classList.add('zieht'); }
    karte.style.transform = `translateX(${dx}px) rotate(${dx / 22}deg)`;
  });
  const los = () => {
    if (x0 === null) return;
    x0 = null; karte.classList.remove('zieht');
    if (quer && Math.abs(dx) > 70) return geh(dx < 0 ? 1 : -1);
    karte.style.transform = '';
  };
  karte.addEventListener('pointerup', los); karte.addEventListener('pointercancel', los);
  const zurueck = knopf('rund', '‹', null, () => geh(-1)), vor = knopf('rund', '›', null, () => geh(1));
  zurueck.setAttribute('aria-label', 'Vorherige Challenge'); vor.setAttribute('aria-label', 'Nächste Challenge');
  tun.append(zurueck, knopf('haken', 'Nehmen', 'plus', () => nimm(p)), vor);
  stapel.append(karte);
  teile.push(stapel, tun, el('p', 'wort izahl', `${insp.i + 1} von ${anzahl}`));
  setze(...teile);
}
// Am Rechner blättern die Pfeiltasten durch die Karten
addEventListener('keydown', ev => {
  if (location.hash !== '#inspiration' || insp.modus !== 'wisch' || document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) return;
  if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
  ev.preventDefault(); insp.i += ev.key === 'ArrowRight' ? 1 : -1; insp.von = ev.key === 'ArrowRight' ? 1 : -1; bewege(); zeige();
});
const wann = t => (new Date(t).toDateString() === new Date().toDateString() ? '' : new Date(t).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric' }) + ', ') + uhr(t);
// Zeile über der Seite, solange ein Stand aus der Zeit vor dem Netzausfall zu sehen ist
const netz = el('p', 'netz'); netz.setAttribute('role', 'status'); netz.hidden = true; seite.before(netz);
function netzZeile() {
  netz.hidden = !(echt && ohneNetz);
  if (netz.hidden) return;
  netz.replaceChildren(el('span', null, `Kein Netz. Stand von ${wann(ohneNetz)}.`), knopf('link', 'Nochmal versuchen', null, () => lade().then(zeige)));
}
addEventListener('online', () => { if (ohneNetz) lade().then(zeige); });
const SEITEN = { heute, gruppen, inspiration, profil }, TITEL = { heute: 'Heute', gruppen: 'Gruppen', inspiration: 'Inspiration', profil: 'Profil' };
// Der Fenstertitel nennt die Seite (Issue 56)
const seitenTitel = name => name ? name + ' · Discipals' : 'Discipals';
let zeigNr = 0;
function zeige() {
  zeigNr++;
  clearInterval(takt);
  document.body.classList.toggle('gast', !echt);
  netzZeile();
  kontoKnopf();
  if (!echt) { const an = /^#(anmelden|profil)$/.test(location.hash), ein = /^#join=/i.test(location.hash); document.title = seitenTitel(ein ? 'Einladung' : an ? 'Anmelden' : ''); return ein ? heute() : an ? anmelden() : willkommen(); }
  const gemerkt = sessionStorage.getItem(MERK);
  if (gemerkt) { sessionStorage.removeItem(MERK); if (/^[a-z0-9]{4,20}$/i.test(gemerkt)) return void (location.hash = '#join=' + gemerkt); }
  // Der Name kommt aus der eigenen Liste, nie aus der Adresse selbst: "#constructor" ruft so nichts Geerbtes auf
  const name = aufGruppen() ? 'gruppen' : Object.keys(SEITEN).find(k => '#' + k === location.hash) || 'heute';
  ausOrt();
  for (const a of document.querySelectorAll('.nav a')) a.dataset.seite === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  document.title = seitenTitel(/^#join=/i.test(location.hash) ? 'Einladung' : TITEL[name]);
  SEITEN[name]();
}
// Jedes Öffnen der Einladung fragt neu, auch kurz nach dem letzten Mal: Ein ersetzter Link gilt sofort nicht mehr
// Nach einem Seitenwechsel liegt der Fokus auf der Seite, nicht mehr auf dem Knopf von eben. Ein offener Dialog behält ihn
addEventListener('hashchange', () => { zurueckText = ''; for (const e of schau.values()) e.um = 0; liesOrt = true; bewege(); zeige(); if (!document.querySelector('dialog[open]')) seite.focus({ preventScroll: true }); });
lade().then(zeige);
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  // Tipp auf eine Mitteilung: die offene App springt zu „Heute“
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.geh !== 'heute') return; e.ports[0]?.postMessage('da'); if (location.hash !== '#heute') location.hash = '#heute'; });
}
