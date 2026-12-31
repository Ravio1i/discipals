// Gruppen, Challenges und Abhaken. Jede Funktion bekommt die Datenbank und die Kennung der angemeldeten Person.
import { POOL } from './pool.js';
import { abstand, heute, plus, tagNr, ziel, serie, rekord, stufen, wochentag, zeitraum, meldeTag, nenne } from './tage.js';

export class Fehler extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const zufall = (n = 16) => b64(crypto.getRandomValues(new Uint8Array(n)));
// Einladungscodes ohne Zeichen, die man verwechselt (0/O, 1/l/I)
const ZEICHEN = 'abcdefghjkmnpqrstuvwxyz23456789';
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => ZEICHEN[b % ZEICHEN.length]).join('');
const TAG = /^\d{4}-\d{2}-\d{2}$/;

export function text(wert, max, feld, pflicht = true) {
  const t = typeof wert === 'string' ? wert.trim().replace(/\s+/g, ' ') : '';
  if (pflicht && !t) throw new Fehler(422, 'field_required', `${feld} fehlt.`);
  if (t.length > max) throw new Fehler(422, 'field_too_long', `${feld} darf höchstens ${max} Zeichen haben.`);
  return t;
}
function zahl(wert, min, max, feld) {
  if (!Number.isInteger(wert) || wert < min || wert > max) throw new Fehler(422, 'field_invalid', `${feld} passt nicht.`);
  return wert;
}
// So viele Farben kennt die Oberfläche (Klassen f0 bis f5)
const FARBEN = 6;
const lies = c => ({ id: c.id, groupId: c.group_id, title: c.title, unit: c.unit, startDay: c.start_day, days: c.days, startAmount: c.start_amount, step: c.step, needsPhoto: !!c.needs_photo, needsText: !!c.needs_text, teasing: !!c.teasing, kind: c.kind, color: c.color ?? null });

// Mehrere Abfragen in einem Gang zur Datenbank: Jeder Gang kostet Zeit, egal wie klein die Abfrage ist.
const zusammen = async (db, ...abfragen) => (await db.batch(abfragen)).map(r => r.results);

async function mitglied(db, userId, groupId) {
  const g = await db.prepare('SELECT g.id, g.name, g.image_key, g.timezone, g.invite_code, g.invite_by, g.edit_by, g.period, g.period_days, g.period_anchor, m.role, m.joined_at FROM groups g JOIN members m ON m.group_id=g.id WHERE g.id=? AND m.user_id=?').bind(groupId, userId).first();
  // Wer nicht dazugehört, erfährt nicht, ob es die Gruppe gibt
  if (!g) throw new Fehler(404, 'group_not_found', 'Diese Gruppe gibt es nicht.');
  return g;
}
// Rechte wie in einer Chat-Gruppe: Admins dürfen alles. Ob alle einladen und bearbeiten (Name, Challenges) dürfen, stellen die Admins ein.
const rechte = g => ({ admin: g.role === 'admin', invite: g.role === 'admin' || g.invite_by === 'all', edit: g.role === 'admin' || g.edit_by === 'all' });
// Der Rhythmus gibt vor, von wann bis wann eine Challenge läuft: monatlich oder in Abschnitten fester Länge
const rhythmus = g => ({ kind: g.period, days: g.period_days, anchor: g.period_anchor });
const rhythmusWahl = (eingabe, alt) => {
  const kind = eingabe?.period ?? alt.kind, days = eingabe?.periodDays ?? alt.days;
  if (kind !== 'month' && kind !== 'days') throw new Fehler(422, 'field_invalid', 'Der Rhythmus passt nicht.');
  return { kind, days: kind === 'days' ? zahl(days, 2, 366, 'Die Länge des Zeitraums') : alt.days };
};
async function mitRecht(db, userId, groupId, was) {
  const g = await mitglied(db, userId, groupId);
  if (!rechte(g)[was]) throw new Fehler(403, 'admin_only', 'Das dürfen in dieser Gruppe nur Admins.');
  return g;
}

// Neue Gruppe aus dem geführten Anlegen: Name, Rhythmus, wer einladen darf und auf Wunsch gleich die Challenge für den ersten Zeitraum
export async function neueGruppe(db, userId, eingabe, jetzt = Date.now()) {
  const name = text(eingabe?.name, 40, 'Der Name'), r = rhythmusWahl(eingabe, { kind: 'month', days: 14 });
  const inviteBy = eingabe?.inviteBy ?? 'all';
  if (inviteBy !== 'all' && inviteBy !== 'admins') throw new Fehler(422, 'field_invalid', 'Die Einstellung passt nicht.');
  const g = { id: zufall(), name, inviteCode: code(), period: r.kind, periodDays: r.days, inviteBy };
  // Abschnitte fester Länge zählen ab dem Tag, an dem die Gruppe entsteht
  await db.batch([
    db.prepare('INSERT INTO groups(id, name, invite_code, created_by, created_at, invite_by, period, period_days, period_anchor) VALUES(?,?,?,?,?,?,?,?,?)').bind(g.id, name, g.inviteCode, userId, jetzt, inviteBy, r.kind, r.days, heute('Europe/Berlin', new Date(jetzt))),
    db.prepare("INSERT INTO members(group_id, user_id, joined_at, role) VALUES(?,?,?,'admin')").bind(g.id, userId, jetzt),
  ]);
  if (eingabe?.challenge) {
    try { g.challenge = await starteChallenge(db, userId, g.id, { ...eingabe.challenge, period: 0, startDay: undefined, days: undefined }, jetzt); }
    catch (e) { await db.batch([db.prepare('DELETE FROM members WHERE group_id=?').bind(g.id), db.prepare('DELETE FROM groups WHERE id=?').bind(g.id)]); throw e; }
  }
  return g;
}

// Die eigene Reihenfolge der Gruppen. Gruppen, die in der Liste fehlen, rücken ans Ende. Fremde Kennungen bewirken nichts und werden nicht verraten.
export async function sortiere(db, userId, eingabe) {
  const order = eingabe?.order;
  if (!Array.isArray(order) || order.length > 500 || !order.every(id => typeof id === 'string' && id.length <= 40) || new Set(order).size !== order.length) throw new Fehler(422, 'field_invalid', 'Die Reihenfolge passt nicht.');
  await db.prepare('UPDATE members SET position=(SELECT j.key FROM json_each(?2) j WHERE j.value=members.group_id) WHERE user_id=?1').bind(userId, JSON.stringify(order)).run();
  return { sorted: true };
}

export async function beitreten(db, userId, eingabe, jetzt = Date.now()) {
  const c = text(eingabe?.code, 20, 'Der Code').toLowerCase();
  const g = await db.prepare('SELECT id, name FROM groups WHERE invite_code=?').bind(c).first();
  if (!g) throw new Fehler(404, 'invite_not_found', 'Dieser Einladungslink gilt nicht mehr.');
  await db.prepare('INSERT OR IGNORE INTO members(group_id, user_id, joined_at) VALUES(?,?,?)').bind(g.id, userId, jetzt).run();
  return g;
}

