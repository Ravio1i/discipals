// Web Push und Necken. Hakt jemand ab, bekommen alle, die heute noch fehlen, einen frechen Spruch.
// Der Push hat keinen Inhalt: Namen und Texte laufen nie über den Push-Dienst, das Gerät holt sie sich selbst ab.
import { Fehler, zufall } from './kern.js';
import { heute, plus, tagNr, ziel, meldeTag } from './tage.js';

const te = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// Push geht nur an echte Push-Dienste, nicht an beliebige Adressen
const DIENST = /(^fcm\.googleapis\.com|\.push\.services\.mozilla\.com|\.push\.apple\.com|\.notify\.windows\.com)$/;
const MAX_GERAETE = 10, HOLBAR_MINUTEN = 30;

// {wer} hat abgehakt, {was} ist das Ziel des Tages
export const SPRUECHE = [
  '{wer} hat {was} schon. Wo bist du?',
  '{wer} ist durch mit {was}. Arme noch im Bett?',
  '{wer} hat abgeliefert: {was}. Und du so?',
  '{was}: {wer} hat es hinter sich. Du bist dran.',
  '{wer} wartet auf dich. {was} macht sich nicht von allein.',
  '{wer} hat {was} erledigt und grinst gerade sehr.',
  'Kurze Durchsage: {wer} hat {was} geschafft. Du noch nicht.',
  '{wer} fragt, ob du heute noch vorhast, {was} zu machen.',
];
export const STUPSER = [
  '{wer} stupst dich an: {was} wartet.',
  '{wer} will wissen, wo du bleibst. {was}, heute noch?',
  '{wer} hat nachgezählt: bei {was} fehlst nur noch du. Fast.',
  '{wer} sagt: Ausreden zählen nicht. {was}!',
];
// Am Abend an alle, die noch fehlen. {was} ist das, was heute noch offen ist.
export const ABEND = [
  'Der Tag ist fast rum. Dir fehlt noch: {was}.',
  'Noch bis Mitternacht: {was}. Die anderen schauen schon.',
  'Letzte Runde für heute: {was}.',
  'Kurz vor knapp: {was}. Dein Streak zittert.',
];
export const ABEND_STUNDE = 20;
const fuelle = (liste, wer, was, wuerfel) => liste[Math.floor(wuerfel() * liste.length) % liste.length].replace('{wer}', wer).replace('{was}', was);
// Bei einer Anti-Challenge geht es immer um gestern
const wasText = (c, tag) => { if (c.kind === 'anti') return `„${c.title}“ für gestern`; const z = ziel(c, tag); return z > 0 ? `${z} ${c.unit || c.title}` : c.title; };
const lies = c => ({ title: c.title, unit: c.unit, startDay: c.start_day, days: c.days, startAmount: c.start_amount, step: c.step, kind: c.kind });

// Das Schlüsselpaar für Web Push entsteht beim ersten Gebrauch und bleibt in der Datenbank
async function schluessel(db) {
  const da = () => db.prepare("SELECT v FROM settings WHERE k='vapid'").first('v');
  let v = await da();
  if (!v) {
    const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    await db.prepare("INSERT OR IGNORE INTO settings VALUES('vapid',?)").bind(JSON.stringify({ pub: b64(await crypto.subtle.exportKey('raw', k.publicKey)), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) })).run();
    v = await da();
  }
  return JSON.parse(v);
}
export const oeffentlich = async db => ({ key: (await schluessel(db)).pub });

export async function abonniere(db, userId, eingabe, jetzt = Date.now()) {
  let u;
  try { u = new URL(eingabe?.endpoint); } catch (_) {}
  if (!u || u.protocol !== 'https:' || !DIENST.test(u.hostname) || u.href.length > 1000) throw new Fehler(422, 'push_endpoint_invalid', 'Dieses Gerät kann keine Erinnerungen bekommen.');
  await db.batch([
    db.prepare('INSERT OR REPLACE INTO push_subscriptions(endpoint, user_id, created_at) VALUES(?,?,?)').bind(u.href, userId, jetzt),
    db.prepare('DELETE FROM push_subscriptions WHERE user_id=?1 AND endpoint NOT IN (SELECT endpoint FROM push_subscriptions WHERE user_id=?1 ORDER BY created_at DESC LIMIT ?2)').bind(userId, MAX_GERAETE),
  ]);
  return { on: true };
}
export async function kuendige(db, userId, eingabe) {
  await db.prepare('DELETE FROM push_subscriptions WHERE user_id=? AND endpoint=?').bind(userId, String(eingabe?.endpoint ?? '')).run();
  return { on: false };
}
// Was das Gerät nach dem Wecken anzeigt: die Meldungen der letzten halben Stunde
export async function abholen(db, userId, jetzt = Date.now()) {
  const { results } = await db.prepare('SELECT id, title, body FROM notifications WHERE user_id=? AND created_at>? ORDER BY created_at DESC LIMIT 5').bind(userId, jetzt - HOLBAR_MINUTEN * 6e4).all();
  return { all: results };
}

