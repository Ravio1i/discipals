-- Wer angemeldet einen weiteren Anbieter verbindet: zu welchem Konto der Rückruf gehört. state ist der Hash des Zustands, jede Zeile gilt einmal und zehn Minuten.
CREATE TABLE login_links(
  state TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