// Vorschau einer Einladung, ohne Anmeldung (ADR-0016): Der Code ist der Leseschlüssel. Es gibt nur, was die Gruppe
// als Ganzes beschreibt: Name, Zahl der Leute und die laufende Challenge. Nie Namen, Kennungen, Einträge oder das Bild.
export async function einladung(db, wert, jetzt = Date.now()) {
  const c = typeof wert === 'string' && /^[a-z0-9]{4,20}$/i.test(wert) ? wert.toLowerCase() : null;
  const g = c && await db.prepare('SELECT id, name, timezone, (SELECT COUNT(*) FROM members m WHERE m.group_id=groups.id) AS leute FROM groups WHERE invite_code=?').bind(c).first();
  if (!g) throw new Fehler(404, 'invite_not_found', 'Dieser Einladungslink gilt nicht mehr.');
  const tag = heute(g.timezone, new Date(jetzt));
  // Laufen mehrere, zählt die, die am längsten läuft
  const l = (await db.prepare('SELECT title, start_day, days, kind, color FROM challenges WHERE group_id=? AND start_day<=? ORDER BY start_day, created_at').bind(g.id, tag).all()).results
    .find(z => plus(z.start_day, z.days - 1) >= tag);
  return { name: g.name, members: g.leute, challenge: l ? { title: l.title, day: abstand(l.start_day, tag) + 1, days: l.days, kind: l.kind, color: l.color ?? null } : null };
}