async function wecke(endpoint, keys, absender, hole, jetzt) {
  const key = await crypto.subtle.importKey('jwk', keys.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const kopf = b64(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const inhalt = b64(te.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(jetzt / 1000) + 12 * 3600, sub: absender })));
  const sig = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(kopf + '.' + inhalt)));
  return hole(endpoint, { method: 'POST', headers: { TTL: '900', Urgency: 'high', 'Content-Length': '0', Authorization: `vapid t=${kopf}.${inhalt}.${sig}, k=${keys.pub}` } });
}
// Legt die Meldungen ab und weckt die Geräte der Empfänger. Ein Gerät, das es nicht mehr gibt, fliegt raus.
async function melde(db, meldungen, { hole = fetch, absender, jetzt = Date.now() }) {
  if (!meldungen.length) return 0;
  await db.batch([
    db.prepare('DELETE FROM notifications WHERE created_at<?').bind(jetzt - 864e5),
    ...meldungen.map(m => db.prepare('INSERT INTO notifications(id, user_id, group_id, title, body, created_at) VALUES(?,?,?,?,?,?)').bind(zufall(), m.userId, m.groupId, m.title, m.body, jetzt)),
  ]);
  const keys = await schluessel(db);
  let n = 0;
  for (const userId of new Set(meldungen.map(m => m.userId))) {
    const { results } = await db.prepare('SELECT endpoint FROM push_subscriptions WHERE user_id=?').bind(userId).all();
    for (const { endpoint } of results) {
      try {
        const r = await wecke(endpoint, keys, absender, hole, jetzt);
        if (r.status === 404 || r.status === 410) await db.prepare('DELETE FROM push_subscriptions WHERE endpoint=?').bind(endpoint).run();
        else if (r.ok) n++;
      } catch (_) {}
    }
  }
  return n;
}

// Nach dem ersten Abhaken des Tages: alle in der Gruppe, die heute noch fehlen, bekommen einen Spruch
export async function nachAbhaken(db, userId, challengeId, opt = {}) {
  const jetzt = opt.jetzt ?? Date.now(), wuerfel = opt.wuerfel ?? Math.random;
  const c = await db.prepare('SELECT c.*, g.timezone, g.name AS gruppe FROM challenges c JOIN groups g ON g.id=c.group_id WHERE c.id=?').bind(challengeId).first();
  if (!c || !c.teasing) return 0;
  const tag = meldeTag(c, heute(c.timezone, new Date(jetzt))), wer = await db.prepare('SELECT name FROM users WHERE id=?').bind(userId).first('name');
  const { results } = await db.prepare('SELECT m.user_id FROM members m WHERE m.group_id=? AND m.user_id<>? AND NOT EXISTS (SELECT 1 FROM checkins k WHERE k.challenge_id=? AND k.user_id=m.user_id AND k.day=?)').bind(c.group_id, userId, challengeId, tag).all();
  return melde(db, results.map(z => ({ userId: z.user_id, groupId: c.group_id, title: c.gruppe, body: fuelle(SPRUECHE, wer, wasText(lies(c), tag), wuerfel) })), { ...opt, jetzt });
}

