// Passkeys (WebAuthn). Anlegen kann nur, wer schon angemeldet ist. Der Browser liefert dabei den öffentlichen Schlüssel.
// Beim Anmelden prüfen wir Herkunft, einmalige Zufallsfrage, Domain, Anwesenheit und die Signatur.
import { Fehler, zufall } from './kern.js';
import { hash } from './anmeldung.js';

const unb64 = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const B64 = /^[\w-]{1,4000}$/, FRAGE_MINUTEN = 5, MAX_JE_KONTO = 10;
const nein = () => new Fehler(401, 'passkey_invalid', 'Der Passkey passt nicht.');
const art = alg => alg === -7 ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

export async function neueFrage(db, jetzt = Date.now()) {
  const id = zufall(32);
  await db.batch([
    db.prepare('DELETE FROM webauthn_challenges WHERE expires_at<?').bind(jetzt),
    db.prepare('INSERT INTO webauthn_challenges VALUES(?,?)').bind(id, jetzt + FRAGE_MINUTEN * 6e4),
  ]);
  return { challenge: id };
}
// Prüft Art, Herkunft und die einmal gültige Zufallsfrage einer Passkey-Antwort
async function pruefeClient(db, roh, typ, origin, jetzt) {
  let c;
  try { c = JSON.parse(new TextDecoder().decode(roh)); } catch (_) { return false; }
  if (c?.type !== typ || c.origin !== origin || c.crossOrigin === true || typeof c.challenge !== 'string') return false;
  return (await db.prepare('DELETE FROM webauthn_challenges WHERE id=? AND expires_at>?').bind(c.challenge, jetzt).run()).meta.changes === 1;
}
// WebAuthn liefert ES256-Signaturen als DER, WebCrypto will r und s mit je 32 Byte
function derZuRoh(d) {
  const out = new Uint8Array(64); let i = 2;
  for (const o of [0, 32]) {
    const n = d[i + 1]; let v = d.slice(i + 2, i + 2 + n); i += 2 + n;
    while (v.length > 32) v = v.slice(1);
    out.set(v, o + 32 - v.length);
  }
  return out;
}

export async function lege(db, userId, eingabe, origin, jetzt = Date.now()) {
  const b = eingabe || {};
  if (![b.id, b.client, b.spki].every(x => typeof x === 'string' && B64.test(x)) || ![-7, -257].includes(b.alg)) throw new Fehler(422, 'passkey_unsupported', 'Dieser Passkey wird nicht unterstützt.');
  try { await crypto.subtle.importKey('spki', unb64(b.spki), art(b.alg), false, ['verify']); } catch (_) { throw new Fehler(422, 'passkey_unsupported', 'Dieser Passkey wird nicht unterstützt.'); }
  if (!await pruefeClient(db, unb64(b.client), 'webauthn.create', origin, jetzt)) throw nein();
  if (await db.prepare('SELECT COUNT(*) AS n FROM passkeys WHERE user_id=?').bind(userId).first('n') >= MAX_JE_KONTO) throw new Fehler(409, 'passkey_limit', 'Mehr Passkeys gehen nicht. Lösch erst die alten.');
  if ((await db.prepare('INSERT OR IGNORE INTO passkeys(id, user_id, spki, alg, created_at) VALUES(?,?,?,?,?)').bind(b.id, userId, b.spki, b.alg, jetzt).run()).meta.changes !== 1) throw new Fehler(409, 'passkey_exists', 'Diesen Passkey gibt es schon.');
  return { passkeys: await db.prepare('SELECT COUNT(*) AS n FROM passkeys WHERE user_id=?').bind(userId).first('n') };
}

// Liefert die Kennung der Person, der der Passkey gehört
export async function pruefe(db, eingabe, url, jetzt = Date.now()) {
  const b = eingabe || {};
  if (![b.id, b.client, b.auth, b.sig].every(x => typeof x === 'string' && B64.test(x))) throw nein();
  const pk = await db.prepare('SELECT user_id, spki, alg FROM passkeys WHERE id=?').bind(b.id).first();
  if (!pk) throw nein();
  const client = unb64(b.client), auth = unb64(b.auth);
  if (!await pruefeClient(db, client, 'webauthn.get', url.origin, jetzt)) throw nein();
  // Die ersten 32 Byte sind der Hash der Domain, danach die Merker: anwesend (1) und geprüft (4)
  const domain = unb64(await hash(url.hostname));
  if (auth.length < 37 || !domain.every((x, i) => x === auth[i]) || (auth[32] & 5) !== 5) throw nein();
  const daten = new Uint8Array([...auth, ...new Uint8Array(await crypto.subtle.digest('SHA-256', client))]);
  const es = pk.alg === -7, key = await crypto.subtle.importKey('spki', unb64(pk.spki), art(pk.alg), false, ['verify']);
  let ok = false;
  try { ok = await crypto.subtle.verify(es ? { name: 'ECDSA', hash: 'SHA-256' } : art(pk.alg), key, es ? derZuRoh(unb64(b.sig)) : unb64(b.sig), daten); } catch (_) {}
  if (!ok) throw nein();
  return pk.user_id;
}

export const anzahl = async (db, userId) => ({ passkeys: await db.prepare('SELECT COUNT(*) AS n FROM passkeys WHERE user_id=?').bind(userId).first('n') });
export async function loesche(db, userId) {
  // Ohne anderen Weg käme niemand mehr ins Konto
  if (!await db.prepare('SELECT 1 AS da FROM identities WHERE user_id=?').bind(userId).first('da')) throw new Fehler(409, 'way_last', 'Das ist dein letzter Weg zurück ins Konto. Verbinde erst einen anderen.');
  await db.prepare('DELETE FROM passkeys WHERE user_id=?').bind(userId).run();
  return { passkeys: 0 };
}