// Alles zu einer Gruppe: wer dabei ist und welche Challenges laufen, kommen oder vorbei sind
export async function gruppe(db, userId, groupId, jetzt = Date.now()) {
  const g = await mitglied(db, userId, groupId), tag = heute(g.timezone, new Date(jetzt));
  const [leute, zeilen] = await zusammen(db,
    db.prepare('SELECT u.id, u.name, m.joined_at, m.role, (SELECT COUNT(*) FROM checkins k WHERE k.group_id=m.group_id AND k.user_id=u.id AND k.slip=0) AS n FROM users u JOIN members m ON m.user_id=u.id WHERE m.group_id=? ORDER BY m.joined_at').bind(groupId),
    db.prepare('SELECT * FROM challenges WHERE group_id=? ORDER BY start_day DESC, created_at DESC').bind(groupId));
  const cs = zeilen.map(lies);
  const zustand = c => c.startDay > tag ? 'upcoming' : tagNr(c, tag) === null ? 'done' : 'running';
  // Wer erst in eine laufende Challenge eingestiegen ist: an welchem Tag von welcher (die am längsten läuft).
  const laeuft = cs.filter(c => zustand(c) === 'running').at(-1);
  const seit = p => { const n = laeuft && tagNr(laeuft, heute(g.timezone, new Date(p.joined_at))); return n > 1 ? { day: n, title: laeuft.title } : null; };
  return {
    id: g.id, name: g.name, image: bildMarke(g.image_key), inviteCode: rechte(g).invite ? g.invite_code : null, can: rechte(g), inviteBy: g.invite_by, editBy: g.edit_by,
    members: leute.map(p => ({ id: p.id, name: p.name, me: p.id === userId, admin: p.role === 'admin', joinedAt: p.joined_at, checkins: p.n, since: seit(p) })),
    period: { kind: g.period, days: g.period_days },
    challenges: cs.map(c => ({ id: c.id, title: c.title, kind: c.kind, state: zustand(c), day: tagNr(c, tag), days: c.days, startDay: c.startDay, needsPhoto: c.needsPhoto, needsText: c.needsText, teasing: c.teasing }))
      .sort((a, b) => ['running', 'upcoming', 'done'].indexOf(a.state) - ['running', 'upcoming', 'done'].indexOf(b.state)),
  };
}
// Ein Zeitraum der Gruppe mit seinen Challenges: der laufende (versatz 0), frühere (negativ) oder kommende (positiv).
// mine ist mein Verlauf in der Challenge bis heute: 1 = abgehakt, 0 = verpasst, - = da war ich noch nicht dabei.
export async function zeitraumDer(db, userId, groupId, versatz = 0, jetzt = Date.now()) {
  if (!Number.isInteger(versatz) || versatz < -120 || versatz > 24) throw new Fehler(422, 'field_invalid', 'Der Zeitraum passt nicht.');
  const g = await mitglied(db, userId, groupId), tag = heute(g.timezone, new Date(jetzt)), z = zeitraum(rhythmus(g), tag, versatz);
  const dabei = heute(g.timezone, new Date(g.joined_at));
  const [zeilen, eigene, mengen, ideen, stimmen] = await zusammen(db,
    db.prepare('SELECT * FROM challenges WHERE group_id=? AND start_day<=? ORDER BY start_day, created_at').bind(groupId, z.end),
    db.prepare('SELECT challenge_id, day, slip FROM checkins WHERE group_id=? AND user_id=?').bind(groupId, userId),
    db.prepare('SELECT challenge_id, COUNT(*) AS n FROM checkins WHERE group_id=? GROUP BY challenge_id').bind(groupId),
    db.prepare('SELECT s.*, u.name AS von FROM suggestions s LEFT JOIN users u ON u.id=s.created_by WHERE s.group_id=? AND s.start_day<=? ORDER BY s.start_day, s.created_at').bind(groupId, z.end),
    // Gezählt werden nur Stimmen von Leuten, die noch in der Gruppe sind
    db.prepare('SELECT v.suggestion_id, v.user_id, u.name FROM suggestion_votes v JOIN suggestions s ON s.id=v.suggestion_id JOIN members m ON m.group_id=s.group_id AND m.user_id=v.user_id JOIN users u ON u.id=v.user_id WHERE s.group_id=? ORDER BY v.created_at, v.rowid').bind(groupId));
  const cs = zeilen.map(lies).filter(c => plus(c.startDay, c.days - 1) >= z.start), menge = new Map(mengen.map(e => [e.challenge_id, e.n]));
  const challenges = [];
  for (const c of cs) {
    const ende = plus(c.startDay, c.days - 1), bis = tag < ende ? tag : ende, meine = new Map(eigene.filter(e => e.challenge_id === c.id).map(e => [e.day, e.slip]));
    const mine = c.startDay > tag ? '' : Array.from({ length: abstand(c.startDay, bis) + 1 }, (_, i) => { const t = plus(c.startDay, i); return meine.has(t) ? (meine.get(t) ? 'x' : '1') : t < dabei ? '-' : '0'; }).join('');
    challenges.push({ id: c.id, title: c.title, unit: c.unit, startAmount: c.startAmount, step: c.step, kind: c.kind, color: c.color, entries: menge.get(c.id) ?? 0, state: c.startDay > tag ? 'upcoming' : ende < tag ? 'done' : 'running', startDay: c.startDay, endDay: ende, days: c.days, day: tagNr(c, tag), needsPhoto: c.needsPhoto, needsText: c.needsText, teasing: c.teasing, mine });
  }
  // Vorschläge stehen in jedem Zeitraum, den sie berühren, solange ihre Zeit nicht vorbei ist
  const suggestions = ideen.filter(v => { const e = plus(v.start_day, v.days - 1); return e >= z.start && e >= tag; }).map(v => vorschlagZeile(v, stimmen, userId, g));
  return { offset: versatz, start: z.start, end: z.end, today: tag, state: z.start > tag ? 'upcoming' : z.end < tag ? 'done' : 'running', can: rechte(g), challenges, suggestions };
}
export async function benenneUm(db, userId, groupId, eingabe) {
  await mitRecht(db, userId, groupId, 'edit');
  const name = text(eingabe?.name, 40, 'Der Name');
  await db.prepare('UPDATE groups SET name=? WHERE id=?').bind(name, groupId).run();
  return { id: groupId, name };
}
// Wer einladen und wer bearbeiten darf: 'all' oder 'admins'. Das stellen nur Admins ein.
export async function stelleEin(db, userId, groupId, eingabe) {
  const g = await mitRecht(db, userId, groupId, 'admin');
  const wahl = (wert, alt) => { if (wert == null) return alt; if (wert !== 'all' && wert !== 'admins') throw new Fehler(422, 'field_invalid', 'Die Einstellung passt nicht.'); return wert; };
  const inviteBy = wahl(eingabe?.inviteBy, g.invite_by), editBy = wahl(eingabe?.editBy, g.edit_by);
  await db.prepare('UPDATE groups SET invite_by=?, edit_by=? WHERE id=?').bind(inviteBy, editBy, groupId).run();
  return { id: groupId, inviteBy, editBy };
}
// Rhythmus ändern: monatlich oder alle n Tage. Laufende Challenges bleiben, wie sie sind.
// Abschnitte fester Länge beginnen nach dem Zeitraum, der gerade läuft, die Änderung gilt also ab dem nächsten.
export async function stelleRhythmus(db, userId, groupId, eingabe, jetzt = Date.now()) {
  const g = await mitRecht(db, userId, groupId, 'admin'), alt = rhythmus(g), neu = rhythmusWahl(eingabe, alt);
  const anker = neu.kind === 'days' && (alt.kind !== 'days' || alt.days !== neu.days) ? plus(zeitraum(alt, heute(g.timezone, new Date(jetzt))).end, 1) : alt.anchor;
  await db.prepare('UPDATE groups SET period=?, period_days=?, period_anchor=? WHERE id=?').bind(neu.kind, neu.days, anker, groupId).run();
  return { id: groupId, period: neu.kind, periodDays: neu.days };
}
const admins = (db, groupId) => db.prepare("SELECT COUNT(*) AS n FROM members WHERE group_id=? AND role='admin'").bind(groupId).first('n');
const letzterAdmin = () => new Fehler(409, 'last_admin', 'Eine Gruppe braucht mindestens einen Admin.');
async function anderes(db, groupId, zielId) {
  const z = await db.prepare('SELECT role FROM members WHERE group_id=? AND user_id=?').bind(groupId, String(zielId ?? '')).first();
  if (!z) throw new Fehler(404, 'member_not_found', 'Diese Person ist nicht in der Gruppe.');
  return z;
}
// Jemanden zum Admin machen oder es wieder nehmen. Eine Gruppe hat immer mindestens einen Admin.
export async function setzeAdmin(db, userId, groupId, zielId, eingabe) {
  await mitRecht(db, userId, groupId, 'admin');
  const z = await anderes(db, groupId, zielId), soll = eingabe?.admin === true;
  if (!soll && z.role === 'admin' && await admins(db, groupId) === 1) throw letzterAdmin();
  // Die Bedingung steht noch einmal in der Anweisung: Nehmen sich zwei Admins gleichzeitig das Recht, bleibt einer
  const r = await db.prepare("UPDATE members SET role=?1 WHERE group_id=?2 AND user_id=?3 AND (?1='admin' OR role<>'admin' OR (SELECT COUNT(*) FROM members WHERE group_id=?2 AND role='admin')>1)").bind(soll ? 'admin' : 'member', groupId, zielId).run();
  if (!r.meta.changes) throw letzterAdmin();
  return { id: zielId, admin: soll };
}
// Jemanden aus der Gruppe nehmen. Die Einträge der Person bleiben stehen.
export async function entferne(db, userId, groupId, zielId) {
  await mitRecht(db, userId, groupId, 'admin');
  if (zielId === userId) throw new Fehler(409, 'use_leave', 'Dich selbst nimmst du über Verlassen raus.');
  await anderes(db, groupId, zielId);
  await db.batch([
    db.prepare('DELETE FROM members WHERE group_id=? AND user_id=?').bind(groupId, zielId),
    db.prepare('DELETE FROM notifications WHERE group_id=? AND user_id=?').bind(groupId, zielId),
    db.prepare('DELETE FROM held_notifications WHERE group_id=? AND user_id=?').bind(groupId, zielId),
    // Was die Person nachts beim Anstupsen geschrieben hat, geht nicht mehr raus
    db.prepare('DELETE FROM held_notifications WHERE group_id=? AND author=?').bind(groupId, zielId),
  ]);
  return { removed: true };
}
// Bild der Gruppe. Nach außen geht nie der Schlüssel, nur eine Marke, die sich mit jedem neuen Bild ändert (für den Zwischenspeicher im Browser).
const bildMarke = key => key ? key.slice(key.lastIndexOf('/') + 1) : null;
// Wohin ein neues Bild gehört. Setzen und entfernen darf, wer die Gruppe bearbeiten darf.
export async function bildPlatz(db, userId, groupId) {
  await mitRecht(db, userId, groupId, 'edit');
  return `g/${groupId}/bild/${zufall()}`;
}
// Bild setzen (key) oder entfernen (null). replaced ist das alte Bild, das aus dem Speicher muss.
export async function setzeBild(db, userId, groupId, key) {
  await mitRecht(db, userId, groupId, 'edit');
  const vorn = `g/${groupId}/bild/`;
  if (key != null && !(typeof key === 'string' && key.startsWith(vorn) && /^[\w-]{1,40}$/.test(key.slice(vorn.length)))) throw new Fehler(422, 'field_invalid', 'Das Bild passt nicht.');
  // Das alte Bild wird im selben Schritt gelesen: Kommen zwei Bilder gleichzeitig, bliebe sonst eines für immer im Speicher
  const [alt] = await zusammen(db, db.prepare('SELECT image_key FROM groups WHERE id=?').bind(groupId), db.prepare('UPDATE groups SET image_key=? WHERE id=?').bind(key ?? null, groupId));
  if (!alt[0]) throw new Fehler(404, 'group_not_found', 'Diese Gruppe gibt es nicht.');
  return { id: groupId, image: bildMarke(key), replaced: alt[0].image_key && alt[0].image_key !== key ? alt[0].image_key : null };
}
// Das Bild sehen nur Mitglieder. Für alle anderen gibt es die Gruppe nicht.
export async function bildVon(db, userId, groupId) {
  let g; try { g = await mitglied(db, userId, groupId); } catch (_) { throw new Fehler(404, 'image_not_found', 'Dieses Bild gibt es nicht.'); }
  if (!g.image_key) throw new Fehler(404, 'image_not_found', 'Dieses Bild gibt es nicht.');
  return g.image_key;
}
// Neuer Einladungslink: der alte gilt ab sofort nicht mehr
export async function neuerLink(db, userId, groupId) {
  await mitRecht(db, userId, groupId, 'invite');
  const inviteCode = code();
  await db.prepare('UPDATE groups SET invite_code=? WHERE id=?').bind(inviteCode, groupId).run();
  return { id: groupId, inviteCode };
}
// Gruppe verlassen: die Einträge und Fotos bleiben in der Gruppe stehen. Geht der letzte Admin, rückt nach, wer am längsten dabei ist.
// Geht die letzte Person, verschwindet die Gruppe ganz; photoKeys sind dann die Fotos, die aus dem Speicher müssen.
// Alles läuft in einem Schritt und prüft dabei selbst, wer noch da ist: Gehen mehrere gleichzeitig, bliebe sonst eine Gruppe ohne Admin oder ohne Leute zurück.
export async function verlasse(db, userId, groupId) {
  await mitglied(db, userId, groupId);
  const leer = 'NOT EXISTS(SELECT 1 FROM members WHERE group_id=?1)', nun = (sql, ...werte) => db.prepare(sql).bind(groupId, ...werte);
  const r = await db.batch([
    nun('DELETE FROM notifications WHERE group_id=?1 AND user_id=?2', userId),
    nun('DELETE FROM held_notifications WHERE group_id=?1 AND user_id=?2', userId),
    nun('DELETE FROM members WHERE group_id=?1 AND user_id=?2', userId),
    nun("UPDATE members SET role='admin' WHERE group_id=?1 AND user_id=(SELECT user_id FROM members WHERE group_id=?1 ORDER BY joined_at, rowid LIMIT 1) AND NOT EXISTS(SELECT 1 FROM members WHERE group_id=?1 AND role='admin')"),
    // Ab hier nur, wenn niemand mehr da ist
    nun(`SELECT photo_key AS k FROM checkins WHERE group_id=?1 AND photo_key IS NOT NULL AND ${leer} UNION ALL SELECT image_key FROM groups WHERE id=?1 AND image_key IS NOT NULL AND ${leer}`),
    nun(`DELETE FROM checkins WHERE group_id=?1 AND ${leer}`),
    nun(`DELETE FROM teases WHERE challenge_id IN (SELECT id FROM challenges WHERE group_id=?1) AND ${leer}`),
    nun(`DELETE FROM notifications WHERE group_id=?1 AND ${leer}`),
    nun(`DELETE FROM held_notifications WHERE group_id=?1 AND ${leer}`),
    nun(`DELETE FROM suggestion_votes WHERE suggestion_id IN (SELECT id FROM suggestions WHERE group_id=?1) AND ${leer}`),
    nun(`DELETE FROM suggestions WHERE group_id=?1 AND ${leer}`),
    nun(`DELETE FROM challenges WHERE group_id=?1 AND ${leer}`),
    nun(`DELETE FROM groups WHERE id=?1 AND ${leer}`),
  ]);
  return { left: true, deleted: r.at(-1).meta.changes > 0, photoKeys: r[4].results.map(z => z.k) };
}
// Konto löschen (ADR-0015): Die Person verlässt jede Gruppe wie von Hand (Admin rückt nach, die letzte Person nimmt die Gruppe mit),
// dann verschwindet alles, was an ihr hängt, auch ihre Einträge und Fotos in Gruppen, die bleiben. photoKeys müssen aus dem Speicher.
export async function loescheKonto(db, userId) {
  const photoKeys = [];
  const { results } = await db.prepare('SELECT group_id FROM members WHERE user_id=? ORDER BY joined_at').bind(userId).all();
  for (const { group_id } of results) photoKeys.push(...(await verlasse(db, userId, group_id)).photoKeys);
  const [fotos] = await zusammen(db,
    db.prepare('SELECT photo_key FROM checkins WHERE user_id=? AND photo_key IS NOT NULL').bind(userId),
    // Wer eine Gruppe angelegt hat, steht dort als Gründer: Das geht auf die Person über, die am längsten dabei ist
    db.prepare('UPDATE groups SET created_by=(SELECT user_id FROM members WHERE group_id=groups.id ORDER BY joined_at, rowid LIMIT 1) WHERE created_by=?').bind(userId),
    db.prepare('DELETE FROM teases WHERE from_user=?1 OR to_user=?1').bind(userId),
    // Was die Person beim Anstupsen selbst geschrieben hat, liegt bei den anderen
    db.prepare('DELETE FROM notifications WHERE author=?').bind(userId),
    db.prepare('DELETE FROM held_notifications WHERE author=?').bind(userId),
    db.prepare('DELETE FROM suggestion_votes WHERE user_id=?1 OR suggestion_id IN (SELECT id FROM suggestions WHERE created_by=?1)').bind(userId),
    db.prepare('DELETE FROM suggestions WHERE created_by=?').bind(userId),
    // Offene Codes und die Zähler der letzten Stunden tragen die Adresse
    db.prepare("DELETE FROM login_codes WHERE email IN (SELECT subject FROM identities WHERE user_id=? AND provider='email')").bind(userId),
    db.prepare("DELETE FROM login_sends WHERE what IN (SELECT 'e|' || subject FROM identities WHERE user_id=? AND provider='email')").bind(userId),
    // Der Rest hängt am Konto und geht mit ihm: Einträge, Anmeldewege, Passkeys, Sitzungen, Geräte, Meldungen
    db.prepare('DELETE FROM users WHERE id=?').bind(userId));
  return { deleted: true, photoKeys: [...photoKeys, ...fotos.map(z => z.photo_key)] };
}
// Challenge umbenennen und verändern: Name, Zahl, Zuwachs, Einheit, Foto, Text, Necken. Zeit und Farbe bleiben.
// Die neue Zahl gilt für die ganze Challenge, auch wenn sie schon läuft: Abgehakte Tage bleiben abgehakt, Serien ändern sich nicht,
// nur die Zahl von heute und der kommenden Tage rechnet sich neu. Die Art (tun oder lassen) lässt sich nur ändern, solange sie nicht begonnen hat.
export async function aendere(db, userId, challengeId, eingabe, jetzt = Date.now()) {
  const zeile = await meine(db, userId, challengeId), alt = lies(zeile), tag = heute(zeile.timezone, new Date(jetzt));
  await mitRecht(db, userId, zeile.group_id, 'edit');
  const kommt = alt.startDay > tag;
  if (!kommt && tagNr(alt, tag) === null) throw new Fehler(409, 'challenge_not_running', 'Diese Challenge ist schon vorbei.');
  const kind = eingabe?.kind ?? alt.kind;
  if (kind !== 'streak' && kind !== 'anti') throw new Fehler(422, 'field_invalid', 'Die Art passt nicht.');
  if (kind !== alt.kind && !kommt) throw new Fehler(409, 'kind_fixed', 'Die Art lässt sich nicht mehr ändern, die Challenge läuft schon.');
  const c = {
    title: text(eingabe?.title ?? alt.title, 60, 'Der Titel'),
    unit: text(eingabe?.unit ?? alt.unit, 20, 'Die Einheit', false),
    startAmount: zahl(eingabe?.startAmount ?? alt.startAmount, 0, 1e6, 'Das Ziel'),
    step: zahl(eingabe?.step ?? alt.step, 0, 1e5, 'Der Zuwachs'),
    needsPhoto: !!(eingabe?.needsPhoto ?? alt.needsPhoto),
    needsText: !!(eingabe?.needsText ?? alt.needsText),
    teasing: !!(eingabe?.teasing ?? alt.teasing),
    kind,
  };
  if (c.kind === 'anti') Object.assign(c, { unit: '', startAmount: 0, step: 0, needsPhoto: false, needsText: false });
  // Derselbe Name darf in der Zeit nicht schon an einer anderen Challenge der Gruppe hängen
  const ende = plus(alt.startDay, alt.days - 1), neuerName = c.title.toLowerCase() !== alt.title.toLowerCase();
  if (neuerName) {
    const gleiche = (await db.prepare('SELECT title, start_day, days FROM challenges WHERE group_id=? AND id<>? AND start_day<=?').bind(alt.groupId, challengeId, ende).all()).results
      .find(a => plus(a.start_day, a.days - 1) >= alt.startDay && a.title.toLowerCase() === c.title.toLowerCase());
    if (gleiche) throw new Fehler(409, 'challenge_duplicate', `${c.title} läuft in dem Zeitraum schon in dieser Gruppe.`);
  }
  // Mit neuem Namen ist es nicht mehr die Challenge aus dem Pool
  await db.prepare('UPDATE challenges SET title=?, unit=?, start_amount=?, step=?, needs_photo=?, needs_text=?, teasing=?, kind=?, template=CASE WHEN ? THEN NULL ELSE template END WHERE id=?')
    .bind(c.title, c.unit, c.startAmount, c.step, +c.needsPhoto, +c.needsText, +c.teasing, c.kind, +neuerName, challengeId).run();
  return { id: challengeId, groupId: alt.groupId, startDay: alt.startDay, days: alt.days, ...c };
}
// Challenge vorzeitig beenden: gestern war der letzte Tag, was bis dahin abgehakt wurde, bleibt. Hat sie noch nicht richtig angefangen, ist sie ganz weg.
export async function beende(db, userId, challengeId, jetzt = Date.now()) {
  const c = await meine(db, userId, challengeId), tag = heute(c.timezone, new Date(jetzt)), weg = c.start_day >= tag;
  await mitRecht(db, userId, c.group_id, 'edit');
  if (!weg && tagNr(lies(c), tag) === null) throw new Fehler(409, 'challenge_not_running', 'Diese Challenge ist schon vorbei.');
  const [fotos] = await zusammen(db,
    db.prepare('SELECT photo_key FROM checkins WHERE challenge_id=? AND day>=? AND photo_key IS NOT NULL').bind(challengeId, tag),
    db.prepare('DELETE FROM checkins WHERE challenge_id=? AND day>=?').bind(challengeId, tag),
    db.prepare('DELETE FROM teases WHERE challenge_id=? AND day>=?').bind(challengeId, tag),
    weg ? db.prepare('DELETE FROM challenges WHERE id=?').bind(challengeId) : db.prepare('UPDATE challenges SET days=? WHERE id=?').bind(abstand(c.start_day, tag), challengeId));
  return { ended: true, removed: weg, photoKeys: fotos.map(z => z.photo_key) };
}

