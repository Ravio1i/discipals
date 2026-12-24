// Gruppen, Challenges und Abhaken. Jede Funktion bekommt die Datenbank und die Kennung der angemeldeten Person.
import { POOL } from './pool.js';
import { heute, plus, tagNr, ziel, serie } from './tage.js';

export class Fehler extends Error {
  constructor(status, code, message) { super(message); this.status = status; this.code = code; }
}
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const zufall = (n = 16) => b64(crypto.getRandomValues(new Uint8Array(n)));
// Einladungscodes ohne Zeichen, die man verwechselt (0/O, 1/l/I)
const ZEICHEN = 'abcdefghjkmnpqrstuvwxyz23456789';
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), b => ZEICHEN[b % ZEICHEN.length]).join('');
const TAG = /^\d{4}-\d{2}-\d{2}$/;

function text(wert, max, feld, pflicht = true) {
  const t = typeof wert === 'string' ? wert.trim().replace(/\s+/g, ' ') : '';
  if (pflicht && !t) throw new Fehler(422, 'field_required', `${feld} fehlt.`);
  if (t.length > max) throw new Fehler(422, 'field_too_long', `${feld} darf höchstens ${max} Zeichen haben.`);
  return t;
}
function zahl(wert, min, max, feld) {
  if (!Number.isInteger(wert) || wert < min || wert > max) throw new Fehler(422, 'field_invalid', `${feld} passt nicht.`);
  return wert;
}
const lies = c => ({ id: c.id, groupId: c.group_id, title: c.title, unit: c.unit, startDay: c.start_day, days: c.days, startAmount: c.start_amount, step: c.step, needsPhoto: !!c.needs_photo, teasing: !!c.teasing });

async function mitglied(db, userId, groupId) {
  const g = await db.prepare('SELECT g.id, g.name, g.timezone, g.invite_code FROM groups g JOIN members m ON m.group_id=g.id WHERE g.id=? AND m.user_id=?').bind(groupId, userId).first();
  // Wer nicht dazugehört, erfährt nicht, ob es die Gruppe gibt
  if (!g) throw new Fehler(404, 'group_not_found', 'Diese Gruppe gibt es nicht.');
  return g;
}

export async function neueGruppe(db, userId, eingabe, jetzt = Date.now()) {
  const name = text(eingabe?.name, 40, 'Der Name');
  const g = { id: zufall(), name, inviteCode: code() };
  await db.batch([
    db.prepare('INSERT INTO groups(id, name, invite_code, created_by, created_at) VALUES(?,?,?,?,?)').bind(g.id, name, g.inviteCode, userId, jetzt),
    db.prepare('INSERT INTO members(group_id, user_id, joined_at) VALUES(?,?,?)').bind(g.id, userId, jetzt),
  ]);
  return g;
}

export async function beitreten(db, userId, eingabe, jetzt = Date.now()) {
  const c = text(eingabe?.code, 20, 'Der Code').toLowerCase();
  const g = await db.prepare('SELECT id, name FROM groups WHERE invite_code=?').bind(c).first();
  if (!g) throw new Fehler(404, 'invite_not_found', 'Dieser Einladungslink gilt nicht mehr.');
  await db.prepare('INSERT OR IGNORE INTO members(group_id, user_id, joined_at) VALUES(?,?,?)').bind(g.id, userId, jetzt).run();
  return g;
}

