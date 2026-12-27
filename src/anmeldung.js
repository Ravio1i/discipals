// Anmeldung mit E-Mail-Adresse und Einmal-Code, ohne Passwort. Regeln wie bei Trashures:
// sechs Ziffern, zehn Minuten gültig, fünf Versuche, an den Vorgang gebunden, Grenzen je Adresse, IP und Tag.
import { Fehler, zufall } from './kern.js';

export const CODE_MINUTEN = 10, VERSUCHE = 5, SITZUNG_TAGE = 90;
export const JE_ADRESSE_STUNDE = 5, JE_IP_STUNDE = 20, ALLE_TAG = 500;
const STUNDE = 36e5, TAG = 864e5, te = new TextEncoder();
const b64 = puffer => btoa(String.fromCharCode(...new Uint8Array(puffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const hash = async s => b64(await crypto.subtle.digest('SHA-256', te.encode(s)));

async function hmac(env, text) {
  if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) throw new Fehler(503, 'auth_unconfigured', 'Die Anmeldung ist noch nicht eingerichtet.');
  const k = await crypto.subtle.importKey('raw', te.encode(env.AUTH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', k, te.encode(text)));
}
// Vergleicht zwei gleich lange Texte, ohne früher aufzuhören
function gleich(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// Sechs Ziffern, jede Zahl gleich wahrscheinlich
function neuerCode() {
  const z = new Uint32Array(1);
  do crypto.getRandomValues(z); while (z[0] >= 4294000000);
  return String(z[0] % 1e6).padStart(6, '0');
}
export function adresse(wert) {
  const a = typeof wert === 'string' ? wert.trim().toLowerCase() : '';
  if (a.length > 254 || !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z0-9-]{2,}$/.test(a)) throw new Fehler(422, 'email_invalid', 'Das ist keine E-Mail-Adresse.');
  return a;
}

// Ob Codes verschickt werden können
export const mailDa = env => env.MAIL_MODE === 'log' || !!(env.SCW_SECRET_KEY && env.SCW_PROJECT_ID && env.MAIL_FROM);

// Verschickt den Code über Scaleway Transactional Email (REST, Region fr-par). MAIL_MODE=log (nur lokal) schreibt ihn stattdessen ins Protokoll.
// Nötig: SCW_SECRET_KEY (API-Schlüssel, darf nur Mails senden), SCW_PROJECT_ID und MAIL_FROM, eine Adresse der bei Scaleway geprüften Domain.
const SCALEWAY = 'https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails';
async function sende(env, an, code) {
  if (env.MAIL_MODE === 'log') { console.log(`Anmeldecode für ${an}: ${code}`); return; }
  if (!mailDa(env)) throw new Fehler(503, 'mail_unconfigured', 'Der Mailversand ist noch nicht eingerichtet.');
  const text = `Dein Code für Discipals: ${code}\n\nEr gilt ${CODE_MINUTEN} Minuten. Wenn du dich nicht anmelden wolltest, kannst du diese Mail ignorieren.`;
  let r;
  try {
    r = await (env.HOLE || fetch)(SCALEWAY, {
      method: 'POST', headers: { 'X-Auth-Token': env.SCW_SECRET_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ from: { email: env.MAIL_FROM, name: 'Discipals' }, to: [{ email: an }], subject: `${code} ist dein Code für Discipals`, text, project_id: env.SCW_PROJECT_ID }),
    });
  } catch (_) {}
  // Weder Adresse noch Code kommen ins Protokoll, nur der Status
  if (!r?.ok) { console.error('Mailversand:', r?.status ?? 'nicht erreichbar'); throw new Fehler(503, 'mail_failed', 'Die Mail ließ sich gerade nicht verschicken. Versuch es gleich nochmal.'); }
}

export async function starte(env, eingabe, { ip = '', lokal = false, jetzt = Date.now() } = {}) {
  const db = env.DB, email = adresse(eingabe?.email), ipHash = await hmac(env, 'ip|' + ip);
  const anzahl = (was, seit) => db.prepare('SELECT COUNT(*) AS n FROM login_sends WHERE what=? AND created_at>?').bind(was, seit).first('n');
  if (await anzahl('e|' + email, jetzt - STUNDE) >= JE_ADRESSE_STUNDE || await anzahl('i|' + ipHash, jetzt - STUNDE) >= JE_IP_STUNDE || await anzahl('alle', jetzt - TAG) >= ALLE_TAG)
    throw new Fehler(429, 'login_rate_limited', 'Zu viele Codes. Versuch es später nochmal.');
  const id = zufall(24), code = neuerCode();
  await db.batch([
    // Nur der neueste Code einer Adresse gilt
    db.prepare('DELETE FROM login_codes WHERE email=? OR expires_at<?').bind(email, jetzt),
    db.prepare('DELETE FROM login_sends WHERE created_at<?').bind(jetzt - TAG),
    db.prepare('INSERT INTO login_codes(id, email, code_hash, ip_hash, expires_at, created_at) VALUES(?,?,?,?,?,?)').bind(id, email, await hmac(env, `code|${id}|${email}|${code}`), ipHash, jetzt + CODE_MINUTEN * 6e4, jetzt),
    ...['e|' + email, 'i|' + ipHash, 'alle'].map(w => db.prepare('INSERT INTO login_sends VALUES(?,?)').bind(w, jetzt)),
  ]);
  try { await sende(env, email, code); }
  catch (e) { await db.prepare('DELETE FROM login_codes WHERE id=?').bind(id).run(); throw e; }
  // Beim lokalen Entwickeln kommt der Code gleich mit zurück
  return { challenge: id, minutes: CODE_MINUTEN, ...(lokal && env.MAIL_MODE === 'log' ? { devCode: code } : {}) };
}

// Prüft den Code und liefert die Adresse, an die er ging
export async function pruefeCode(env, eingabe, jetzt = Date.now()) {
  const db = env.DB, falsch = () => new Fehler(401, 'code_wrong', 'Der Code stimmt nicht oder ist abgelaufen.');
  const id = typeof eingabe?.challenge === 'string' ? eingabe.challenge : '', code = typeof eingabe?.code === 'string' ? eingabe.code.replace(/\s/g, '') : '';
  if (!/^[\w-]{10,60}$/.test(id) || !/^\d{6}$/.test(code)) throw falsch();
  const z = await db.prepare('SELECT email, code_hash, attempts FROM login_codes WHERE id=? AND expires_at>?').bind(id, jetzt).first();
  if (!z) throw falsch();
  if (!gleich(z.code_hash, await hmac(env, `code|${id}|${z.email}|${code}`))) {
    // Nach dem fünften falschen Versuch ist der Code weg
    await db.prepare(z.attempts + 1 >= VERSUCHE ? 'DELETE FROM login_codes WHERE id=?' : 'UPDATE login_codes SET attempts=attempts+1 WHERE id=?').bind(id).run();
    throw falsch();
  }
  // Ein Code gilt genau einmal: nur wer ihn löscht, bekommt die Sitzung
  if ((await db.prepare('DELETE FROM login_codes WHERE id=?').bind(id).run()).meta.changes !== 1) throw falsch();
  return z.email;
}

// Stimmt der Code, gibt es ein Konto (beim ersten Mal ein neues) und eine Sitzung.
export async function pruefe(env, eingabe, jetzt = Date.now()) {
  const db = env.DB, email = await pruefeCode(env, eingabe, jetzt);
  let userId = await db.prepare("SELECT user_id FROM identities WHERE provider='email' AND subject=?").bind(email).first('user_id'), neu = false;
  if (!userId) {
    userId = zufall(); neu = true;
    const name = email.split('@')[0].replace(/[._-]+/g, ' ').trim().slice(0, 40) || 'Neu';
    await db.batch([
      db.prepare('INSERT INTO users(id, name, created_at) VALUES(?,?,?)').bind(userId, name.charAt(0).toUpperCase() + name.slice(1), jetzt),
      db.prepare("INSERT INTO identities(provider, subject, user_id) VALUES('email',?,?)").bind(email, userId),
    ]);
  }
  return { userId, neu, ...await neueSitzung(db, userId, jetzt) };
}

export async function neueSitzung(db, userId, jetzt = Date.now()) {
  const s = zufall(32), dauer = SITZUNG_TAGE * TAG;
  await db.batch([
    db.prepare('INSERT INTO sessions(id, user_id, expires_at) VALUES(?,?,?)').bind(await hash(s), userId, jetzt + dauer),
    db.prepare('DELETE FROM sessions WHERE expires_at<?').bind(jetzt),
  ]);
  return { keks: `__Host-s=${s}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${dauer / 1000}` };
}
export const KEIN_KEKS = '__Host-s=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';
export async function abmelden(db, sitzung) {
  if (sitzung) await db.prepare('DELETE FROM sessions WHERE id=?').bind(await hash(sitzung)).run();
}