// Challenge ganz löschen, mit allen Einträgen, Fotos und Stupsern dazu. Das lässt sich nicht zurückholen.
export async function loesche(db, userId, challengeId) {
  const c = await meine(db, userId, challengeId);
  await mitRecht(db, userId, c.group_id, 'edit');
  const [fotos] = await zusammen(db,
    db.prepare('SELECT photo_key FROM checkins WHERE challenge_id=? AND photo_key IS NOT NULL').bind(challengeId),
    db.prepare('DELETE FROM checkins WHERE challenge_id=?').bind(challengeId),
    db.prepare('DELETE FROM teases WHERE challenge_id=?').bind(challengeId),
    db.prepare('DELETE FROM challenges WHERE id=?').bind(challengeId));
  return { deleted: true, photoKeys: fotos.map(z => z.photo_key) };
}

// So viele kommende Zeiträume bietet die Oberfläche für eine neue Challenge an
const VORAUS = 12;
export async function starteChallenge(db, userId, groupId, eingabe, jetzt = Date.now()) {
  const g = await mitRecht(db, userId, groupId, 'edit');
  const { c, vorlage } = entwurf(g, eingabe, jetzt);
  // Dieselbe Challenge gibt es in einem Zeitraum nur einmal, sonst steht sie nach einem doppelten Tipp zweimal da. Andere dürfen sich überschneiden.
  const ende = plus(c.startDay, c.days - 1);
  const nebenan = (await db.prepare('SELECT template, title, start_day, days, color FROM challenges WHERE group_id=? AND start_day<=?').bind(groupId, ende).all()).results
    .filter(a => plus(a.start_day, a.days - 1) >= c.startDay);
  const gleiche = nebenan.find(a => plus(a.start_day, a.days - 1) >= c.startDay && ((vorlage && a.template === vorlage.id) || a.title.toLowerCase() === c.title.toLowerCase()));
  const doppelt = () => new Fehler(409, 'challenge_duplicate', `${c.title} läuft in dem Zeitraum schon in dieser Gruppe.`);
  if (gleiche) throw doppelt();
  // Die Farbe bleibt für immer bei der Challenge. Genommen wird die, die im selben Zeitraum der Gruppe am seltensten vorkommt.
  // Bei Gleichstand zählt, was in den anderen Gruppen der Person gerade läuft, damit sich auf ihrer Heute-Seite möglichst nichts gleicht.
  const sonst = (await db.prepare('SELECT c.start_day, c.days, c.color FROM challenges c JOIN members m ON m.group_id=c.group_id WHERE m.user_id=? AND c.group_id<>? AND c.start_day<=?').bind(userId, groupId, ende).all()).results
    .filter(a => plus(a.start_day, a.days - 1) >= c.startDay);
  const oft = Array.from({ length: FARBEN }, (_, f) => 100 * nebenan.filter(a => a.color === f).length + sonst.filter(a => a.color === f).length);
  c.color = oft.indexOf(Math.min(...oft));
  // Beim Eintragen zählt noch einmal, was dann da ist: Von zwei gleichzeitigen Anfragen kommt nur eine durch
  const r = await db.prepare(`INSERT INTO challenges(id, group_id, template, title, unit, start_day, days, start_amount, step, needs_photo, teasing, created_at, kind, color, needs_text)
    SELECT ?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?16
    WHERE NOT EXISTS(SELECT 1 FROM challenges WHERE group_id=?2 AND start_day<=?15 AND date(start_day, '+' || (days-1) || ' days')>=?6 AND (template=?3 OR title=?4))`)
    .bind(c.id, groupId, vorlage?.id ?? null, c.title, c.unit, c.startDay, c.days, c.startAmount, c.step, +c.needsPhoto, +c.teasing, jetzt, c.kind, c.color, ende, +c.needsText).run();
  if (!r.meta.changes) throw doppelt();
  return c;
}
// Prüft die Eingabe für eine Challenge und rechnet Starttag und Dauer aus. Gilt für das Starten und für Vorschläge.
function entwurf(g, eingabe, jetzt) {
  const groupId = g.id;
  const vorlage = eingabe?.template == null ? null : POOL.find(p => p.id === eingabe.template);
  if (eingabe?.template != null && !vorlage) throw new Fehler(422, 'template_unknown', 'Diese Challenge gibt es im Pool nicht.');
  const jetztTag = heute(g.timezone, new Date(jetzt));
  // Mit period (0 = laufender Zeitraum, 1 = nächster) gibt der Rhythmus der Gruppe Start und Ende vor: Im laufenden Zeitraum geht es von heute bis zu dessen Ende.
  if (eingabe?.period != null) {
    const z = zeitraum(rhythmus(g), jetztTag, zahl(eingabe.period, 0, 24, 'Der Zeitraum')), start = z.start < jetztTag ? jetztTag : z.start;
    eingabe = { ...eingabe, startDay: start, days: abstand(start, z.end) + 1 };
  }
  const c = {
    id: zufall(), groupId,
    title: text(eingabe.title ?? vorlage?.title, 60, 'Der Titel'),
    unit: text(eingabe.unit ?? vorlage?.unit ?? '', 20, 'Die Einheit', false),
    startDay: eingabe.startDay ?? jetztTag,
    days: zahl(eingabe.days ?? vorlage?.days ?? 31, 1, 366, 'Die Dauer'),
    startAmount: zahl(eingabe.startAmount ?? vorlage?.startAmount ?? 0, 0, 1e6, 'Das Ziel'),
    step: zahl(eingabe.step ?? vorlage?.step ?? 0, 0, 1e5, 'Der Zuwachs'),
    needsPhoto: !!(eingabe.needsPhoto ?? vorlage?.needsPhoto ?? false),
    needsText: !!eingabe.needsText,
    teasing: eingabe.teasing !== false,
    kind: eingabe.kind ?? vorlage?.kind ?? 'streak',
  };
  if (c.kind !== 'streak' && c.kind !== 'anti') throw new Fehler(422, 'field_invalid', 'Die Art passt nicht.');
  // Etwas lassen hat keine Zahl, kein Foto und keine Text-Pflicht
  if (c.kind === 'anti') Object.assign(c, { unit: '', startAmount: 0, step: 0, needsPhoto: false, needsText: false });
  if (typeof c.startDay !== 'string' || !TAG.test(c.startDay) || Number.isNaN(Date.parse(c.startDay)) || c.startDay < plus(jetztTag, -31) || c.startDay > plus(jetztTag, 366)) throw new Fehler(422, 'field_invalid', 'Der Starttag passt nicht.');
  return { c, vorlage };
}

