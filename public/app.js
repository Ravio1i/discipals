// Grundgerüst: Die Heute-Seite läuft mit Beispieldaten, bis Anmeldung und Gruppen dazukommen (Schritt 3).
// Kein Build: der Browser lädt diese Datei direkt.
const BEISPIEL = {
  challenge: 'Liegestütz-Dezember', tag: 24, tage: 31, ziel: 24, serie: 23,
  leute: [
    { name: 'Mira', farbe: '#FFD23F', zeit: '07:12', wort: 'Vor dem Kaffee.' },
    { name: 'Jonas', farbe: '#9BE7FF', zeit: '08:40', wort: 'Die letzten vier waren hässlich.' },
    { name: 'Tessa', farbe: '#B8F5A0', zeit: '09:05', wort: 'Tag 12 in Folge.' },
  ],
  fehlt: 'Ben', spruch: 'Mira fragt: Arme noch im Bett?',
};
const HAKEN = '<svg aria-hidden="true" viewBox="0 0 20 20"><path d="M4 10.5l4 4L16 6"/></svg>';
const seite = document.getElementById('seite'), pille = document.getElementById('tag');
let erledigt = null;

// Baut ein Element. Texte gehen immer über textContent, nie als HTML.
function el(tag, klasse, text) {
  const e = document.createElement(tag);
  if (klasse) e.className = klasse;
  if (text != null) e.textContent = text;
  return e;
}
function karte(p, klasse) {
  const li = el('li', 'karte' + (klasse ? ' ' + klasse : ''));
  const bild = el('div', 'bild', p.name[0]); bild.style.background = p.farbe; bild.setAttribute('aria-hidden', 'true');
  const text = el('div', 'text'), name = el('div', 'name');
  name.append(el('span', '', p.name), el('span', 'zeit', p.zeit));
  text.append(name, el('div', 'wort', p.wort));
  li.append(bild, text);
  return li;
}

function heute() {
  const d = BEISPIEL;
  pille.textContent = `Tag ${d.tag} von ${d.tage}`;
  const held = el('div', 'held');
  held.append(el('div', 'zahl', String(d.ziel)), el('div', 'sticker', `${d.serie + (erledigt ? 1 : 0)} Tage Streak`),
    el('div', 'sticker zwei', erledigt ? `abgehakt um ${erledigt}` : 'eine mehr als gestern'));
  const tun = el('div', 'tun');
  if (erledigt) {
    const zurueck = el('button', 'link', 'Rückgängig');
    zurueck.addEventListener('click', () => { erledigt = null; zeige(); });
    tun.append(el('div', 'fertig', `Erledigt. Morgen sind es ${d.ziel + 1}.`), zurueck);
  } else {
    const haken = el('button', 'haken'); haken.innerHTML = HAKEN; haken.append('Abhaken');
    haken.addEventListener('click', () => { erledigt = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); zeige(); });
    tun.append(haken);
  }
  const liste = el('ul', 'liste');
  if (erledigt) liste.append(karte({ name: 'Du', farbe: '#fff', zeit: erledigt, wort: 'Gerade abgehakt.' }, 'ich'));
  for (const p of d.leute) liste.append(karte(p));
  const fehlt = el('li', 'karte fehlt'), text = el('div', 'text');
  text.append(el('div', 'name', erledigt ? `Es fehlt noch ${d.fehlt}` : `Es fehlen ${d.fehlt} und du`), el('div', 'wort', d.spruch));
  fehlt.append(text); liste.append(fehlt);
  const schon = d.leute.length + (erledigt ? 1 : 0);
  seite.replaceChildren(el('p', 'vor', `${d.challenge}, heute:`), held, tun, el('h1', 'titel', `${schon} von 5 haben schon`), liste,
    el('p', 'hinweis', 'Das sind Beispieldaten. Anmeldung, Gruppen und echtes Abhaken kommen als Nächstes.'));
}

function platzhalter(titel, text) {
  pille.textContent = 'Grundgerüst';
  const kasten = el('div', 'leer');
  kasten.append(el('h1', '', titel), el('div', '', text));
  seite.replaceChildren(kasten);
}

const SEITEN = {
  heute,
  gruppen: () => platzhalter('Gruppen', 'Hier legst du Gruppen an, lädst per Link ein und suchst die nächste Challenge aus dem Pool aus.'),
  profil: () => platzhalter('Profil', 'Hier kommen Anmeldung, Passkey und dein Streak-Kalender hin.'),
};
function zeige() {
  const name = SEITEN[location.hash.slice(1)] ? location.hash.slice(1) : 'heute';
  for (const a of document.querySelectorAll('.nav a')) a.dataset.seite === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  SEITEN[name]();
}
addEventListener('hashchange', zeige);
zeige();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
