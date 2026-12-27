// Anmeldewege eines Kontos: ansehen, verbinden, trennen. Verbinden und Trennen gehen nur kurz nach einer frischen
// Anmeldung, damit ein offen liegendes Handy oder eine gestohlene Sitzung sich keinen eigenen Zugang legen kann.
import { Fehler } from './kern.js';
import { hash, SITZUNG_TAGE } from './anmeldung.js';

export const FRISCH_MINUTEN = 10;
export const NAMEN = { email: 'E-Mail', google: 'Google', apple: 'Apple' };

// Wann die Sitzung begann, ergibt sich aus ihrem Ende: Alle gelten gleich lang.
export async function nurFrisch(db, sitzung, jetzt = Date.now()) {
  const ende = sitzung && await db.prepare('SELECT expires_at FROM sessions WHERE id=?').bind(await hash(sitzung)).first('expires_at');
  if (!ende || ende - SITZUNG_TAGE * 864e5 < jetzt - FRISCH_MINUTEN * 6e4) throw new Fehler(403, 'login_stale', 'Melde dich zur Sicherheit einmal ab und wieder an. Danach geht es.');
}

export async function liste(db, userId) {
  const { results } = await db.prepare('SELECT provider, subject FROM identities WHERE user_id=? ORDER BY provider').bind(userId).all();
  // Die Kennung bei Google und Apple geht niemanden etwas an, die eigene Adresse hilft beim Wiedererkennen
  return { ways: results.map(z => ({ provider: z.provider, ...(z.provider === 'email' ? { email: z.subject } : {}) })) };
}

// Hängt einen geprüften Weg an das angemeldete Konto. Gehört er schon jemand anderem, bleibt alles, wie es ist: Konten werden nie zusammengelegt.
export async function verbinde(db, userId, provider, subject) {
  await db.prepare('INSERT OR IGNORE INTO identities(provider, subject, user_id) SELECT ?1,?2,?3 WHERE NOT EXISTS(SELECT 1 FROM identities WHERE provider=?1 AND user_id=?3)').bind(provider, subject, userId).run();
  const wem = await db.prepare('SELECT user_id FROM identities WHERE provider=? AND subject=?').bind(provider, subject).first('user_id');
  if (wem === userId) return;
  if (wem) throw new Fehler(409, 'way_taken', 'Damit ist schon ein anderes Konto verbunden.');
  throw new Fehler(409, 'way_exists', `${NAMEN[provider]} ist schon verbunden. Trenne es erst.`);
}

// Ein Passkey zählt nicht als letzter Weg: Mit dem Gerät wäre auch das Konto weg.
export async function trenne(db, userId, provider) {
  const r = await db.prepare('DELETE FROM identities WHERE provider=?1 AND user_id=?2 AND EXISTS(SELECT 1 FROM identities WHERE user_id=?2 AND provider<>?1)').bind(provider, userId).run();
  if (!r.meta.changes && await db.prepare('SELECT 1 AS da FROM identities WHERE provider=? AND user_id=?').bind(provider, userId).first('da')) throw new Fehler(409, 'way_last', 'Das ist dein letzter Weg zurück ins Konto. Verbinde erst einen anderen.');
  return liste(db, userId);
}