// Vorschläge: Jedes Mitglied schlägt eine Challenge für eine Zeit vor, die anderen stimmen dafür.
// Die Stimmen entscheiden nichts von selbst. Zur Challenge macht den Vorschlag, wer in der Gruppe Challenges starten darf.
const VORSCHLAEGE = 20;
const vorschlagZeile = (v, stimmen, userId, g) => ({
  id: v.id, title: v.title, kind: v.kind, startDay: v.start_day, endDay: plus(v.start_day, v.days - 1), days: v.days, by: v.von ?? '', own: v.created_by === userId,
  votes: stimmen.filter(x => x.suggestion_id === v.id).map(x => x.name), voted: stimmen.some(x => x.suggestion_id === v.id && x.user_id === userId),
  can: { start: rechte(g).edit, drop: rechte(g).edit || v.created_by === userId },
});
async function meinVorschlag(db, userId, id) {
  const v = await db.prepare('SELECT s.* FROM suggestions s JOIN members m ON m.group_id=s.group_id AND m.user_id=? WHERE s.id=?').bind(userId, id).first();
  if (!v) throw new Fehler(404, 'suggestion_not_found', 'Diesen Vorschlag gibt es nicht mehr.');
  return v;
}
export async function schlageVor(db, userId, groupId, eingabe, jetzt = Date.now()) {
  const g = await mitglied(db, userId, groupId), { c, vorlage } = entwurf(g, eingabe, jetzt), tag = heute(g.timezone, new Date(jetzt));
  if (c.startDay < tag) throw new Fehler(422, 'field_invalid', 'Der Starttag passt nicht.');
  const ende = plus(c.startDay, c.days - 1);
  const offen = (await db.prepare('SELECT title, start_day, days FROM suggestions WHERE group_id=?').bind(groupId).all()).results.filter(a => plus(a.start_day, a.days - 1) >= tag);
  if (offen.some(a => a.start_day <= ende && plus(a.start_day, a.days - 1) >= c.startDay && a.title.toLowerCase() === c.title.toLowerCase())) throw new Fehler(409, 'suggestion_duplicate', `${c.title} ist für die Zeit schon vorgeschlagen.`);
  if (offen.length >= VORSCHLAEGE) throw new Fehler(409, 'suggestions_full', 'Es gibt schon sehr viele Vorschläge. Erst abstimmen, dann weiter.');
  const spec = { ...(vorlage ? { template: vorlage.id } : {}), title: c.title, unit: c.unit, startAmount: c.startAmount, step: c.step, needsPhoto: c.needsPhoto, needsText: c.needsText, teasing: c.teasing, kind: c.kind };
  await db.batch([
    db.prepare('INSERT INTO suggestions(id, group_id, created_by, created_at, title, kind, start_day, days, spec) VALUES(?,?,?,?,?,?,?,?,?)').bind(c.id, groupId, userId, jetzt, c.title, c.kind, c.startDay, c.days, JSON.stringify(spec)),
    db.prepare('INSERT INTO suggestion_votes(suggestion_id, user_id, created_at) VALUES(?,?,?)').bind(c.id, userId, jetzt),
  ]);
  return { id: c.id, title: c.title, kind: c.kind, startDay: c.startDay, endDay: ende, days: c.days };
}
// Dafür sein oder die Stimme zurücknehmen
export async function stimme(db, userId, id, dafuer, jetzt = Date.now()) {
  await meinVorschlag(db, userId, id);
  await (dafuer ? db.prepare('INSERT OR IGNORE INTO suggestion_votes(suggestion_id, user_id, created_at) VALUES(?,?,?)').bind(id, userId, jetzt)
    : db.prepare('DELETE FROM suggestion_votes WHERE suggestion_id=? AND user_id=?').bind(id, userId)).run();
  return { id, voted: !!dafuer };
}
const vorschlagWeg = (db, id) => [db.prepare('DELETE FROM suggestion_votes WHERE suggestion_id=?').bind(id), db.prepare('DELETE FROM suggestions WHERE id=?').bind(id)];
// Zurückziehen darf, wer vorgeschlagen hat, und wer Challenges starten darf
export async function verwirf(db, userId, id) {
  const v = await meinVorschlag(db, userId, id);
  if (v.created_by !== userId) await mitRecht(db, userId, v.group_id, 'edit');
  await db.batch(vorschlagWeg(db, id));
  return { dropped: true };
}
// Aus dem Vorschlag wird die Challenge. Hat die Zeit schon begonnen, läuft sie von heute bis zum vorgeschlagenen Ende.
export async function nimmAn(db, userId, id, jetzt = Date.now()) {
  const v = await meinVorschlag(db, userId, id), g = await mitRecht(db, userId, v.group_id, 'edit'), tag = heute(g.timezone, new Date(jetzt));
  const ende = plus(v.start_day, v.days - 1), start = v.start_day < tag ? tag : v.start_day;
  if (ende < tag) throw new Fehler(409, 'suggestion_over', 'Die Zeit für diesen Vorschlag ist vorbei.');
  const c = await starteChallenge(db, userId, v.group_id, { ...JSON.parse(v.spec), startDay: start, days: abstand(start, ende) + 1 }, jetzt);
  await db.batch(vorschlagWeg(db, id));
  return c;
}