export async function starteChallenge(db, userId, groupId, eingabe, jetzt = Date.now()) {
  const g = await mitglied(db, userId, groupId);
  const vorlage = eingabe?.template == null ? null : POOL.find(p => p.id === eingabe.template);
  if (eingabe?.template != null && !vorlage) throw new Fehler(422, 'template_unknown', 'Diese Challenge gibt es im Pool nicht.');
  const c = {
    id: zufall(), groupId,
    title: text(eingabe.title ?? vorlage?.title, 60, 'Der Titel'),
    unit: text(eingabe.unit ?? vorlage?.unit ?? '', 20, 'Die Einheit', false),
    startDay: eingabe.startDay ?? heute(g.timezone, new Date(jetzt)),
    days: zahl(eingabe.days ?? vorlage?.days ?? 31, 1, 366, 'Die Dauer'),
    startAmount: zahl(eingabe.startAmount ?? vorlage?.startAmount ?? 0, 0, 1e6, 'Das Ziel'),
    step: zahl(eingabe.step ?? vorlage?.step ?? 0, 0, 1e5, 'Der Zuwachs'),
    needsPhoto: !!(eingabe.needsPhoto ?? vorlage?.needsPhoto ?? false),
    teasing: eingabe.teasing !== false,
  };
  if (typeof c.startDay !== 'string' || !TAG.test(c.startDay) || Number.isNaN(Date.parse(c.startDay))) throw new Fehler(422, 'field_invalid', 'Der Starttag passt nicht.');
  await db.prepare('INSERT INTO challenges(id, group_id, template, title, unit, start_day, days, start_amount, step, needs_photo, teasing, created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(c.id, groupId, vorlage?.id ?? null, c.title, c.unit, c.startDay, c.days, c.startAmount, c.step, +c.needsPhoto, +c.teasing, jetzt).run();
  return c;
}

// Die Challenge samt Gruppe, aber nur für Mitglieder
async function meine(db, userId, challengeId) {
  const c = await db.prepare('SELECT c.*, g.timezone FROM challenges c JOIN groups g ON g.id=c.group_id JOIN members m ON m.group_id=c.group_id AND m.user_id=? WHERE c.id=?').bind(userId, challengeId).first();
  if (!c) throw new Fehler(404, 'challenge_not_found', 'Diese Challenge gibt es nicht.');
  return c;
}

// Abhaken gilt immer für heute (Kalendertag der Gruppe). Nochmal abhaken ändert nur Kommentar und Foto.
export async function hakeAb(db, userId, challengeId, eingabe, jetzt = Date.now()) {
  const c = await meine(db, userId, challengeId);
  const tag = heute(c.timezone, new Date(jetzt));
  if (tagNr(lies(c), tag) === null) throw new Fehler(409, 'challenge_not_running', 'Diese Challenge läuft heute nicht.');
  const note = text(eingabe?.note ?? '', 200, 'Der Kommentar', false);
  const photoKey = eingabe?.photoKey ?? null;
  if (photoKey !== null && (typeof photoKey !== 'string' || !/^[\w/-]{1,120}$/.test(photoKey))) throw new Fehler(422, 'field_invalid', 'Das Foto passt nicht.');
  const alt = await db.prepare('SELECT photo_key FROM checkins WHERE challenge_id=? AND user_id=? AND day=?').bind(challengeId, userId, tag).first();
  if (c.needs_photo && !photoKey && !alt?.photo_key) throw new Fehler(422, 'photo_required', 'Diese Challenge braucht ein Foto.');
  await db.prepare('INSERT INTO checkins(group_id, challenge_id, user_id, day, note, photo_key, created_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(challenge_id, user_id, day) DO UPDATE SET note=excluded.note, photo_key=COALESCE(excluded.photo_key, photo_key)')
    .bind(c.group_id, challengeId, userId, tag, note, photoKey, jetzt).run();
  return { day: tag, note, first: !alt };
}

export async function nimmZurueck(db, userId, challengeId, jetzt = Date.now()) {
  const c = await meine(db, userId, challengeId);
  const tag = heute(c.timezone, new Date(jetzt));
  const r = await db.prepare('DELETE FROM checkins WHERE challenge_id=? AND user_id=? AND day=?').bind(challengeId, userId, tag).run();
  return { day: tag, removed: r.meta.changes === 1 };
}

// Die Heute-Seite: jede laufende Challenge aus allen Gruppen, offene zuerst
export async function heuteFuer(db, userId, jetzt = Date.now()) {
  const gruppen = (await db.prepare('SELECT g.id, g.name, g.timezone, g.invite_code FROM groups g JOIN members m ON m.group_id=g.id WHERE m.user_id=? ORDER BY m.joined_at').bind(userId).all()).results;
  const challenges = [];
  for (const g of gruppen) {
    const tag = heute(g.timezone, new Date(jetzt));
    const leute = (await db.prepare('SELECT u.id, u.name FROM users u JOIN members m ON m.user_id=u.id WHERE m.group_id=? ORDER BY m.joined_at').bind(g.id).all()).results;
    const alle = (await db.prepare('SELECT * FROM challenges WHERE group_id=? AND start_day<=? ORDER BY start_day, created_at').bind(g.id, tag).all()).results;
    for (const zeile of alle) {
      const c = lies(zeile), nr = tagNr(c, tag);
      if (nr === null) continue;
      const da = (await db.prepare('SELECT user_id, note, photo_key, created_at FROM checkins WHERE challenge_id=? AND day=? ORDER BY created_at').bind(c.id, tag).all()).results;
      const meineTage = (await db.prepare('SELECT day FROM checkins WHERE challenge_id=? AND user_id=? AND day>=?').bind(c.id, userId, plus(tag, -400)).all()).results.map(r => r.day);
      const wer = new Map(da.map(d => [d.user_id, d]));
      challenges.push({
        id: c.id, group: { id: g.id, name: g.name }, title: c.title, unit: c.unit, day: nr, days: c.days, target: ziel(c, tag),
        needsPhoto: c.needsPhoto, teasing: c.teasing, done: wer.has(userId), streak: serie(meineTage, tag),
        members: leute.map(p => ({ name: p.name, me: p.id === userId, done: wer.has(p.id), at: wer.get(p.id)?.created_at ?? null, note: wer.get(p.id)?.note ?? '', photo: !!wer.get(p.id)?.photo_key })),
      });
    }
  }
  challenges.sort((a, b) => a.done - b.done);
  return { groups: gruppen.map(g => ({ id: g.id, name: g.name, inviteCode: g.invite_code })), challenges, open: challenges.filter(c => !c.done).length };
}
