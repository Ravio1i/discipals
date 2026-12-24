// Eine echte SQLite-Datenbank im Speicher mit der Schnittstelle von D1, gefüllt aus migrations/.
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';

export function neueDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  const ordner = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(ordner).sort()) db.exec(readFileSync(new URL(f, ordner), 'utf8'));
  const prepare = sql => {
    let werte = [];
    const st = {
      bind(...w) { werte = w; return st; },
      async first(spalte) { const z = db.prepare(sql).get(...werte); return z == null ? null : spalte ? z[spalte] : { ...z }; },
      async all() { return { results: db.prepare(sql).all(...werte).map(z => ({ ...z })) }; },
      async run() { const r = db.prepare(sql).run(...werte); return { meta: { changes: Number(r.changes) } }; },
    };
    return st;
  };
  return {
    prepare,
    async batch(liste) {
      db.exec('BEGIN');
      try { const out = []; for (const s of liste) out.push(await s.run()); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    roh: db,
  };
}
export async function person(db, id, name = id) {
  await db.prepare('INSERT INTO users(id, name, created_at) VALUES(?,?,?)').bind(id, name, 1).run();
  return id;
}