// Die Challenge samt Gruppe, aber nur für Mitglieder
async function meine(db, userId, challengeId) {
  const c = await db.prepare('SELECT c.*, g.timezone FROM challenges c JOIN groups g ON g.id=c.group_id JOIN members m ON m.group_id=c.group_id AND m.user_id=? WHERE c.id=?').bind(userId, challengeId).first();
  if (!c) throw new Fehler(404, 'challenge_not_found', 'Diese Challenge gibt es nicht.');
  return c;
}

// Abhaken gilt für heute (Kalendertag der Gruppe), bei einer Anti-Challenge für gestern. Nochmal abhaken ändert nur Kommentar und Foto.
// Anti-Challenge: slip heißt, es hat gestern nicht geklappt. Das ist eine Ausnahme mit Grund, die die Gruppe sieht.
const fotoFehlt = () => new Fehler(422, 'photo_required', 'Diese Challenge braucht ein Foto.');
const textFehlt = () => new Fehler(422, 'text_required', 'Diese Challenge braucht einen Text.');
export async function hakeAb(db, userId, challengeId, eingabe, jetzt = Date.now()) {
  const c = await meine(db, userId, challengeId), anti = c.kind === 'anti';
  const tag = meldeTag(c, heute(c.timezone, new Date(jetzt)));
  if (tagNr(lies(c), tag) === null) throw new Fehler(409, 'challenge_not_running', anti ? 'Für gestern gibt es hier nichts zu bestätigen.' : 'Diese Challenge läuft heute nicht.');
  const slip = anti && eingabe?.slip === true;
  if (!anti && eingabe?.slip) throw new Fehler(422, 'field_invalid', 'Ausnahmen gibt es nur bei Anti-Challenges.');
  // Ohne Kommentar in der Eingabe bleibt ein vorhandener stehen. Eine Ausnahme braucht ihren Grund.
  const note = eingabe?.note == null ? null : text(eingabe.note, 200, slip ? 'Der Grund' : 'Der Kommentar', slip);
  if (slip && note == null) throw new Fehler(422, 'field_required', 'Der Grund fehlt.');
  const photoKey = eingabe?.photoKey ?? null;
  const bisher = db.prepare('SELECT note, photo_key FROM checkins WHERE challenge_id=? AND user_id=? AND day=?').bind(challengeId, userId, tag);
  const da = c.needs_photo || c.needs_text ? await bisher.first() : null;
  // Einträge von vor der Text-Pflicht bleiben gültig, auch wenn nur ein Foto dazukommt. Einen vorhandenen Text leeren geht nicht.
  if (c.needs_text && !note && (note === '' || !da)) throw textFehlt();
  if (c.needs_photo && !photoKey && !da?.photo_key) throw fotoFehlt();
  // Der alte Eintrag wird im selben Schritt gelesen, in dem der neue ihn ersetzt. Sonst bliebe bei zwei gleichzeitigen Fotos eines für immer im Speicher.
  // Ist die Challenge inzwischen weg oder die Person nicht mehr dabei, entsteht kein Eintrag.
  // Was Pflicht ist, prüft auch das Eintragen selbst: Nimmt ein anderer Tab den Eintrag dazwischen zurück oder ändert sich die Pflicht, entsteht keiner ohne.
  const [vorher, neu] = await db.batch([bisher, db.prepare(`INSERT INTO checkins(group_id, challenge_id, user_id, day, note, photo_key, created_at, slip)
    SELECT c.group_id,c.id,m.user_id,?1,COALESCE(?2,''),?3,?4,?5 FROM challenges c JOIN members m ON m.group_id=c.group_id LEFT JOIN checkins k ON k.challenge_id=c.id AND k.user_id=m.user_id AND k.day=?1
    WHERE c.id=?6 AND m.user_id=?7 AND (c.needs_text=0 OR ?2<>'' OR (?2 IS NULL AND k.day IS NOT NULL)) AND (c.needs_photo=0 OR ?3 IS NOT NULL OR k.photo_key IS NOT NULL)
    ON CONFLICT(challenge_id, user_id, day) DO UPDATE SET note=COALESCE(?2, note), photo_key=COALESCE(excluded.photo_key, photo_key), slip=excluded.slip`)
    .bind(tag, note, photoKey, jetzt, +slip, challengeId, userId)]);
  if (!neu.meta.changes) {
    const nun = await meine(db, userId, challengeId);
    if (nun.needs_text && !note) throw textFehlt();
    if (nun.needs_photo && !photoKey) throw fotoFehlt();
    throw new Fehler(404, 'challenge_not_found', 'Diese Challenge gibt es nicht.');
  }
  const alt = vorher.results[0];
  return { day: tag, note: note ?? alt?.note ?? '', ...(slip ? { slip } : {}), first: !alt, replaced: photoKey && alt?.photo_key ? alt.photo_key : null };
}

