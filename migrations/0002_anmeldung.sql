-- Einmal-Codes für die Anmeldung per E-Mail. Gespeichert wird nie der Code, nur ein HMAC über Vorgang, Adresse und Code.
CREATE TABLE login_codes(
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX login_codes_email ON login_codes(email, created_at);
-- Zählt verschickte Codes je Adresse, je Absender-IP (als HMAC) und insgesamt. Bleibt stehen, auch wenn der Code verbraucht ist.
CREATE TABLE login_sends(
  what TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX login_sends_what ON login_sends(what, created_at);
