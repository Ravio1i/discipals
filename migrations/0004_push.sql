-- Web Push: wohin Meldungen gehen (ein Eintrag je Gerät) und was das Gerät nach dem Wecken abholt.
-- Der Push selbst hat keinen Inhalt, den Text holt sich das Gerät über /api/push/next.
CREATE TABLE push_subscriptions(
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX push_subscriptions_user ON push_subscriptions(user_id);
CREATE TABLE notifications(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  group_id TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX notifications_user ON notifications(user_id, created_at);
-- Wer wen an welchem Tag schon angestupst hat: einmal pro Person, Challenge und Tag
CREATE TABLE teases(
  challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  from_user TEXT NOT NULL,
  to_user TEXT NOT NULL,
  day TEXT NOT NULL,
  PRIMARY KEY(challenge_id, from_user, to_user, day)
);
-- Einstellungen des Servers, z. B. das Schlüsselpaar für Web Push (entsteht beim ersten Gebrauch)
CREATE TABLE settings(
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
