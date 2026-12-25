// Kein Build: der Browser lädt diese Datei direkt. Ohne Anmeldung zeigt die Heute-Seite Beispieldaten.
const LEER = { groups: [], open: 0, challenges: [] };
const FARBEN = ['#FFD23F', '#9BE7FF', '#B8F5A0', '#E8A0FF', '#FFB199'];
const BILD = { haken: '<path d="M4 10.5l4 4L16 6"/>', plus: '<path d="M10 4v12M4 10h12"/>', foto: '<path d="M3 7.5h2.600l1.300-2h6.200l1.300 2H17v8.500H3z"/><circle cx="10" cy="11.5" r="2.800"/>' };
const seite = document.getElementById('seite'), pille = document.getElementById('tag');
let stand = null, echt = false, pool = [], meldung = '', vorgang = null, wege = null;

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
const uhr = t => typeof t === 'number' ? new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : t || '';

async function ruf(methode, pfad, body) {
  const r = await fetch(pfad, { method: methode, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const o = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(o.error?.message || 'Das hat nicht geklappt.'), { status: r.status });
  return o;
}
async function lade() {
  try { stand = await ruf('GET', '/api/today'); echt = true; if (!pool.length) pool = (await ruf('GET', '/api/pool')).pool; }
  catch (e) { if (!stand || e.status === 401) { stand = structuredClone(LEER); echt = false; } }
}
// Führt eine Änderung aus und zeigt danach den neuen Stand. Mit Beispieldaten ändert sich nur die Anzeige.
async function tu(aendern, probe) {
  meldung = '';
  try { if (echt) { await aendern(); await lade(); } else probe?.(); }
  catch (e) { meldung = e.message; }
  zeige();
}
let frisch = null;
const hakeAb = (c, note) => tu(async () => { const r = await ruf('PUT', `/api/challenges/${c.id}/checkin`, note == null ? {} : { note }); if (r.first) frisch = c.id; }, () => {
  const ich = c.members.find(p => p.me); ich.done = true; ich.at = uhr(Date.now()); ich.note = note || ''; c.done = true; c.streak++; stand.open--;
});
// Verkleinert das Bild auf dem Gerät (längste Seite 1280 px) und macht ein JPEG daraus. Dabei fallen auch Ort und Kameradaten weg.
async function verkleinere(datei) {
  const bild = await createImageBitmap(datei, { imageOrientation: 'from-image' });
  const f = Math.min(1, 1280 / Math.max(bild.width, bild.height)), c = document.createElement('canvas');
  c.width = Math.round(bild.width * f); c.height = Math.round(bild.height * f);
  c.getContext('2d').drawImage(bild, 0, 0, c.width, c.height);
  for (const q of [.8, .6, .4]) {
    const blob = await new Promise(fertig => c.toBlob(fertig, 'image/jpeg', q));
    if (blob && blob.size <= 1024 * 1024) return blob;
  }
  throw new Error('Das Foto ist zu groß.');
}
// Öffnet Kamera oder Galerie und hakt mit dem Foto ab
function fotoKnopf(c, klasse, text) {
  const wahl = el('input'); wahl.type = 'file'; wahl.accept = 'image/*'; wahl.capture = 'environment'; wahl.hidden = true;
  wahl.addEventListener('change', () => wahl.files[0] && tu(async () => {
    const r = await fetch(`/api/challenges/${c.id}/photo`, { method: 'PUT', headers: { 'content-type': 'image/jpeg' }, body: await verkleinere(wahl.files[0]) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error?.message || 'Das Foto kam nicht an.');
  }, () => { meldung = 'Fotos gehen erst mit Anmeldung.'; }));
  const b = knopf(klasse, text, 'foto', () => wahl.click());
  if (!text) b.setAttribute('aria-label', c.done ? 'Foto ergänzen' : 'Mit Foto abhaken');
  const huelle = el('span', 'huelle'); huelle.append(b, wahl);
  return huelle;
}
function foto(key, name, klasse = 'mini') {
  const i = el('img', klasse); i.src = '/api/photos/' + key; i.alt = `Foto von ${name}`; i.loading = 'lazy';
  return i;
}
const nimmZurueck = c => tu(() => ruf('DELETE', `/api/challenges/${c.id}/checkin`), () => {
  const ich = c.members.find(p => p.me); ich.done = false; ich.note = ''; c.done = false; c.streak--; stand.open++;
});

const gestupst = new Set();
function karte(p, nr) {
  const li = el('li', 'karte' + (p.me ? ' ich' : ''));
  const bild = el('div', 'bild', p.name[0].toUpperCase()); bild.style.background = p.me ? '#fff' : FARBEN[nr % FARBEN.length]; bild.setAttribute('aria-hidden', 'true');
  const text = el('div', 'text'), name = el('div', 'name');
  name.append(el('span', '', p.me ? 'Du' : p.name), el('span', 'zeit', uhr(p.at)));
  text.append(name, el('div', 'wort', p.note || (p.photo ? 'Mit Foto.' : 'Abgehakt.')));
  li.append(bild, text);
  if (p.photo) li.append(foto(p.photo, p.me ? 'dir' : p.name));
  return li;
}
function leute(c) {
  const liste = el('ul', 'liste'), da = c.members.filter(p => p.done), fehlt = c.members.filter(p => !p.done);
  c.members.forEach((p, i) => { if (p.done) liste.append(karte(p, i)); });
  if (fehlt.length) {
    const li = el('li', 'karte fehlt'), text = el('div', 'text'), namen = fehlt.map(p => p.me ? 'du' : p.name);
    const satz = namen.length === 1 ? (fehlt[0].me ? 'Du fehlst noch' : `Es fehlt noch ${namen[0]}`) : `Es fehlen ${namen.slice(0, -1).join(', ')} und ${namen.at(-1)}`;
    text.append(el('div', 'name', satz)); li.append(text); liste.append(li);
    // Wer selbst durch ist, darf die anderen anstupsen: einmal pro Person und Tag
    const andere = fehlt.filter(p => !p.me);
    if (c.teasing && c.done && andere.length) {
      const reihe = el('div', 'stups');
      for (const p of andere) {
        const b = knopf('klein', gestupst.has(c.id + p.id) ? `${p.name} ist angestupst` : `${p.name} anstupsen`, null, async () => {
          b.disabled = true;
          try { if (echt) await ruf('POST', `/api/challenges/${c.id}/tease`, { userId: p.id }); }
          catch (x) { if (x.status !== 429) { b.disabled = false; meldung = x.message; return zeige(); } }
          gestupst.add(c.id + p.id); b.textContent = `${p.name} ist angestupst`; b.classList.add('stupst');
        });
        b.disabled = gestupst.has(c.id + p.id);
        reihe.append(b);
      }
      text.append(reihe);
    }
  }
  return [el('h2', 'titel', `${da.length} von ${c.members.length} haben schon`), liste];
}
function kommentar(c) {
  const form = el('form', 'zeile'), feld = el('input'), ich = c.members.find(p => p.me);
  feld.type = 'text'; feld.maxLength = 200; feld.placeholder = 'Kommentar dazu'; feld.setAttribute('aria-label', 'Kommentar'); feld.value = ich?.note || '';
  const senden = el('button', 'rund voll'); senden.type = 'submit'; senden.setAttribute('aria-label', 'Kommentar speichern');
  senden.innerHTML = '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M10 16V4M5 9l5-5 5 5"/></svg>';
  form.append(feld, fotoKnopf(c, 'rund', ''), senden);
  form.addEventListener('submit', e => { e.preventDefault(); hakeAb(c, feld.value); });
  return form;
}
function wert(c) { return c.target > 0 ? String(c.target) : '✓'; }

// Eine Challenge: die große Zahl
function gross(c) {
  pille.textContent = `Tag ${c.day} von ${c.days}`;
  const held = el('div', 'held');
  held.append(el('div', 'zahl', wert(c)), el('div', 'sticker', `${c.streak} ${c.streak === 1 ? 'Tag' : 'Tage'} Streak`));
  if (c.done) held.append(el('div', 'sticker zwei', `abgehakt um ${uhr(c.members.find(p => p.me)?.at)}`));
  // Frisch abgehakt: die Zahl hüpft und es regnet Schnipsel
  if (frisch === c.id) { frisch = null; held.classList.add('jubel'); const regen = el('div', 'regen'); regen.setAttribute('aria-hidden', 'true'); for (let i = 0; i < 14; i++) regen.append(el('span')); held.append(regen); }
  const tun = el('div', 'tun');
  if (c.done) tun.append(el('div', 'fertig', c.day < c.days ? 'Erledigt. Morgen geht es weiter.' : 'Erledigt. Das war der letzte Tag.'), knopf('link', 'Rückgängig', null, () => nimmZurueck(c)));
  else if (c.needsPhoto) tun.append(fotoKnopf(c, 'haken', 'Foto und abhaken'));
  else tun.append(knopf('haken', 'Abhaken', 'haken', () => hakeAb(c)), fotoKnopf(c, 'rund', ''));
  const teile = [el('p', 'vor', `${c.title}, heute:`), held, tun];
  if (c.done) teile.push(kommentar(c));
  return [...teile, ...leute(c)];
}
// Mehrere Challenges: eine Karte pro Challenge, offene zuerst
function viele(cs) {
  pille.textContent = new Date().toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'short' });
  const kopf = el('div', 'offen');
  kopf.append(el('div', 'zahl klein', String(stand.open)), el('div', 'dazu', `von ${cs.length} Challenges offen`));
  const liste = el('ul', 'liste');
  for (const c of cs) {
    const li = el('li', 'gruppe' + (c.done ? ' erledigt' : '')), text = el('div', 'text');
    text.append(el('div', 'wer', `${c.group.name} · Tag ${c.day} von ${c.days}`), el('div', 'was', c.target > 0 ? `${c.target} ${c.unit || c.title}` : c.title),
      el('div', 'wort', `${c.members.filter(p => p.done).length} von ${c.members.length} haben schon · Streak ${c.streak}`));
    li.append(text, c.done ? knopf('link', 'Rückgängig', null, () => nimmZurueck(c)) : c.needsPhoto ? fotoKnopf(c, 'rund voll', '') : knopf('rund voll', '', 'haken', () => hakeAb(c)));
    if (!c.done && !c.needsPhoto) li.lastChild.setAttribute('aria-label', `${c.title} abhaken`);
    liste.append(li);
  }
  return [el('p', 'vor', 'Heute noch offen:'), kopf, liste];
}