export async function nimmZurueck(db, userId, challengeId, jetzt = Date.now()) {
  const c = await meine(db, userId, challengeId);
  const tag = meldeTag(c, heute(c.timezone, new Date(jetzt)));
  const [alt] = await zusammen(db,
    db.prepare('SELECT photo_key FROM checkins WHERE challenge_id=? AND user_id=? AND day=?').bind(challengeId, userId, tag),
    db.prepare('DELETE FROM checkins WHERE challenge_id=? AND user_id=? AND day=?').bind(challengeId, userId, tag));
  return { day: tag, removed: alt.length === 1, photoKey: alt[0]?.photo_key ?? null };
}

// Die eine Serienzahl der App: Tage in Folge mit mindestens einem Haken, gleich in welcher Challenge. Ausnahmen zählen nicht.
// „Heute“ und das Profil zeigen beide diese Zahl. Die Serie einer einzelnen Challenge steht nur noch an der Challenge (streak dort)
const gesamtSerie = (tage, jetzt) => serie(tage, heute('Europe/Berlin', new Date(jetzt)));

// Die Heute-Seite: jede laufende Challenge aus allen Gruppen, offene zuerst
export async function heuteFuer(db, userId, jetzt = Date.now()) {
  // Alles in einem Gang: meine Gruppen, ihre Leute, ihre Challenges und die Einträge der Challenges, die noch nicht lange vorbei sind.
  const meineGruppen = 'SELECT group_id FROM members WHERE user_id=?1';
  const [gruppen, alleLeute, alleChallenges, eintraege, ichZeile, meineTage, stupser] = await zusammen(db,
    db.prepare('SELECT g.id, g.name, g.image_key, g.timezone, g.invite_code, g.invite_by, g.edit_by, g.period, g.period_days, g.period_anchor, m.role FROM groups g JOIN members m ON m.group_id=g.id WHERE m.user_id=?1 ORDER BY m.position IS NULL, m.position, m.joined_at').bind(userId),
    db.prepare(`SELECT m.group_id, u.id, u.name, m.joined_at FROM users u JOIN members m ON m.user_id=u.id WHERE m.group_id IN (${meineGruppen}) ORDER BY m.joined_at`).bind(userId),
    db.prepare(`SELECT * FROM challenges WHERE group_id IN (${meineGruppen}) ORDER BY start_day, created_at`).bind(userId),
    db.prepare(`SELECT challenge_id, user_id, day, slip, note, photo_key, created_at FROM checkins WHERE challenge_id IN (SELECT id FROM challenges WHERE group_id IN (${meineGruppen}) AND date(start_day, '+' || days || ' days')>=?2) ORDER BY created_at`).bind(userId, plus(heute('UTC', new Date(jetzt)), -3)),
    db.prepare('SELECT name FROM users WHERE id=?1').bind(userId),
    db.prepare('SELECT DISTINCT day FROM checkins WHERE user_id=?1 AND slip=0').bind(userId),
    db.prepare('SELECT challenge_id, to_user, day FROM teases WHERE from_user=?1 AND day>=?2').bind(userId, plus(heute('UTC', new Date(jetzt)), -3)));
  // Wen ich schon angestupst habe. Das erfahre nur ich, nicht die Gruppe
  const gestupst = new Set(stupser.map(s => s.challenge_id + ' ' + s.to_user + ' ' + s.day));
  const challenges = [];
  for (const g of gruppen) {
    const tag = heute(g.timezone, new Date(jetzt));
    const leute = alleLeute.filter(p => p.group_id === g.id).map(p => ({ ...p, ab: heute(g.timezone, new Date(p.joined_at)) }));
    g.leute = leute.length; g.tag = tag;
    const derGruppe = alleChallenges.filter(c => c.group_id === g.id);
    for (const zeile of derGruppe.filter(c => c.start_day <= tag)) {
      // Anti-Challenge: Heute geht es um gestern. Am ersten Tag gibt es noch nichts zu bestätigen, am Tag nach dem Ende noch den letzten.
      const c = lies(zeile), mTag = meldeTag(c, tag), nr = tagNr(c, mTag), wartet = nr === null && c.kind === 'anti' && tag === c.startDay;
      if (nr === null && !wartet) continue;
      const alle = eintraege.filter(e => e.challenge_id === c.id), da = alle.filter(e => e.day === mTag);
      const meineTage = alle.filter(e => e.user_id === userId && !e.slip).map(e => e.day);
      const wer = new Map(da.map(d => [d.user_id, d]));
      // Verlauf für Ring und Punktkarte: pro Person ein Zeichen je Tag der Challenge bis heute.
      // 1 = abgehakt, 0 = verpasst, - = da war die Person noch nicht in der Gruppe.
      // x = Ausnahme bei einer Anti-Challenge
      const bisher = new Map(alle.map(e => [e.user_id + ' ' + e.day, e.slip]));
      const verlauf = p => Array.from({ length: nr ?? 0 }, (_, i) => { const t = plus(c.startDay, i), k = p.id + ' ' + t; return bisher.has(k) ? (bisher.get(k) ? 'x' : '1') : t < p.ab ? '-' : '0'; }).join('');
      challenges.push({
        id: c.id, group: { id: g.id, name: g.name }, title: c.title, unit: c.unit, kind: c.kind, color: c.color, day: nr ?? 0, days: c.days, target: ziel(c, tag) ?? 0, label: nenne(c, ziel(c, tag) ?? 0), reportDay: mTag, waiting: wartet,
        needsPhoto: c.needsPhoto, needsText: c.needsText, teasing: c.teasing, done: wartet || wer.has(userId), streak: serie(meineTage, mTag),
        members: leute.map(p => ({ id: p.id, name: p.name, me: p.id === userId, done: wer.has(p.id), slip: !!wer.get(p.id)?.slip, at: wer.get(p.id)?.created_at ?? null, note: wer.get(p.id)?.note ?? '', photo: wer.get(p.id)?.photo_key ?? null, teased: gestupst.has(c.id + ' ' + p.id + ' ' + mTag), days: verlauf(p) })),
      });
    }
    // Was in der Gruppe läuft oder geplant ist, mit erstem und letztem Tag. Daraus liest die Oberfläche, ob ein Zeitraum schon belegt ist und ab wann nichts mehr ansteht.
    g.plan = derGruppe.map(c => ({ title: c.title, template: c.template, startDay: c.start_day, endDay: plus(c.start_day, c.days - 1) })).filter(c => c.endDay >= tag);
  }
  challenges.sort((a, b) => a.done - b.done);
  return { groups: gruppen.map(g => ({ id: g.id, name: g.name, image: bildMarke(g.image_key), inviteCode: rechte(g).invite ? g.invite_code : null, can: rechte(g), members: g.leute, today: g.tag, plan: g.plan, period: { kind: g.period, days: g.period_days }, periods: Array.from({ length: VORAUS + 1 }, (_, n) => zeitraum(rhythmus(g), g.tag, n)) })), challenges, open: challenges.filter(c => !c.done).length, streak: gesamtSerie(meineTage.map(e => e.day), jetzt), me: { id: userId, name: ichZeile[0]?.name ?? '' } };
}

