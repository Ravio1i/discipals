// Pool an fertigen Challenges. needsPhoto ist nur die Vorgabe, die Gruppe stellt es beim Start um.
// kind 'anti': etwas lassen. Bestätigt wird am Folgetag für gestern, ohne kind ist es eine Streak-Challenge zum Abhaken am selben Tag.
export const POOL = [
  { id: 'liegestuetze', title: 'Liegestütze', unit: 'Liegestütze', days: 31, startAmount: 1, step: 1, needsPhoto: false },
  { id: 'kniebeugen', title: 'Kniebeugen', unit: 'Kniebeugen', days: 31, startAmount: 10, step: 2, needsPhoto: false },
  { id: 'plank', title: 'Plank', unit: 'Sekunden', days: 31, startAmount: 30, step: 5, needsPhoto: false },
  { id: 'lesen', title: '10 Seiten lesen', unit: 'Seiten', days: 31, startAmount: 10, step: 0, needsPhoto: true },
  { id: 'kalt-duschen', title: 'Kalt duschen', unit: '', days: 31, startAmount: 0, step: 0, needsPhoto: false },
  { id: 'kein-zucker', title: 'Kein Zucker', unit: '', days: 31, startAmount: 0, step: 0, needsPhoto: false, kind: 'anti' },
  { id: 'kein-fleisch', title: 'Kein Fleisch', unit: '', days: 31, startAmount: 0, step: 0, needsPhoto: false, kind: 'anti' },
  { id: 'kein-alkohol', title: 'Kein Alkohol', unit: '', days: 31, startAmount: 0, step: 0, needsPhoto: false, kind: 'anti' },
  { id: 'schritte', title: '10.000 Schritte', unit: 'Schritte', days: 31, startAmount: 10000, step: 0, needsPhoto: true },
];