// Jemanden anstupsen, der heute noch fehlt. Einmal pro Person, Challenge und Tag.
export async function stupse(db, userId, challengeId, eingabe, opt = {}) {
  const jetzt = opt.jetzt ?? Date.now(), wuerfel = opt.wuerfel ?? Math.random, ziel_ = String(eingabe?.userId ?? '');
  const c = await db.prepare('SELECT c.*, g.timezone, g.name AS gruppe FROM challenges c JOIN groups g ON g.id=c.group_id JOIN members m ON m.group_id=c.group_id AND m.user_id=? WHERE c.id=?').bind(userId, challengeId).first();
  if (!c) throw new Fehler(404, 'challenge_not_found', 'Diese Challenge gibt es nicht.');
  const tag = meldeTag(c, heute(c.timezone, new Date(jetzt)));
  if (!c.teasing) throw new Fehler(409, 'teasing_off', 'In dieser Challenge wird nicht geneckt.');
  if (tagNr(lies(c), tag) === null) throw new Fehler(409, 'challenge_not_running', 'Diese Challenge läuft heute nicht.');
  if (ziel_ === userId || !await db.prepare('SELECT 1 AS da FROM members WHERE group_id=? AND user_id=?').bind(c.group_id, ziel_).first('da')) throw new Fehler(404, 'member_not_found', 'Diese Person ist nicht in der Gruppe.');
  if (await db.prepare('SELECT 1 AS da FROM checkins WHERE challenge_id=? AND user_id=? AND day=?').bind(challengeId, ziel_, tag).first('da')) throw new Fehler(409, 'already_done', 'Die Person hat heute schon abgehakt.');
  if ((await db.prepare('INSERT OR IGNORE INTO teases VALUES(?,?,?,?)').bind(challengeId, userId, ziel_, tag).run()).meta.changes !== 1) throw new Fehler(429, 'already_teased', 'Einmal am Tag reicht.');
  const wer = await db.prepare('SELECT name FROM users WHERE id=?').bind(userId).first('name');
  const body = fuelle(STUPSER, wer, wasText(lies(c), tag), wuerfel);
  return { teased: true, text: body, devices: await melde(db, [{ userId: ziel_, groupId: c.group_id, title: c.gruppe, body }], { ...opt, jetzt }) };
}

// Läuft stündlich. In jeder Gruppe, in der es gerade 20 Uhr ist, bekommen alle, denen heute noch etwas fehlt, eine Erinnerung:
// eine pro Person und Gruppe, einmal am Tag, nur für Challenges mit Necken.
export async function abend(db, opt = {}) {
  const jetzt = opt.jetzt ?? Date.now(), wuerfel = opt.wuerfel ?? Math.random, meldungen = [];
  const gruppen = (await db.prepare('SELECT id, name, timezone FROM groups').all()).results;
  for (const g of gruppen) {
    const stunde = +new Intl.DateTimeFormat('en-GB', { timeZone: g.timezone, hour: '2-digit', hourCycle: 'h23' }).format(new Date(jetzt));
    if (stunde !== ABEND_STUNDE) continue;
    const tag = heute(g.timezone, new Date(jetzt));
    const cs = (await db.prepare('SELECT * FROM challenges WHERE group_id=? AND teasing=1 AND start_day<=? ORDER BY start_day, created_at').bind(g.id, tag).all()).results.filter(c => tagNr(lies(c), meldeTag(c, tag)) !== null);
    if (!cs.length) continue;
    if ((await db.prepare('INSERT OR IGNORE INTO evening_reminders VALUES(?,?)').bind(g.id, tag).run()).meta.changes !== 1) continue;
    const leute = (await db.prepare('SELECT user_id FROM members WHERE group_id=?').bind(g.id).all()).results;
    const da = new Set((await db.prepare('SELECT challenge_id, user_id, day FROM checkins WHERE group_id=? AND day>=?').bind(g.id, plus(tag, -1)).all()).results.map(e => e.challenge_id + '|' + e.user_id + '|' + e.day));
    for (const { user_id } of leute) {
      const offen = cs.filter(c => !da.has(c.id + '|' + user_id + '|' + meldeTag(c, tag))).map(c => wasText(lies(c), tag));
      if (!offen.length) continue;
      const was = offen.length === 1 ? offen[0] : offen.slice(0, -1).join(', ') + ' und ' + offen.at(-1);
      meldungen.push({ userId: user_id, groupId: g.id, title: g.name, body: fuelle(ABEND, '', was, wuerfel) });
    }
  }
  await db.prepare('DELETE FROM evening_reminders WHERE day<?').bind(heute('UTC', new Date(jetzt - 7 * 864e5))).run();
  return { reminded: meldungen.length, devices: await melde(db, meldungen, { ...opt, jetzt }) };
}
