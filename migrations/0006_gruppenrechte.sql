-- Gruppenrechte wie in einer Chat-Gruppe: Admins, und zwei Einstellungen, wer einladen und wer bearbeiten darf
ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'member';
ALTER TABLE groups ADD COLUMN invite_by TEXT NOT NULL DEFAULT 'all';
ALTER TABLE groups ADD COLUMN edit_by TEXT NOT NULL DEFAULT 'all';
-- Bestehende Gruppen: Admin ist, wer sie angelegt hat; ist die Person nicht mehr dabei, wer am längsten dabei ist
UPDATE members SET role='admin' WHERE user_id=(SELECT created_by FROM groups g WHERE g.id=members.group_id);
UPDATE members SET role='admin' WHERE NOT EXISTS (SELECT 1 FROM members a WHERE a.group_id=members.group_id AND a.role='admin')
  AND rowid=(SELECT b.rowid FROM members b WHERE b.group_id=members.group_id ORDER BY b.joined_at, b.rowid LIMIT 1);