// Streak-Kalender: die letzten Wochen (ab einem Montag) über alle Challenges. Ein Feld wird dunkler, je mehr an dem Tag abgehakt wurde.
export async function kalender(db, userId, jetzt = Date.now(), wochen = 15) {
  const tag = heute('Europe/Berlin', new Date(jetzt));
  const von = plus(tag, -wochentag(tag) - 7 * (wochen - 1));
  const alle = (await db.prepare('SELECT day FROM checkins WHERE user_id=? AND slip=0').bind(userId).all()).results;
  const tage = alle.map(e => e.day);
  return { today: tag, from: von, days: stufen(alle.filter(e => e.day >= von), von, tag), streak: gesamtSerie(tage, jetzt), record: rekord(tage), total: alle.length };
}

// Kalender einer Gruppe für einen Monat: pro Tag, wie viel von dem, was anstand, abgehakt ist (ich und alle), dazu wer mit was.
// Stufe 0 bis 3: nichts, weniger als die Hälfte, mehr, alles.
const stufe = (n, von) => !n || !von ? 0 : n >= von ? 3 : n * 2 >= von ? 2 : 1;
export async function gruppenKalender(db, userId, groupId, monat, jetzt = Date.now()) {
  const g = await mitglied(db, userId, groupId), tag = heute(g.timezone, new Date(jetzt));
  const m = monat == null ? tag.slice(0, 7) : String(monat);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m) || m < '2020-01' || m > plus(tag, 400).slice(0, 7)) throw new Fehler(422, 'field_invalid', 'Der Monat passt nicht.');
  const von = m + '-01', bis = plus(plus(von, 31).slice(0, 7) + '-01', -1);
  const [leute, zeilen, da] = await zusammen(db,
    db.prepare('SELECT u.id, u.name, m.joined_at FROM users u JOIN members m ON m.user_id=u.id WHERE m.group_id=? ORDER BY m.joined_at').bind(groupId),
    db.prepare('SELECT * FROM challenges WHERE group_id=? ORDER BY start_day, created_at').bind(groupId),
    // Einträge bleiben, auch wenn jemand gegangen ist: Der Name dazu kommt aus dem Konto.
    db.prepare('SELECT k.challenge_id, k.user_id, k.day, k.note, k.photo_key, k.created_at, u.name FROM checkins k LEFT JOIN users u ON u.id=k.user_id WHERE k.group_id=? AND k.slip=0 AND k.day>=? AND k.day<=? ORDER BY k.created_at').bind(groupId, von, bis));
  for (const p of leute) p.ab = heute(g.timezone, new Date(p.joined_at));
  const cs = zeilen.map(lies), name = new Map(leute.map(p => [p.id, p.name])), titel = new Map(cs.map(c => [c.id, c.title]));
  for (const e of da) if (!name.has(e.user_id)) name.set(e.user_id, e.name ?? 'Jemand');
  const days = [];
  for (let t = von; t <= bis; t = plus(t, 1)) {
    const laufen = cs.filter(c => tagNr(c, t) !== null).length;
    const heuteDa = da.filter(e => e.day === t), meine = heuteDa.filter(e => e.user_id === userId).length;
    // Wer später dazukam, zählt erst ab dem Beitrittstag mit. Wer gegangen ist, zählt an den Tagen mit, an denen
    // ein Eintrag von ihm da ist: Wann jemand ging, merkt sich die Gruppe nicht.
    const dabei = new Set([...leute.filter(p => p.ab <= t).map(p => p.id), ...heuteDa.map(e => e.user_id)]).size;
    days.push({
      day: t, open: laufen, mine: meine, mineLevel: stufe(meine, laufen), done: heuteDa.length, possible: laufen * dabei, groupLevel: stufe(heuteDa.length, laufen * dabei),
      entries: heuteDa.map(e => ({ name: name.get(e.user_id), me: e.user_id === userId, challenge: titel.get(e.challenge_id) ?? '', note: e.note, photo: e.photo_key, at: e.created_at })),
    });
  }
  return { group: { id: g.id, name: g.name }, month: m, today: tag, offset: wochentag(von), members: leute.length, days };
}

// Wohin das Foto von heute gehört. Der Schlüssel beginnt mit der Gruppe, daran hängt später, wer es sehen darf.
export async function fotoPlatz(db, userId, challengeId, jetzt = Date.now()) {
  const c = await meine(db, userId, challengeId);
  const tag = heute(c.timezone, new Date(jetzt));
  if (tagNr(lies(c), tag) === null) throw new Fehler(409, 'challenge_not_running', 'Diese Challenge läuft heute nicht.');
  return `g/${c.group_id}/${challengeId}/${tag}/${zufall()}`;
}
// Ein Foto sehen nur Mitglieder der Gruppe, zu der es gehört
export async function darfFoto(db, userId, key) {
  const t = key.match(/^g\/([\w-]{1,40})\/[\w-]{1,40}\/\d{4}-\d{2}-\d{2}\/[\w-]{1,40}$/);
  if (!t) throw new Fehler(404, 'photo_not_found', 'Dieses Foto gibt es nicht.');
  try { await mitglied(db, userId, t[1]); } catch (_) { throw new Fehler(404, 'photo_not_found', 'Dieses Foto gibt es nicht.'); }
  if (!await db.prepare('SELECT 1 AS da FROM checkins WHERE group_id=? AND photo_key=?').bind(t[1], key).first('da')) throw new Fehler(404, 'photo_not_found', 'Dieses Foto gibt es nicht.');
  return key;
}
// Die Fotos einer Gruppe, neueste Tage zuerst
export async function fotos(db, userId, groupId, max = 60) {
  const g = await mitglied(db, userId, groupId);
  const zeilen = (await db.prepare('SELECT k.day, k.note, k.photo_key, k.user_id, u.name, c.title FROM checkins k JOIN users u ON u.id=k.user_id JOIN challenges c ON c.id=k.challenge_id WHERE k.group_id=? AND k.photo_key IS NOT NULL ORDER BY k.day DESC, k.created_at DESC LIMIT ?').bind(groupId, max).all()).results;
  return { group: { id: g.id, name: g.name }, photos: zeilen.map(z => ({ day: z.day, name: z.name, me: z.user_id === userId, note: z.note, challenge: z.title, photo: z.photo_key })) };
}
