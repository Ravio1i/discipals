-- Passkeys: der öffentliche Schlüssel (SPKI) je Gerät. alg ist -7 (ES256) oder -257 (RS256).
CREATE TABLE passkeys(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  spki TEXT NOT NULL,
  alg INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX passkeys_user ON passkeys(user_id);
-- Zufallsfragen für Passkeys, jede gilt einmal und fünf Minuten
CREATE TABLE webauthn_challenges(
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