function formular(titel, platz, knopfText, senden) {
  const form = el('form', 'leer'), feld = el('input'), id = 'f' + Math.random().toString(36).slice(2, 8);
  const label = el('label', 'titel', titel); label.htmlFor = id; feld.id = id; feld.type = 'text'; feld.maxLength = 40; feld.placeholder = platz; feld.required = true;
  const b = el('button', 'haken', knopfText); b.type = 'submit';
  form.append(label, feld, b);
  form.addEventListener('submit', e => { e.preventDefault(); senden(feld.value); });
  return form;
}
const neueGruppe = () => formular('Neue Gruppe', 'Name der Gruppe', 'Gruppe anlegen', name => tu(async () => { const g = await ruf('POST', '/api/groups', { name }); gewaehlt = g.id; }));
// Einladung: teilen, wo das Handy es kann, sonst kopieren
function einladung(g, mehr) {
  const link = `${location.origin}/#join=${g.inviteCode}`, kasten = el('div', 'leer'), reihe = el('div', 'tun');
  const kopieren = knopf('link', 'Link kopieren', null, async () => { await navigator.clipboard?.writeText(link).catch(() => {}); kopieren.textContent = 'Kopiert'; });
  if (navigator.share) reihe.append(knopf('haken', 'Einladung teilen', null, () => navigator.share({ title: 'Discipals', text: `Mach mit bei ${g.name} auf Discipals:`, url: link }).catch(() => {})));
  reihe.append(kopieren);
  if (mehr) reihe.append(mehr);
  kasten.append(el('div', 'titel', `Einladungslink für ${g.name}`), el('div', 'wort lang', link), reihe);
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
function auswahl(g) {
  const kasten = el('div', 'leer'), liste = el('div', 'chips');
  kasten.append(el('div', 'titel', `Challenge für ${g.name} starten`));
  for (const p of pool) liste.append(knopf('chip', p.title, null, () => tu(() => ruf('POST', `/api/groups/${g.id}/challenges`, { template: p.id }))));
  kasten.append(liste);
  return kasten;
}

// Wer über einen Einladungslink kommt und sich erst anmelden muss, landet danach wieder bei der Einladung
const MERK = 'einladung';
function heute() {
  const cs = stand.challenges, teile = [];
  const beitritt = location.hash.match(/^#join=([a-z0-9]{4,20})$/i)?.[1];
  if (meldung) { const m = el('p', 'meldung', meldung); m.setAttribute('role', 'alert'); teile.push(m); }
  if (beitritt) {
    pille.textContent = 'Einladung';
    const kasten = el('div', 'leer');
    kasten.append(el('h1', '', 'Du bist eingeladen'), el('div', '', echt ? 'Tritt der Gruppe bei und mach mit.' : 'Deine Leute warten schon. Melde dich kurz an, danach bist du direkt in der Gruppe.'));
    if (!echt) { sessionStorage.setItem(MERK, beitritt); const a = el('a', 'haken schmal', 'Anmelden und beitreten'); a.href = '#anmelden'; kasten.append(a); }
    if (echt) kasten.append(knopf('haken', 'Beitreten', 'haken', () => tu(async () => { await ruf('POST', '/api/join', { code: beitritt }); history.replaceState(null, '', '/#heute'); })));
    teile.push(kasten);
  } else if (cs.length === 1) teile.push(...gross(cs[0]));
  else if (cs.length) teile.push(...viele(cs));
  else {
    pille.textContent = 'Los geht es';
    const kasten = el('div', 'leer');
    kasten.append(el('h1', '', stand.groups.length ? 'Noch keine Challenge' : 'Noch keine Gruppe'), el('div', '', stand.groups.length ? 'Such unten eine aus dem Pool aus.' : 'Leg eine Gruppe an und lade deine Leute per Link ein.'));
    teile.push(kasten);
  }
  if (echt && !beitritt) {
    for (const g of stand.groups) if (g.can.edit && !cs.some(c => c.group.id === g.id)) teile.push(auswahl(g));
    if (!cs.length) for (const g of stand.groups) if (g.inviteCode) teile.push(einladung(g));
    if (!stand.groups.length) teile.push(neueGruppe());
  }
  seite.replaceChildren(...teile);
}
function platzhalter(titel, text) {
  pille.textContent = 'Kommt noch';
  const kasten = el('div', 'leer');
  kasten.append(el('h1', '', titel), el('div', '', text));
  seite.replaceChildren(kasten);
}

const mz = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;
const tagText = t => new Date(t + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
// Eigene Challenge: Name, Dauer, Zahl pro Tag, ob sie ein Foto braucht und ob geneckt wird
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
function eigene(g, z) {
  const form = el('form', 'leer eigen'), fehler = el('p', 'meldung');
  fehler.setAttribute('role', 'alert'); fehler.hidden = true;
  form.append(el('div', 'titel', 'Eigene Challenge'));
  const titel = feld(form, 'Name', 'text', '', { maxLength: 60, required: true, placeholder: 'z. B. Treppen steigen' });
  const paar = el('div', 'paar'), links = el('div'), rechts = el('div');
  const tage = feld(links, 'Tage', 'number', 31, { min: 1, max: 366, required: true, inputMode: 'numeric' });
  const start = feld(rechts, 'Start', 'date', new Date().toLocaleDateString('en-CA'), { required: true });
  paar.append(links, rechts); form.append(paar);
  const paar2 = el('div', 'paar'), l2 = el('div'), r2 = el('div');
  const menge = feld(l2, 'Zahl am ersten Tag', 'number', '', { min: 0, max: 1000000, inputMode: 'numeric', placeholder: 'leer: nur abhaken' });
  const mehr = feld(r2, 'Jeden Tag mehr', 'number', '', { min: 0, max: 100000, inputMode: 'numeric', placeholder: '0' });
  paar2.append(l2, r2); form.append(paar2);
  const einheit = feld(form, 'Einheit', 'text', '', { maxLength: 20, placeholder: 'z. B. Stockwerke' });
  const [fl, foto] = schalter('Braucht ein Foto', false), [nl, necken] = schalter('Necken erlaubt', true);
  const b = el('button', 'haken', 'Challenge starten'); b.type = 'submit';
  const reihe = el('div', 'tun'); reihe.append(b, knopf('link', 'Abbrechen', null, () => { z.neu = false; zeige(); }));
  form.append(fl, nl, reihe, fehler);
  form.addEventListener('submit', async e => {
    e.preventDefault(); b.disabled = true;
    try {
      await ruf('POST', `/api/groups/${g.id}/challenges`, { title: titel.value, unit: einheit.value, days: +tage.value, startDay: start.value, startAmount: +menge.value || 0, step: +mehr.value || 0, needsPhoto: foto.checked, teasing: necken.checked });
      z.neu = false; await lade(); zeige();
    } catch (x) { fehler.textContent = x.message; fehler.hidden = false; b.disabled = false; }
  });
  return form;
}
// Monatskalender der Gruppe: Umschalter Ich oder Gruppe, ein Tipp auf einen Tag zeigt, wer was abgehakt hat
const WOCHE = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
const monatText = m => new Date(m + '-15T12:00:00').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' });
const monatPlus = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
async function monat(g, z) {
  const k = await ruf('GET', `/api/groups/${g.id}/calendar${z.monat ? '?month=' + z.monat : ''}`).catch(() => null), kasten = el('div', 'kalender');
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
  } else kasten.append(el('p', 'wort', z.wer === 'ich' ? 'Dunkel heißt: Du hast an dem Tag alles abgehakt. Tipp auf einen Tag für die Einzelheiten.' : 'Dunkel heißt: Alle haben an dem Tag alles abgehakt. Tipp auf einen Tag für die Einzelheiten.'));
  return kasten;
}
async function fotoWand(g) {
  const { photos } = await ruf('GET', `/api/groups/${g.id}/photos`).catch(() => ({ photos: [] })), teile = [];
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
const datum = ms => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
const ZUSTAND = { running: 'läuft', upcoming: 'kommt', done: 'vorbei' };
async function verwaltung(g, z) {
  const d = await ruf('GET', `/api/groups/${g.id}`).catch(() => null);
  if (!d) return [el('p', 'wort', 'Die Gruppe lässt sich gerade nicht laden.')];
  const leute = el('ul', 'liste');
  d.members.forEach((p, i) => {
    const li = karte({ name: p.name, me: p.me, at: p.admin ? 'Admin' : '', note: `${mz(p.checkins, 'Mal', 'Mal')} abgehakt, dabei seit ${datum(p.joinedAt)}${p.since ? `, Tag ${p.since.day} von ${p.since.title}` : ''}` }, i);
    // Admins ernennen weitere Admins und nehmen Leute raus
    if (d.can.admin && !p.me) {
      const reihe = el('div', 'rechte');
      reihe.append(knopf('link', p.admin ? 'Admin entziehen' : 'Zum Admin machen', null, () => tu(() => ruf('PUT', `/api/groups/${g.id}/members/${p.id}`, { admin: !p.admin }))),
        sicher('Entfernen', `${p.name} wirklich entfernen?`, () => tu(() => ruf('DELETE', `/api/groups/${g.id}/members/${p.id}`))));
      li.querySelector('.text').append(reihe);
    }
    leute.append(li);
  });
  const teile = [el('h2', 'titel', mz(d.members.length, 'Person', 'Leute')), leute];
  if (d.challenges.length) {
    const liste = el('ul', 'liste');
    for (const c of d.challenges) {
      const li = el('li', 'karte' + (c.state === 'done' ? ' matt' : '')), text = el('div', 'text');
      const wann = c.state === 'running' ? `Tag ${c.day} von ${c.days}` : c.state === 'upcoming' ? `ab ${tagText(c.startDay)}` : mz(c.days, 'Tag', 'Tage');
      text.append(el('div', 'name', c.title), el('div', 'wort', `${ZUSTAND[c.state]}, ${wann}${c.needsPhoto ? ', mit Foto' : ''}${c.teasing ? '' : ', ohne Necken'}`));
      li.append(text);
      if (c.state !== 'done' && d.can.edit) li.append(sicher(c.state === 'running' ? 'Beenden' : 'Absagen', 'Wirklich?', () => tu(() => ruf('DELETE', `/api/challenges/${c.id}`))));
      liste.append(li);
    }
    teile.push(el('h2', 'titel', 'Challenges'), liste);
  }
  if (d.inviteCode) teile.push(einladung(d, sicher('Neuer Link', 'Alter Link gilt dann nicht mehr. Sicher?', () => tu(() => ruf('POST', `/api/groups/${g.id}/invite`, {})))));
  else teile.push(el('p', 'hinweis', 'Einladen dürfen in dieser Gruppe nur Admins.'));
  if (d.can.admin) {
    const kasten = el('div', 'leer');
    const [el1, einladen] = schalter('Alle dürfen einladen', d.inviteBy === 'all'), [el2, aendern] = schalter('Alle dürfen Challenges starten und die Gruppe bearbeiten', d.editBy === 'all');
    einladen.addEventListener('change', () => tu(() => ruf('PUT', `/api/groups/${g.id}`, { inviteBy: einladen.checked ? 'all' : 'admins' })));
    aendern.addEventListener('change', () => tu(() => ruf('PUT', `/api/groups/${g.id}`, { editBy: aendern.checked ? 'all' : 'admins' })));
    kasten.append(el('div', 'titel', 'Wer darf was'), el1, el2, el('div', 'wort lang', 'Ausgeschaltet dürfen das nur Admins.'));
    teile.push(kasten);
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
// Gruppen: eine Gruppe zur Zeit mit Kalender, Fotos und Leuten, dazu eine neue Challenge aus dem Pool oder mit eigenen Angaben
const zustand = {};
let gewaehlt = null;
async function gruppen() {
  pille.textContent = 'Gruppen';
  if (!stand.groups.length) {
    const kasten = el('div', 'leer');
    kasten.append(el('h1', '', 'Noch keine Gruppe'), el('div', '', 'Leg eine an und lade deine Leute per Link ein. Oder lass dir einen Einladungslink schicken.'));
    return seite.replaceChildren(kasten, neueGruppe());
  }
  const g = stand.groups.find(x => x.id === gewaehlt) || stand.groups[0], teile = [];
  if (meldung) { const m = el('p', 'meldung', meldung); m.setAttribute('role', 'alert'); teile.push(m); meldung = ''; }
  if (stand.groups.length > 1) {
    const wahl = el('div', 'wahl breit rollt');
    for (const x of stand.groups) {
      const b = knopf('klein hell', x.name, null, () => { gewaehlt = x.id; zeige(); });
      b.setAttribute('aria-pressed', String(x.id === g.id)); wahl.append(b);
    }
    teile.push(wahl);
  }
  const z = zustand[g.id] ||= { tab: 'kalender', wer: 'ich', monat: null, tag: null, neu: false }, reiter = el('div', 'wahl breit');
  for (const [tab, text] of [['kalender', 'Kalender'], ['fotos', 'Fotos'], ['leute', 'Leute']]) {
    const b = knopf('klein hell', text, null, () => { z.tab = tab; zeige(); });
    b.setAttribute('aria-pressed', String(z.tab === tab)); reiter.append(b);
  }
  teile.push(el('h1', 'gross', g.name), reiter);
  if (z.tab === 'kalender') teile.push(await monat(g, z)); else if (z.tab === 'fotos') teile.push(...await fotoWand(g)); else teile.push(...await verwaltung(g, z));
  if (z.tab !== 'leute') {
    if (!g.can.edit) teile.push(el('p', 'hinweis', 'Neue Challenges starten in dieser Gruppe nur Admins.'));
    else if (z.neu) teile.push(eigene(g, z));
    else {
      const kasten = auswahl(g);
      kasten.querySelector('.chips').append(knopf('chip dunkel', 'Eigene', 'plus', () => { z.neu = true; zeige(); }));
      teile.push(kasten);
    }
  } else teile.push(neueGruppe());
  if (location.hash === '#gruppen') seite.replaceChildren(...teile);
}
// Profil: der Streak-Kalender. Je mehr an einem Tag abgehakt wurde, desto dunkler das Feld.
// Passkey: Fingerabdruck oder Gesicht statt Code. Gilt nur für die Adresse, unter der die App gerade läuft.
const b64 = p => btoa(String.fromCharCode(...new Uint8Array(p))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const kannPasskey = () => !!window.PublicKeyCredential;
async function passkeyAnmelden() {
  const { challenge } = await ruf('POST', '/api/auth/passkey/challenge', {});
  const c = await navigator.credentials.get({ publicKey: { challenge: unb64(challenge), userVerification: 'required', rpId: location.hostname } });
  await ruf('POST', '/api/auth/passkey/login', { id: c.id, client: b64(c.response.clientDataJSON), auth: b64(c.response.authenticatorData), sig: b64(c.response.signature) });
}
async function passkeyAnlegen(ich) {
  const { challenge } = await ruf('POST', '/api/auth/passkey/challenge', {});
  const c = await navigator.credentials.create({ publicKey: {
    challenge: unb64(challenge), rp: { name: 'Discipals', id: location.hostname }, user: { id: new TextEncoder().encode(ich.id), name: ich.name, displayName: ich.name },
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }], authenticatorSelection: { residentKey: 'required', userVerification: 'required' } } });
  await ruf('POST', '/api/passkeys', { id: c.id, client: b64(c.response.clientDataJSON), spki: b64(c.response.getPublicKey()), alg: c.response.getPublicKeyAlgorithm() });
}
// Anmelden mit E-Mail-Adresse und Code: erst die Adresse, dann die sechs Ziffern aus der Mail
function anmeldung() {
  const form = el('form', 'leer'), feld = el('input'), label = el('label', 'titel'), b = el('button', 'haken'), fehler = el('p', 'meldung');
  fehler.setAttribute('role', 'alert'); fehler.hidden = true; feld.id = 'anmelden'; label.htmlFor = 'anmelden'; feld.required = true; b.type = 'submit';
  if (vorgang) {
    label.textContent = `Code aus der Mail an ${vorgang.email}`; b.textContent = 'Anmelden';
    feld.type = 'text'; feld.inputMode = 'numeric'; feld.autocomplete = 'one-time-code'; feld.maxLength = 6; feld.pattern = '[0-9]{6}'; feld.placeholder = '6 Ziffern'; feld.value = vorgang.devCode || '';
  } else {
    label.textContent = 'Anmelden mit deiner E-Mail-Adresse'; b.textContent = 'Code schicken';
    feld.type = 'email'; feld.autocomplete = 'email'; feld.placeholder = 'du@beispiel.de';
  }
  form.append(label, feld, b, fehler);
  if (new URLSearchParams(location.search).get('login') === 'failed') { fehler.textContent = 'Die Anmeldung hat nicht geklappt. Versuch es nochmal.'; fehler.hidden = false; history.replaceState(null, '', '/#profil'); }
  // Google und Apple erscheinen nur, wenn sie für diese Adresse eingerichtet sind
  if (!vorgang && wege) for (const [name, text] of [['google', 'Mit Google anmelden'], ['apple', 'Mit Apple anmelden']]) if (wege[name]) {
    const a = el('a', 'haken hell', text); a.href = `/api/auth/${name}/start`; form.append(a);
  }
  if (vorgang) form.append(knopf('link', 'Andere Adresse', null, () => { vorgang = null; zeige(); }));
  else if (kannPasskey()) form.append(knopf('link', 'Mit Passkey anmelden', null, async () => {
    try { await passkeyAnmelden(); stand = null; await lade(); location.hash = '#heute'; zeige(); }
    catch (x) { fehler.textContent = x.name === 'NotAllowedError' ? 'Abgebrochen.' : x.message; fehler.hidden = false; }
  }));
  form.addEventListener('submit', async e => {
    e.preventDefault(); b.disabled = true;
    try {
      if (vorgang) { await ruf('POST', '/api/auth/email/verify', { challenge: vorgang.challenge, code: feld.value }); vorgang = null; stand = null; await lade(); location.hash = '#heute'; }
      else vorgang = { email: feld.value.trim(), ...await ruf('POST', '/api/auth/email/start', { email: feld.value }) };
      zeige();
    } catch (x) { fehler.textContent = x.message; fehler.hidden = false; b.disabled = false; }
  });
  return form;
}
// Erinnerungen: Web Push. Auf dem iPhone geht das nur, wenn die App auf dem Home-Bildschirm liegt.
const kannPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushAbo = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
async function pushAn() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Mitteilungen sind für Discipals gesperrt. Erlaube sie in den Einstellungen deines Geräts.');
  const { key } = await ruf('GET', '/api/push/key'), reg = await navigator.serviceWorker.ready;
  const abo = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await ruf('POST', '/api/push/subscribe', { endpoint: abo.endpoint });
}
async function pushAus() {
  const abo = await pushAbo();
  if (abo) { await ruf('DELETE', '/api/push/subscribe', { endpoint: abo.endpoint }).catch(() => {}); await abo.unsubscribe(); }
}
async function erinnerungen() {
  const kasten = el('div', 'leer'), hin = el('p', 'wort');
  hin.setAttribute('role', 'status');
  kasten.append(el('div', 'titel', 'Erinnerungen'));
  if (!kannPush()) {
    kasten.append(el('div', 'wort lang', 'Dieses Gerät kann hier keine Mitteilungen bekommen. Auf dem iPhone klappt es, sobald du Discipals über „Teilen“ zum Home-Bildschirm hinzufügst.'));
    return kasten;
  }
  const an = Notification.permission === 'granted' && !!await pushAbo().catch(() => null);
  kasten.append(el('div', 'wort lang', an ? 'Du bekommst eine Mitteilung, wenn jemand aus deiner Gruppe abhakt und du noch fehlst.' : 'Lass dich anstupsen, wenn jemand aus deiner Gruppe abhakt und du noch fehlst.'),
    knopf(an ? 'link' : 'haken schmal', an ? 'Erinnerungen ausschalten' : 'Erinnerungen einschalten', null, async () => {
      try { await (an ? pushAus() : pushAn()); zeige(); } catch (x) { hin.textContent = x.message; }
    }), hin);
  return kasten;
}
async function profil() {
  pille.textContent = 'Streak';
  const k = await ruf('GET', '/api/calendar').catch(() => null);
  if (!k) return platzhalter('Profil', 'Der Kalender lässt sich gerade nicht laden.');
  const held = el('div', 'held');
  held.append(el('div', 'zahl', String(k.streak)), el('div', 'sticker', `Rekord: ${mz(k.record, 'Tag', 'Tage')}`));
  const kasten = el('div', 'kalender'), kopf = el('div', 'kkopf'), legende = el('div', 'legende'), feld = el('div', 'felder');
  legende.append(el('span', '', 'weniger'));
  for (const n of [0, 1, 2, 3]) legende.append(el('span', 'f s' + n));
  legende.append(el('span', '', 'mehr'));
  kopf.append(el('h2', '', 'Alle Challenges'), legende);
  for (const t of k.days) {
    const f = el('span', 'f s' + t.level);
    if (t.day) f.title = `${tagText(t.day)}: ${t.count}`;
    feld.append(f);
  }
  feld.setAttribute('role', 'img'); feld.setAttribute('aria-label', `Abgehakte Challenges pro Tag in den letzten 15 Wochen, insgesamt ${k.total}`);
  kasten.append(kopf, feld, el('p', 'wort', `Insgesamt ${k.total} Mal abgehakt. Eine Spalte ist eine Woche, oben steht der Montag.`));
  const teile = [el('p', 'vor', 'Tage in Folge:'), held, kasten];
  {
    const ich = await ruf('GET', '/api/me').catch(() => null), zeile = el('div', 'tun');
    zeile.append(el('div', 'fertig', ich ? `Angemeldet als ${ich.name}` : ''), knopf('link', 'Abmelden', null, async () => { await ruf('POST', '/api/auth/logout', {}).catch(() => {}); stand = null; await lade(); zeige(); }));
    teile.push(zeile);
    if (ich) teile.push(await erinnerungen());
    if (ich && kannPasskey()) {
      const { passkeys } = await ruf('GET', '/api/passkeys').catch(() => ({ passkeys: 0 })), kasten = el('div', 'leer'), hin = el('p', 'wort');
      kasten.append(el('div', 'titel', passkeys ? mz(passkeys, 'Passkey eingerichtet', 'Passkeys eingerichtet') : 'Schneller anmelden'),
        el('div', 'wort lang', 'Mit einem Passkey reicht beim nächsten Mal dein Fingerabdruck oder dein Gesicht.'),
        knopf('haken schmal', passkeys ? 'Weiteren Passkey einrichten' : 'Passkey einrichten', null, async () => {
          try { await passkeyAnlegen(ich); zeige(); } catch (x) { hin.textContent = x.name === 'NotAllowedError' ? 'Abgebrochen.' : x.message; }
        }), hin);
      hin.setAttribute('role', 'status');
      if (passkeys) kasten.append(knopf('link', 'Alle Passkeys löschen', null, async () => { await ruf('DELETE', '/api/passkeys').catch(() => {}); zeige(); }));
      teile.push(kasten);
    }
  }
  if (location.hash === '#profil') seite.replaceChildren(...teile);
}

// Startseite für Besucher ohne Anmeldung: zeigt, worum es geht. Nichts davon ist bedienbar, nichts wird geladen.
const NECK = ['Mira hat 24 Liegestütze erledigt und grinst gerade sehr.', 'Jonas ist durch. Arme noch im Bett?', 'Tessa wartet auf dich. Das macht sich nicht von allein.', 'Kurze Durchsage: Alle haben schon. Du noch nicht.', 'Mira stupst dich an: Ausreden zählen nicht.'];
const LAUFBAND = ['Wo bist du?', 'Arme noch im Bett?', 'Und du so?', 'Ausreden zählen nicht', 'Du bist dran', 'Heute noch?'];
// Zwei gezeichnete Figuren: Mira ist seit dem Morgen durch, Ben legt kurz vor Mitternacht los
const MEME_MIRA = '<svg viewBox="0 0 160 130" aria-hidden="true"><path class="boden" d="M10 118h140"/><g class="wipp"><ellipse class="koerper gelb" cx="74" cy="80" rx="40" ry="37"/><rect class="brille" x="48" y="62" width="22" height="14" rx="5"/><rect class="brille" x="76" y="62" width="22" height="14" rx="5"/><path class="strich" d="M70 68h6M48 68l-9-4M98 68l9-4"/><path class="strich" d="M60 92q14 11 28 0"/></g><rect class="tasse" x="122" y="92" width="20" height="24" rx="4"/><path class="strich" d="M142 98q9 1 0 12"/><path class="strich dampf" d="M128 84q-5-6 0-12M136 84q-5-6 0-12"/></svg>';
const MEME_BEN = '<svg viewBox="0 0 160 130" aria-hidden="true"><path class="boden" d="M10 118h140"/><g class="drueck"><path class="strich" d="M48 92v26M112 92v26"/><ellipse class="koerper blau" cx="80" cy="84" rx="48" ry="25"/><circle class="auge" cx="66" cy="78" r="8"/><circle class="auge" cx="94" cy="78" r="8"/><circle class="pupille" cx="67" cy="80" r="2.500"/><circle class="pupille" cx="95" cy="80" r="2.500"/><path class="strich" d="M68 96q4-5 8 0t8 0 8 0"/></g><path class="tropf" d="M30 58q-5 9 0 12 5-3 0-12z"/><path class="tropf zwei" d="M132 50q-5 9 0 12 5-3 0-12z"/><path class="tropf drei" d="M118 30q-5 9 0 12 5-3 0-12z"/></svg>';
let takt = null;
function willkommen() {
  const a = el('a', '', 'Anmelden'); a.href = '#anmelden'; pille.replaceChildren(a);
  const stick = (klasse, text) => el('div', 'sticker ' + klasse, text);
  const los = text => { const l = el('a', 'los', text); l.href = '#anmelden'; l.insertAdjacentHTML('beforeend', '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M4 10h12M11 5l5 5-5 5"/></svg>'); return l; };
  const buehne = el('section', 'buehne');
  const kleber = el('div', 'kleber'); kleber.setAttribute('aria-hidden', 'true');
  kleber.append(stick('s-a', 'Mira, 07:12'), stick('s-b', 'Jonas, 08:40'), stick('s-c', 'Ben fehlt noch'));
  const blubber = el('div', 'blubber'); blubber.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 7; i++) blubber.append(el('span'));
  buehne.append(blubber, el('h1', '', 'Wer hat heute schon?'), kleber,
    el('p', 'lang', 'Discipals ist für Challenges mit deinen Leuten. Einen Monat lang, jeden Tag, alle zusammen. Und alle sehen, wer schon hat.'), los('Anmelden und mitmachen'));
  const treppe = el('section', 'treppe'), reihe = el('div', 'stufen');
  reihe.setAttribute('aria-hidden', 'true');
  for (const n of [1, 2, 3, 5, 8, 13, 24]) reihe.append(el('span', '', String(n)));
  treppe.append(el('p', 'vor', 'Liegestütze im Dezember:'), reihe, el('h2', '', 'Jeden Tag eine mehr.'), el('p', 'lang', 'Am ersten Tag eine, an Heiligabend vierundzwanzig. Oder lesen, kalt duschen, Treppen steigen: Ihr sucht euch aus, was zählt.'));
  const push = el('section', 'stups-bild'), blase = el('div', 'blase');
  const spruch = el('div', '', NECK[0]);
  blase.append(el('div', 'von', 'Die Jungs · jetzt'), spruch);
  // Die Sprüche wechseln durch, jeder ploppt neu auf. Wer weniger Bewegung will, sieht nur den ersten.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let n = 0;
    takt = setInterval(() => { spruch.textContent = NECK[++n % NECK.length]; blase.classList.remove('plopp'); void blase.offsetWidth; blase.classList.add('plopp'); }, 3200);
  }
  const band = el('div', 'band'), lauf = el('div', 'laeufer'); band.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 2; i++) for (const t of LAUFBAND) lauf.append(el('span', '', t));
  band.append(lauf);
  const meme = el('section', 'meme'), bilder = el('div', 'paar');
  for (const [oben, bild, unten] of [['Mira, 07:12', MEME_MIRA, 'Längst durch.'], ['Ben, 23:58', MEME_BEN, 'Noch 24.']]) {
    const f = el('figure', 'bildwitz'), b = el('div'); b.innerHTML = bild;
    f.append(el('div', 'oben', oben), b, el('figcaption', '', unten)); bilder.append(f);
  }
  meme.append(bilder, el('h2', '', 'Es gibt zwei Sorten.'), el('p', 'lang', 'Die einen sind vor dem Kaffee fertig. Die anderen brauchen jemanden, der nervt. Zusammen klappt es.'));
  push.append(blase, stick('s-d', 'Und du so?'), el('h2', '', 'Wer fehlt, hört davon.'), el('p', 'lang', 'Hakt jemand ab, bekommen die anderen einen frechen Spruch aufs Handy. Wer durch ist, darf anstupsen.'));
  const streak = el('section', 'lauf'), feld = el('div', 'felder');
  feld.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 105; i++) { const f = el('span', 'f s' + (i < 20 ? (i * 7) % 5 === 0 ? 1 : 0 : i > 100 ? 0 : Math.min(3, 1 + Math.floor(i / 36) + (i * 5) % 3 % 2))); f.style.setProperty('--i', i); feld.append(f); }
  streak.append(feld, el('h2', '', 'Dranbleiben sieht man.'), el('p', 'lang', 'Jeder abgehakte Tag färbt deinen Kalender. Je mehr an einem Tag, desto dunkler.'));
  const fuss = el('section', 'fuss');
  fuss.append(el('h2', '', 'Und du so?'), el('p', 'lang', 'Melde dich an, leg eine Gruppe an und schick deinen Leuten den Link. Oder lass dich einladen.'), los('Anmelden und mitmachen'));
  const lp = el('div', 'lp'); lp.append(buehne, band, treppe, push, meme, streak, fuss);
  seite.replaceChildren(lp);
  // Was ins Bild kommt, legt los
  const teile = lp.querySelectorAll('section');
  if (!('IntersectionObserver' in window)) return teile.forEach(t => t.classList.add('da'));
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('da'); io.unobserve(e.target); } }), { threshold: .3 });
  teile.forEach(t => io.observe(t));
}
async function anmelden() {
  pille.textContent = 'Anmelden';
  if (!wege) wege = await ruf('GET', '/api/auth/providers').catch(() => null);
  const zurueck = el('a', 'link zurueck', 'Zurück zur Startseite'); zurueck.href = '#';
  if (!echt && /^#(anmelden|profil)$/.test(location.hash)) seite.replaceChildren(el('h1', 'gross', 'Schön, dass du da bist.'), anmeldung(), zurueck);
}
const SEITEN = { heute, gruppen, profil };
function zeige() {
  clearInterval(takt);
  document.body.classList.toggle('gast', !echt);
  if (!echt) return /^#join=/i.test(location.hash) ? heute() : /^#(anmelden|profil)$/.test(location.hash) ? anmelden() : willkommen();
  const gemerkt = sessionStorage.getItem(MERK);
  if (gemerkt) { sessionStorage.removeItem(MERK); if (/^[a-z0-9]{4,20}$/i.test(gemerkt)) return void (location.hash = '#join=' + gemerkt); }
  const name = SEITEN[location.hash.slice(1)] ? location.hash.slice(1) : 'heute';
  for (const a of document.querySelectorAll('.nav a')) a.dataset.seite === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  SEITEN[name]();
}
addEventListener('hashchange', zeige);
lade().then(zeige);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
