-- Art der Challenge: 'streak' hakt man am selben Tag ab. 'anti' heißt etwas lassen (z. B. kein Fleisch): Bestätigt wird am Folgetag für gestern.
ALTER TABLE challenges ADD COLUMN kind TEXT NOT NULL DEFAULT 'streak';
-- Ausnahme bei einer Anti-Challenge: Der Tag ist beantwortet, aber nicht geschafft. Der Grund steht in note.
ALTER TABLE checkins ADD COLUMN slip INTEGER NOT NULL DEFAULT 0;
