// Rechnen mit Kalendertagen ('YYYY-MM-DD'), ohne Uhrzeit und ohne Datenbank. Wird vom Worker und von den Tests genutzt.
const MS = 864e5;
const zahl = tag => Date.UTC(+tag.slice(0, 4), +tag.slice(5, 7) - 1, +tag.slice(8, 10));
const text = ms => new Date(ms).toISOString().slice(0, 10);

export const plus = (tag, n) => text(zahl(tag) + n * MS);
export const abstand = (von, bis) => Math.round((zahl(bis) - zahl(von)) / MS);

// Wochentag, Montag = 0
export const wochentag = tag => (new Date(zahl(tag)).getUTCDay() + 6) % 7;

// Der Kalendertag in einer Zeitzone, z. B. heute('Europe/Berlin')
export function heute(zone, jetzt = new Date()) {
  const t = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(jetzt).map(p => [p.type, p.value]));
  return `${t.year}-${t.month}-${t.day}`;
}

// Nummer des Tages in der Challenge (1 = erster Tag) oder null, wenn der Tag nicht dazugehört
export function tagNr(challenge, tag) {
  const n = abstand(challenge.startDay, tag) + 1;
  return n >= 1 && n <= challenge.days ? n : null;
}

// Ziel des Tages: am ersten Tag startAmount, danach jeden Tag step mehr. 0 heißt: nur abhaken.
export function ziel(challenge, tag) {
  const n = tagNr(challenge, tag);
  return n === null ? null : challenge.startAmount + challenge.step * (n - 1);
}

// Serie: so viele Tage in Folge bis heute. Ist heute noch offen, zählt die Serie bis gestern weiter.
export function serie(tage, heuteTag) {
  const da = new Set(tage);
  let tag = da.has(heuteTag) ? heuteTag : plus(heuteTag, -1), n = 0;
  while (da.has(tag)) { n++; tag = plus(tag, -1); }
  return n;
}

// Längste Serie überhaupt
export function rekord(tage) {
  const sortiert = [...new Set(tage)].sort();
  let best = 0, lauf = 0, davor = null;
  for (const tag of sortiert) {
    lauf = davor && abstand(davor, tag) === 1 ? lauf + 1 : 1;
    if (lauf > best) best = lauf;
    davor = tag;
  }
  return best;
}

// Streak-Kalender: pro Tag die Zahl der abgehakten Challenges, als Stufe 0 bis 3 (3 = drei oder mehr)
export function stufen(eintraege, von, bis) {
  const zaehler = new Map();
  for (const e of eintraege) zaehler.set(e.day, (zaehler.get(e.day) || 0) + 1);
  const out = [];
  for (let tag = von; tag <= bis; tag = plus(tag, 1)) {
    const n = zaehler.get(tag) || 0;
    out.push({ day: tag, count: n, level: Math.min(n, 3) });
  }
  return out;
}

// Zeitraum einer Gruppe, in dem ein Tag liegt, mit versatz der davor (-1) oder danach (1).
// Monatlich ist das der Kalendermonat, sonst ein Abschnitt fester Länge, gezählt ab dem Anker.
export function zeitraum(rhythmus, tag, versatz = 0) {
  if (rhythmus.kind === 'days') {
    const start = plus(rhythmus.anchor, (Math.floor(abstand(rhythmus.anchor, tag) / rhythmus.days) + versatz) * rhythmus.days);
    return { start, end: plus(start, rhythmus.days - 1) };
  }
  const jahr = +tag.slice(0, 4), monat = +tag.slice(5, 7) - 1 + versatz;
  return { start: text(Date.UTC(jahr, monat, 1)), end: text(Date.UTC(jahr, monat + 1, 0)) };
}

// Der Tag, für den man heute abhakt: bei einer Anti-Challenge gestern, sonst heute
export const meldeTag = (challenge, tag) => challenge.kind === 'anti' ? plus(tag, -1) : tag;

// Was heute zu tun ist, in Worten. Sagt die Einheit nicht, worum es geht (Minuten, Sekunden), steht der Name davor.
// Nennt der Name die Zahl schon selbst („10 Seiten lesen“), reicht er allein.
export function nenne(c, zahl) {
  const name = c.title, einheit = (c.unit || '').trim();
  if (!(zahl > 0)) return name;
  if (!einheit || einheit.toLowerCase() === name.toLowerCase()) return `${zahl} ${einheit || name}`;
  if (name.replace(/[.\s]/g, '').includes(String(zahl))) return name;
  return `${name} · ${zahl} ${einheit}`;
}
