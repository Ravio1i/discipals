-- Alles hängt an einer Gruppe (group_id), damit sich die Datenbank später nach Gruppen aufteilen lässt.
-- Zeiten sind Millisekunden seit 1970 (UTC), Tage sind 'YYYY-MM-DD' in der Zeitzone der Gruppe.
CREATE TABLE users(
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
-- Ein Konto kann mehrere Anmeldewege haben: google, apple, email, passkey
CREATE TABLE identities(
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(provider, subject)
);
CREATE TABLE sessions(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE groups(
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Europe/Berlin',
  invite_code TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE TABLE members(
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  PRIMARY KEY(group_id, user_id)
);
CREATE INDEX members_user ON members(user_id);
CREATE TABLE challenges(
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  template TEXT,
  title TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  start_day TEXT NOT NULL,
  days INTEGER NOT NULL,
  -- Ziel am ersten Tag und Zuwachs pro Tag (0 = jeden Tag gleich, start_amount 0 = nur abhaken)
  start_amount INTEGER NOT NULL DEFAULT 0,
  step INTEGER NOT NULL DEFAULT 0,
  needs_photo INTEGER NOT NULL DEFAULT 0,
  teasing INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX challenges_group ON challenges(group_id, start_day);
CREATE TABLE checkins(
  group_id TEXT NOT NULL,
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  -- Schlüssel des Fotos im Speicher (R2), nie das Bild selbst
  photo_key TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(challenge_id, user_id, day)
);
CREATE INDEX checkins_group_day ON checkins(group_id, day);
CREATE INDEX checkins_user_day ON checkins(user_id, day);
